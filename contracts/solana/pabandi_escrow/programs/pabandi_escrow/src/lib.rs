use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked,
};

declare_id!("EUSLC8q2b2SezvMQFhvU98EFrWkEasTdvrjqdJgYn2qc");

pub const MAX_RESERVATION_ID_LEN: usize = 64;
pub const BPS_DENOMINATOR: u128 = 10_000;

/// Escrow v2 seeds. Deliberately distinct from v1 so an existing escrow can
/// never be re-interpreted under the new (milestone, optimistic-release) rules.
pub const ESCROW_V2_SEED: &[u8] = b"escrow_v2";
pub const ESCROW_V2_VAULT_SEED: &[u8] = b"escrow_v2_vault";
pub const MILESTONE_SEED: &[u8] = b"milestone";
/// Bounded because every milestone is its own PDA and the escrow state tracks
/// them by count; an unbounded list would make settlement a loop we cannot run
/// on-chain within a transaction.
pub const V2_MAX_MILESTONES: u8 = 8;
/// When a challenge is rejected (business keeps most of the funds), the bond
/// goes to the business. Below this, the challenge is upheld and the bond is
/// returned to the customer.
pub const CHALLENGE_UPHELD_BPS: u16 = 5_000;
/// Split applied when a challenge times out: neutral, and fixed, so a caller
/// settling a stalled case cannot award themselves more.
pub const CHALLENGE_TIMEOUT_BPS: u16 = 5_000;

/// Platform fee with the same rounding as `calculate_drpe_terms`: round up, so a
/// dust-sized fee can never round to zero and make settlement free.
pub fn calculate_fee(amount: u64, fee_bps: u16) -> Result<u64> {
    require!(u128::from(fee_bps) <= BPS_DENOMINATOR, ErrorCode::InvalidSplit);
    let fee = u128::from(amount)
        .checked_mul(u128::from(fee_bps))
        .ok_or(ErrorCode::MathOverflow)?
        .checked_add(BPS_DENOMINATOR - 1)
        .ok_or(ErrorCode::MathOverflow)?
        / BPS_DENOMINATOR;
    u64::try_from(fee).map_err(|_| ErrorCode::MathOverflow.into())
}

/// Compute Dynamic Risk-Pricing Engine (DRPE) deposit & platform fee using overflow-safe u128 math.
///
/// Tiers:
/// - Platinum (95..=100): 10% deposit, 0.30% (30 bps) fee
/// - Gold     (80..=94):  25% deposit, 0.80% (80 bps) fee
/// - Standard (50..=79): 100% deposit, 1.50% (150 bps) fee
/// - New/Risk ( 0..=49): 100% deposit, 2.50% (250 bps) fee
pub fn calculate_drpe_terms(trust_score: u8, total_amount: u64) -> Result<(u64, u64, u16)> {
    require!(trust_score <= 100, ErrorCode::InvalidTrustScore);
    require!(total_amount > 0, ErrorCode::InvalidAmount);

    let (deposit_bps, fee_bps): (u128, u16) = if trust_score >= 95 {
        (1_000, 30)
    } else if trust_score >= 80 {
        (2_500, 80)
    } else if trust_score >= 50 {
        (10_000, 150)
    } else {
        (10_000, 250)
    };

    let total_u128 = u128::from(total_amount);
    let deposit_u128 = total_u128
        .checked_mul(deposit_bps)
        .ok_or(ErrorCode::MathOverflow)?
        / BPS_DENOMINATOR;
    let fee_u128 = total_u128
        .checked_mul(u128::from(fee_bps))
        .ok_or(ErrorCode::MathOverflow)?
        .checked_add(BPS_DENOMINATOR - 1)
        .ok_or(ErrorCode::MathOverflow)?
        / BPS_DENOMINATOR;

    let deposit_required = u64::try_from(deposit_u128).map_err(|_| ErrorCode::MathOverflow)?;
    let platform_fee_amount = u64::try_from(fee_u128).map_err(|_| ErrorCode::MathOverflow)?;

    require!(deposit_required > 0, ErrorCode::InvalidAmount);
    Ok((deposit_required, platform_fee_amount, fee_bps))
}

#[program]
pub mod pabandi_escrow {
    use super::*;

    /// Initializes the singleton ProtocolConfig PDA.
    /// Transfer `admin` to a Squads Multisig for production governance.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        oracle: Pubkey,
        treasury: Pubkey,
    ) -> Result<()> {
        require!(oracle != Pubkey::default(), ErrorCode::InvalidPubkey);
        require!(treasury != Pubkey::default(), ErrorCode::InvalidPubkey);

        let config = &mut ctx.accounts.protocol_config;
        config.admin = ctx.accounts.admin.key();
        config.oracle = oracle;
        config.treasury = treasury;
        config.paused = false;
        config.bump = ctx.bumps.protocol_config;

        emit!(ProtocolConfigUpdated {
            admin: config.admin,
            oracle: config.oracle,
            treasury: config.treasury,
            paused: config.paused,
        });

        Ok(())
    }

    /// Updates protocol governance parameters (admin-only; intended for Squads Multisig).
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        new_admin: Option<Pubkey>,
        new_oracle: Option<Pubkey>,
        new_treasury: Option<Pubkey>,
        paused: Option<bool>,
    ) -> Result<()> {
        let config = &mut ctx.accounts.protocol_config;

        if let Some(admin) = new_admin {
            require!(admin != Pubkey::default(), ErrorCode::InvalidPubkey);
            config.admin = admin;
        }
        if let Some(oracle) = new_oracle {
            require!(oracle != Pubkey::default(), ErrorCode::InvalidPubkey);
            config.oracle = oracle;
        }
        if let Some(treasury) = new_treasury {
            require!(treasury != Pubkey::default(), ErrorCode::InvalidPubkey);
            config.treasury = treasury;
        }
        if let Some(is_paused) = paused {
            config.paused = is_paused;
        }

        emit!(ProtocolConfigUpdated {
            admin: config.admin,
            oracle: config.oracle,
            treasury: config.treasury,
            paused: config.paused,
        });

        Ok(())
    }

    /// Initializes a new dynamic risk-priced escrow supporting both SPL Token (USDC)
    /// and Token-2022 (Phantom CASH) via TokenInterface + transfer_checked.
    /// The authorized ProtocolConfig oracle co-signs to attest the customer's Trust Score (0-100).
    pub fn initialize_escrow(
        ctx: Context<InitializeEscrow>,
        reservation_id: String,
        trust_score: u8,
        total_amount: u64,
        deadline: i64,
    ) -> Result<()> {
        require!(!ctx.accounts.protocol_config.paused, ErrorCode::ProtocolPaused);
        require!(
            !reservation_id.is_empty() && reservation_id.len() <= MAX_RESERVATION_ID_LEN,
            ErrorCode::InvalidReservationId
        );
        require!(
            ctx.accounts.business.key() != Pubkey::default()
                && ctx.accounts.business.key() != ctx.accounts.customer.key(),
            ErrorCode::InvalidParty
        );

        let clock = Clock::get()?;
        require!(deadline > clock.unix_timestamp, ErrorCode::InvalidDeadline);

        let (deposit_required, platform_fee_amount, _fee_bps) =
            calculate_drpe_terms(trust_score, total_amount)?;

        // Transfer risk-priced deposit into PDA vault (SPL Token & Token-2022 compatible)
        let transfer_ix = TransferChecked {
            from: ctx.accounts.customer_token_account.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.vault_token_account.to_account_info(),
            authority: ctx.accounts.customer.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(ctx.accounts.token_program.key(), transfer_ix);
        token_interface::transfer_checked(cpi_ctx, deposit_required, ctx.accounts.mint.decimals)?;

        // Reload vault to record actual received balance (handles Token-2022 TransferFee mints)
        ctx.accounts.vault_token_account.reload()?;
        let actual_deposited = ctx.accounts.vault_token_account.amount;
        require!(actual_deposited > 0, ErrorCode::InvalidAmount);

        // Persist escrow state
        let escrow_state = &mut ctx.accounts.escrow_state;
        escrow_state.reservation_id = reservation_id;
        escrow_state.customer = ctx.accounts.customer.key();
        escrow_state.business = ctx.accounts.business.key();
        escrow_state.mint = ctx.accounts.mint.key();
        escrow_state.trust_score = trust_score;
        escrow_state.total_amount = total_amount;
        escrow_state.deposit_amount = actual_deposited;
        escrow_state.platform_fee_amount = platform_fee_amount;
        escrow_state.deadline = deadline;
        escrow_state.status = EscrowStatus::Active;
        escrow_state.is_resolved = false;
        escrow_state.dispute_reason_hash = [0u8; 32];
        escrow_state.state_bump = ctx.bumps.escrow_state;
        escrow_state.vault_bump = ctx.bumps.vault_token_account;

        emit!(EscrowInitialized {
            reservation_id: escrow_state.reservation_id.clone(),
            customer: escrow_state.customer,
            business: escrow_state.business,
            trust_score,
            deposit_amount: deposit_required,
            fee_amount: platform_fee_amount,
        });

        Ok(())
    }

    /// Releases funds to the verified business and ProtocolConfig treasury.
    /// Only callable by the authorized ProtocolConfig oracle on an Active escrow.
    pub fn release_escrow(ctx: Context<ReleaseEscrow>) -> Result<()> {
        let escrow_state = &mut ctx.accounts.escrow_state;

        require!(
            !escrow_state.is_resolved && escrow_state.status == EscrowStatus::Active,
            ErrorCode::NotActive
        );

        escrow_state.status = EscrowStatus::Released;
        escrow_state.is_resolved = true;

        let total_in_vault = ctx.accounts.vault_token_account.amount;
        require!(total_in_vault > 0, ErrorCode::InvalidAmount);
        let actual_fee = escrow_state.platform_fee_amount.min(total_in_vault);
        let business_payout = total_in_vault
            .checked_sub(actual_fee)
            .ok_or(ErrorCode::MathOverflow)?;
        let decimals = ctx.accounts.mint.decimals;

        let reservation_id_bytes = escrow_state.reservation_id.as_bytes();
        let customer_key = escrow_state.customer;
        let seeds = &[
            b"escrow_vault",
            reservation_id_bytes,
            customer_key.as_ref(),
            &[escrow_state.vault_bump],
        ];
        let signer = &[&seeds[..]];

        if business_payout > 0 {
            let transfer_to_business = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.business_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            let cpi_business = CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                transfer_to_business,
                signer,
            );
            token_interface::transfer_checked(cpi_business, business_payout, decimals)?;
        }

        if actual_fee > 0 {
            let transfer_to_treasury = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.treasury_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            let cpi_treasury = CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                transfer_to_treasury,
                signer,
            );
            token_interface::transfer_checked(cpi_treasury, actual_fee, decimals)?;
        }

        // Reclaim vault token account rent back to the customer who funded it
        let close_vault = CloseAccount {
            account: ctx.accounts.vault_token_account.to_account_info(),
            destination: ctx.accounts.customer.to_account_info(),
            authority: ctx.accounts.vault_token_account.to_account_info(),
        };
        let cpi_close = CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            close_vault,
            signer,
        );
        token_interface::close_account(cpi_close)?;

        emit!(EscrowReleased {
            reservation_id: escrow_state.reservation_id.clone(),
            business_payout,
            fee_collected: actual_fee,
        });

        Ok(())
    }

    /// Freezes an Active escrow for Sulha dispute evidence arbitration.
    /// Callable only by the customer or the business.
    pub fn dispute_escrow(ctx: Context<DisputeEscrow>, reason_hash: [u8; 32]) -> Result<()> {
        let escrow_state = &mut ctx.accounts.escrow_state;

        require!(
            !escrow_state.is_resolved && escrow_state.status == EscrowStatus::Active,
            ErrorCode::NotActive
        );
        let caller = ctx.accounts.caller.key();
        require!(
            caller == escrow_state.customer || caller == escrow_state.business,
            ErrorCode::UnauthorizedParty
        );

        escrow_state.status = EscrowStatus::Disputed;
        escrow_state.dispute_reason_hash = reason_hash;

        emit!(EscrowDisputed {
            reservation_id: escrow_state.reservation_id.clone(),
            caller,
            reason_hash,
        });

        Ok(())
    }

    /// Resolves a Disputed escrow by splitting the locked deposit according to `business_bps` (0..=10_000).
    /// Callable only by the authorized ProtocolConfig oracle.
    pub fn resolve_dispute(ctx: Context<ResolveDispute>, business_bps: u16) -> Result<()> {
        require!(u128::from(business_bps) <= BPS_DENOMINATOR, ErrorCode::InvalidSplit);

        let escrow_state = &mut ctx.accounts.escrow_state;
        require!(
            !escrow_state.is_resolved && escrow_state.status == EscrowStatus::Disputed,
            ErrorCode::NotDisputed
        );

        escrow_state.status = EscrowStatus::Resolved;
        escrow_state.is_resolved = true;

        let total_in_vault = ctx.accounts.vault_token_account.amount;
        require!(total_in_vault > 0, ErrorCode::InvalidAmount);
        let business_gross = u64::try_from(
            u128::from(total_in_vault)
                .checked_mul(u128::from(business_bps))
                .ok_or(ErrorCode::MathOverflow)?
                / BPS_DENOMINATOR,
        )
        .map_err(|_| ErrorCode::MathOverflow)?;
        let customer_refund = total_in_vault
            .checked_sub(business_gross)
            .ok_or(ErrorCode::MathOverflow)?;

        let proportional_fee = u64::try_from(
            u128::from(escrow_state.platform_fee_amount)
                .checked_mul(u128::from(business_bps))
                .ok_or(ErrorCode::MathOverflow)?
                / BPS_DENOMINATOR,
        )
        .map_err(|_| ErrorCode::MathOverflow)?;
        let actual_fee = proportional_fee.min(business_gross);
        let business_payout = business_gross
            .checked_sub(actual_fee)
            .ok_or(ErrorCode::MathOverflow)?;
        let decimals = ctx.accounts.mint.decimals;

        let reservation_id_bytes = escrow_state.reservation_id.as_bytes();
        let customer_key = escrow_state.customer;
        let seeds = &[
            b"escrow_vault",
            reservation_id_bytes,
            customer_key.as_ref(),
            &[escrow_state.vault_bump],
        ];
        let signer = &[&seeds[..]];

        if business_payout > 0 {
            let ix = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.business_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), ix, signer),
                business_payout,
                decimals,
            )?;
        }

        if actual_fee > 0 {
            let ix = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.treasury_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), ix, signer),
                actual_fee,
                decimals,
            )?;
        }

        if customer_refund > 0 {
            let ix = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.customer_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), ix, signer),
                customer_refund,
                decimals,
            )?;
        }

        let close_vault = CloseAccount {
            account: ctx.accounts.vault_token_account.to_account_info(),
            destination: ctx.accounts.customer.to_account_info(),
            authority: ctx.accounts.vault_token_account.to_account_info(),
        };
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            close_vault,
            signer,
        ))?;

        emit!(DisputeResolved {
            reservation_id: escrow_state.reservation_id.clone(),
            business_bps,
            business_payout,
            customer_refund,
            fee_collected: actual_fee,
        });

        Ok(())
    }

    /// Refunds the customer if the deadline passes and the escrow is still Active (not Released or Disputed).
    pub fn refund_escrow(ctx: Context<RefundEscrow>) -> Result<()> {
        let escrow_state = &mut ctx.accounts.escrow_state;
        require!(
            !escrow_state.is_resolved && escrow_state.status == EscrowStatus::Active,
            ErrorCode::NotActive
        );

        let clock = Clock::get()?;
        require!(
            clock.unix_timestamp >= escrow_state.deadline,
            ErrorCode::DeadlineNotReached
        );

        escrow_state.status = EscrowStatus::Refunded;
        escrow_state.is_resolved = true;

        let refund_amount = ctx.accounts.vault_token_account.amount;
        require!(refund_amount > 0, ErrorCode::InvalidAmount);
        let decimals = ctx.accounts.mint.decimals;

        let reservation_id_bytes = escrow_state.reservation_id.as_bytes();
        let customer_key = escrow_state.customer;
        let seeds = &[
            b"escrow_vault",
            reservation_id_bytes,
            customer_key.as_ref(),
            &[escrow_state.vault_bump],
        ];
        let signer = &[&seeds[..]];

        if refund_amount > 0 {
            let transfer_to_customer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.customer_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            let cpi_ctx = CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                transfer_to_customer,
                signer,
            );
            token_interface::transfer_checked(cpi_ctx, refund_amount, decimals)?;
        }

        let close_vault = CloseAccount {
            account: ctx.accounts.vault_token_account.to_account_info(),
            destination: ctx.accounts.customer.to_account_info(),
            authority: ctx.accounts.vault_token_account.to_account_info(),
        };
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            close_vault,
            signer,
        ))?;

        emit!(EscrowRefunded {
            reservation_id: escrow_state.reservation_id.clone(),
            refund_amount,
        });

        Ok(())
    }

    /// Issue an oracle-signed trust attestation for a wallet. One PDA per
    /// (wallet, event type, reference), so retries are naturally idempotent.
    pub fn issue_attestation(
        ctx: Context<IssueAttestation>,
        event_type: [u8; 24],
        reference_id: [u8; 64],
        score: u8,
    ) -> Result<()> {
        require!(score <= 100, ErrorCode::InvalidTrustScore);
        let attestation = &mut ctx.accounts.attestation;
        attestation.wallet = ctx.accounts.wallet.key();
        attestation.event_type = event_type;
        attestation.reference_id = reference_id;
        attestation.score = score;
        attestation.issued_at = Clock::get()?.unix_timestamp;
        attestation.revoked = false;
        attestation.authority = ctx.accounts.oracle.key();
        attestation.bump = ctx.bumps.attestation;

        emit!(TrustAttestationIssued {
            wallet: attestation.wallet,
            score,
            issued_at: attestation.issued_at,
        });
        Ok(())
    }

    /// Revoke an attestation. Only the configured oracle may do so.
    pub fn revoke_attestation(ctx: Context<RevokeAttestation>) -> Result<()> {
        let attestation = &mut ctx.accounts.attestation;
        require!(!attestation.revoked, ErrorCode::AlreadyRevoked);
        attestation.revoked = true;
        emit!(TrustAttestationRevoked {
            wallet: attestation.wallet,
            revoked_at: Clock::get()?.unix_timestamp,
        });
        Ok(())
    }

    // ── Escrow v2: milestone + optimistic release ──────────────────────────
    //
    // v1 is a single pot released by one oracle. v2 keeps the same non-custody
    // (the vault is a PDA the program controls, never a wallet) but removes the
    // oracle from the happy path: the business requests release, the customer
    // has a challenge window to object with a bond, and only a challenged
    // milestone reaches arbitration.

    /// Open a v2 escrow. No funds move here; milestones are added first, then
    /// the customer funds them.
    #[allow(clippy::too_many_arguments)]
    pub fn initialize_escrow_v2(
        ctx: Context<InitializeEscrowV2>,
        reservation_id: [u8; 32],
        policy_hash: [u8; 32],
        terms_hash: [u8; 32],
        total_amount: u64,
        platform_fee_bps: u16,
        release_mode: ReleaseMode,
        challenge_window: i64,
        arbitration_window: i64,
        deadline: i64,
        nonce: u64,
    ) -> Result<()> {
        require!(!ctx.accounts.protocol_config.paused, ErrorCode::ProtocolPaused);
        require!(total_amount > 0, ErrorCode::InvalidAmount);
        require!(u128::from(platform_fee_bps) <= BPS_DENOMINATOR, ErrorCode::InvalidSplit);
        require!(challenge_window >= 0, ErrorCode::InvalidChallengeWindow);
        require!(arbitration_window >= 0, ErrorCode::InvalidChallengeWindow);

        let clock = Clock::get()?;
        require!(deadline > clock.unix_timestamp, ErrorCode::InvalidDeadline);
        require!(
            ctx.accounts.business.key() != Pubkey::default()
                && ctx.accounts.business.key() != ctx.accounts.customer.key(),
            ErrorCode::InvalidParty
        );

        let state = &mut ctx.accounts.escrow_state;
        state.version = 2;
        state.reservation_id = reservation_id;
        state.customer = ctx.accounts.customer.key();
        state.business = ctx.accounts.business.key();
        state.mint = ctx.accounts.mint.key();
        state.policy_hash = policy_hash;
        state.terms_hash = terms_hash;
        state.total_amount = total_amount;
        state.allocated_amount = 0;
        state.funded_amount = 0;
        state.reserved_amount = 0;
        state.released_amount = 0;
        state.refunded_amount = 0;
        state.platform_fee_bps = platform_fee_bps;
        state.release_mode = release_mode;
        state.challenge_window = challenge_window;
        state.arbitration_window = arbitration_window;
        state.deadline = deadline;
        state.milestone_count = 0;
        state.settled_count = 0;
        state.challenged_count = 0;
        state.status = EscrowV2Status::Active;
        state.created_at = clock.unix_timestamp;
        state.nonce = nonce;
        state.state_bump = ctx.bumps.escrow_state;
        state.vault_bump = ctx.bumps.vault_token_account;

        emit!(EscrowV2Initialized {
            escrow: state.key(),
            customer: state.customer,
            business: state.business,
            total_amount,
            challenge_window,
            deadline,
        });
        Ok(())
    }

    /// Add the next milestone. Only the customer, and only before funding:
    /// re-allocating after money is in would let the opener re-price a pot the
    /// other side already agreed to.
    pub fn add_milestone(ctx: Context<AddMilestone>, index: u8, amount: u64) -> Result<()> {
        let state = &mut ctx.accounts.escrow_state;
        require!(state.status == EscrowV2Status::Active, ErrorCode::NotActive);
        require!(state.funded_amount == 0, ErrorCode::AlreadyFunded);
        require!(state.milestone_count < V2_MAX_MILESTONES, ErrorCode::TooManyMilestones);
        require!(index == state.milestone_count, ErrorCode::InvalidMilestoneIndex);
        require!(amount > 0, ErrorCode::InvalidAmount);

        let allocated = state
            .allocated_amount
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(allocated <= state.total_amount, ErrorCode::MilestoneTotalExceedsEscrow);

        let milestone = &mut ctx.accounts.milestone;
        milestone.escrow = state.key();
        milestone.index = index;
        milestone.amount = amount;
        milestone.released = 0;
        milestone.request_bond_amount = 0;
        milestone.bond_amount = 0;
        milestone.evidence_hash = [0u8; 32];
        milestone.challenge_reason_hash = [0u8; 32];
        milestone.resolution_hash = [0u8; 32];
        milestone.release_requested_at = 0;
        milestone.challenged_at = 0;
        milestone.status = MilestoneStatus::Pending;
        milestone.bump = ctx.bumps.milestone;

        state.milestone_count = state.milestone_count.checked_add(1).ok_or(ErrorCode::MathOverflow)?;
        state.allocated_amount = allocated;

        emit!(MilestoneAdded {
            escrow: state.key(),
            index,
            amount,
        });
        Ok(())
    }

    /// Move funds into the vault. Records what the vault actually received, so
    /// a Token-2022 transfer fee cannot make the escrow believe it holds more
    /// than it does.
    pub fn fund_escrow(ctx: Context<FundEscrow>, amount: u64) -> Result<()> {
        require!(amount > 0, ErrorCode::InvalidAmount);
        let state = &mut ctx.accounts.escrow_state;
        require!(state.status == EscrowV2Status::Active, ErrorCode::NotActive);
        require!(state.milestone_count > 0, ErrorCode::NoMilestones);

        let requested_total = state
            .funded_amount
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(requested_total <= state.total_amount, ErrorCode::FundingExceedsEscrow);

        let before = ctx.accounts.vault_token_account.amount;
        let transfer = TransferChecked {
            from: ctx.accounts.customer_token_account.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.vault_token_account.to_account_info(),
            authority: ctx.accounts.customer.to_account_info(),
        };
        token_interface::transfer_checked(
            CpiContext::new(ctx.accounts.token_program.key(), transfer),
            amount,
            ctx.accounts.mint.decimals,
        )?;

        ctx.accounts.vault_token_account.reload()?;
        let received = ctx
            .accounts
            .vault_token_account
            .amount
            .checked_sub(before)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(received > 0, ErrorCode::InvalidAmount);

        let funded_total = state
            .funded_amount
            .checked_add(received)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(funded_total <= state.total_amount, ErrorCode::FundingExceedsEscrow);
        state.funded_amount = funded_total;

        emit!(EscrowV2Funded {
            escrow: state.key(),
            amount: received,
            funded_amount: funded_total,
        });
        Ok(())
    }

    /// Attach content-addressed evidence to a milestone. The chain stores the
    /// hash; the document itself lives off-chain.
    pub fn submit_evidence(
        ctx: Context<SubmitEvidence>,
        index: u8,
        evidence_hash: [u8; 32],
    ) -> Result<()> {
        let state = &ctx.accounts.escrow_state;
        let submitter = ctx.accounts.submitter.key();
        require!(
            submitter == state.customer || submitter == state.business,
            ErrorCode::UnauthorizedParty
        );

        let milestone = &mut ctx.accounts.milestone;
        require!(
            matches!(
                milestone.status,
                MilestoneStatus::Pending | MilestoneStatus::ReleaseRequested | MilestoneStatus::Challenged
            ),
            ErrorCode::MilestoneSettled
        );
        milestone.evidence_hash = evidence_hash;

        emit!(MilestoneEvidenceSubmitted {
            escrow: state.key(),
            index,
            evidence_hash,
        });
        Ok(())
    }

    /// The business asks for a milestone to be released. This starts the
    /// challenge window; it does not move money.
    pub fn request_release(ctx: Context<RequestRelease>, index: u8, bond_amount: u64) -> Result<()> {
        let state = &mut ctx.accounts.escrow_state;
        let clock = Clock::get()?;
        require!(clock.unix_timestamp < state.deadline, ErrorCode::DeadlineReached);

        let milestone = &mut ctx.accounts.milestone;
        require!(milestone.status == MilestoneStatus::Pending, ErrorCode::InvalidMilestoneStatus);

        // Funds already promised to another milestone are not available again.
        let available = ctx
            .accounts
            .vault_token_account
            .amount
            .saturating_sub(state.reserved_amount);
        require!(available >= milestone.amount, ErrorCode::InsufficientVaultBalance);
        state.reserved_amount = state
            .reserved_amount
            .checked_add(milestone.amount)
            .ok_or(ErrorCode::MathOverflow)?;

        // Optional request bond. It is held with the milestone and returned to
        // the business if the request stands or the business wins; it goes to
        // the customer if a challenge is upheld.
        if bond_amount > 0 {
            let before = ctx.accounts.vault_token_account.amount;
            let transfer = TransferChecked {
                from: ctx.accounts.business_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.vault_token_account.to_account_info(),
                authority: ctx.accounts.business.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new(ctx.accounts.token_program.key(), transfer),
                bond_amount,
                ctx.accounts.mint.decimals,
            )?;
            ctx.accounts.vault_token_account.reload()?;
            let received = ctx
                .accounts
                .vault_token_account
                .amount
                .checked_sub(before)
                .ok_or(ErrorCode::MathOverflow)?;
            require!(received > 0, ErrorCode::InvalidAmount);
            milestone.request_bond_amount = milestone
                .request_bond_amount
                .checked_add(received)
                .ok_or(ErrorCode::MathOverflow)?;
        }

        milestone.status = MilestoneStatus::ReleaseRequested;
        milestone.release_requested_at = clock.unix_timestamp;

        emit!(MilestoneReleaseRequested {
            escrow: state.key(),
            index,
            amount: milestone.amount,
            release_after: clock
                .unix_timestamp
                .checked_add(state.challenge_window)
                .ok_or(ErrorCode::MathOverflow)?,
        });
        Ok(())
    }

    /// The customer objects to a requested release and posts a bond. A
    /// challenge is not free: without a bond, objecting costs nothing and every
    /// release would be delayed into arbitration.
    pub fn challenge_release(
        ctx: Context<ChallengeRelease>,
        index: u8,
        reason_hash: [u8; 32],
        bond_amount: u64,
    ) -> Result<()> {
        require!(bond_amount > 0, ErrorCode::InvalidBond);
        let state = &mut ctx.accounts.escrow_state;
        let milestone = &mut ctx.accounts.milestone;
        require!(
            milestone.status == MilestoneStatus::ReleaseRequested,
            ErrorCode::InvalidMilestoneStatus
        );

        let before = ctx.accounts.vault_token_account.amount;
        let transfer = TransferChecked {
            from: ctx.accounts.customer_token_account.to_account_info(),
            mint: ctx.accounts.mint.to_account_info(),
            to: ctx.accounts.vault_token_account.to_account_info(),
            authority: ctx.accounts.customer.to_account_info(),
        };
        token_interface::transfer_checked(
            CpiContext::new(ctx.accounts.token_program.key(), transfer),
            bond_amount,
            ctx.accounts.mint.decimals,
        )?;

        ctx.accounts.vault_token_account.reload()?;
        let received = ctx
            .accounts
            .vault_token_account
            .amount
            .checked_sub(before)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(received > 0, ErrorCode::InvalidAmount);

        milestone.bond_amount = milestone
            .bond_amount
            .checked_add(received)
            .ok_or(ErrorCode::MathOverflow)?;
        milestone.challenge_reason_hash = reason_hash;
        milestone.challenged_at = Clock::get()?.unix_timestamp;
        milestone.status = MilestoneStatus::Challenged;
        state.challenged_count = state
            .challenged_count
            .checked_add(1)
            .ok_or(ErrorCode::MathOverflow)?;

        emit!(MilestoneChallenged {
            escrow: state.key(),
            index,
            bond_amount: milestone.bond_amount,
            reason_hash,
        });
        Ok(())
    }

    /// Release an unchallenged milestone once its window has passed. Callable
    /// by anyone (a crank): the destination accounts are constrained, so a
    /// third party can only push the money where the escrow already says.
    pub fn release_milestone(ctx: Context<ReleaseMilestone>, index: u8) -> Result<()> {
        let state = &mut ctx.accounts.escrow_state;
        let clock = Clock::get()?;
        let milestone = &mut ctx.accounts.milestone;

        require!(
            milestone.status == MilestoneStatus::ReleaseRequested,
            ErrorCode::InvalidMilestoneStatus
        );
        let release_after = milestone
            .release_requested_at
            .checked_add(state.challenge_window)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(clock.unix_timestamp >= release_after, ErrorCode::ChallengeWindowActive);

        let amount = milestone.amount;
        require!(
            ctx.accounts.vault_token_account.amount >= amount,
            ErrorCode::InsufficientVaultBalance
        );
        let fee = calculate_fee(amount, state.platform_fee_bps)?;
        let payout = amount.checked_sub(fee).ok_or(ErrorCode::MathOverflow)?;

        let escrow_key = state.key();
        let bump_bytes = [state.vault_bump];
        let seeds: &[&[u8]] = &[ESCROW_V2_VAULT_SEED, escrow_key.as_ref(), &bump_bytes];
        let signer: &[&[&[u8]]] = &[seeds];
        let decimals = ctx.accounts.mint.decimals;

        if payout > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.business_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                payout,
                decimals,
            )?;
        }
        if fee > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.treasury_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                fee,
                decimals,
            )?;
        }

        // The request stood: return the business's request bond.
        let request_bond = milestone.request_bond_amount;
        if request_bond > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.business_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                request_bond,
                decimals,
            )?;
        }

        milestone.released = amount;
        milestone.request_bond_amount = 0;
        milestone.status = MilestoneStatus::Released;
        state.released_amount = state
            .released_amount
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        state.reserved_amount = state
            .reserved_amount
            .checked_sub(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        state.settled_count = state.settled_count.checked_add(1).ok_or(ErrorCode::MathOverflow)?;
        if state.settled_count == state.milestone_count {
            state.status = EscrowV2Status::FullyReleased;
        }

        emit!(MilestoneReleasedV2 {
            escrow: escrow_key,
            index,
            payout,
            fee_collected: fee,
        });
        Ok(())
    }

    /// Resolve a challenged milestone. Only the arbitration authority (the
    /// configured oracle, intended to be a multisig) can sign this; the split
    /// is recorded together with a hash of the off-chain resolution record.
    pub fn resolve_challenge(
        ctx: Context<ResolveChallenge>,
        index: u8,
        business_bps: u16,
        resolution_hash: [u8; 32],
    ) -> Result<()> {
        require!(u128::from(business_bps) <= BPS_DENOMINATOR, ErrorCode::InvalidSplit);

        let state = &mut ctx.accounts.escrow_state;
        let milestone = &mut ctx.accounts.milestone;
        require!(milestone.status == MilestoneStatus::Challenged, ErrorCode::NotChallenged);

        // The arbitration authority decides any split. Once the arbitration
        // window has elapsed, anyone may settle it instead — but only with the
        // fixed neutral split, so a stalled challenge cannot be turned into a
        // self-serving payout by whoever calls first.
        let is_authority = ctx.accounts.oracle_trigger.key() == ctx.accounts.protocol_config.oracle;
        if !is_authority {
            require!(state.arbitration_window > 0, ErrorCode::ArbitrationDisabled);
            let timeout_at = milestone
                .challenged_at
                .checked_add(state.arbitration_window)
                .ok_or(ErrorCode::MathOverflow)?;
            require!(
                Clock::get()?.unix_timestamp >= timeout_at,
                ErrorCode::ArbitrationTimeoutNotReached
            );
            require!(business_bps == CHALLENGE_TIMEOUT_BPS, ErrorCode::InvalidSplit);
        }

        let amount = milestone.amount;
        let bond = milestone.bond_amount;
        let request_bond = milestone.request_bond_amount;
        let required = amount
            .checked_add(bond)
            .and_then(|value| value.checked_add(request_bond))
            .ok_or(ErrorCode::MathOverflow)?;
        require!(
            ctx.accounts.vault_token_account.amount >= required,
            ErrorCode::InsufficientVaultBalance
        );

        let business_gross = u64::try_from(
            u128::from(amount)
                .checked_mul(u128::from(business_bps))
                .ok_or(ErrorCode::MathOverflow)?
                / BPS_DENOMINATOR,
        )
        .map_err(|_| ErrorCode::MathOverflow)?;
        let customer_refund = amount.checked_sub(business_gross).ok_or(ErrorCode::MathOverflow)?;
        let fee = calculate_fee(business_gross, state.platform_fee_bps)?.min(business_gross);
        let business_payout = business_gross.checked_sub(fee).ok_or(ErrorCode::MathOverflow)?;
        // On a timeout the authority never judged the challenge, so the bond is
        // returned rather than awarded on a split it did not decide.
        let (bond_to_business, bond_to_customer) = if is_authority && business_bps >= CHALLENGE_UPHELD_BPS {
            (bond, 0)
        } else {
            (0, bond)
        };

        let escrow_key = state.key();
        let bump_bytes = [state.vault_bump];
        let seeds: &[&[u8]] = &[ESCROW_V2_VAULT_SEED, escrow_key.as_ref(), &bump_bytes];
        let signer: &[&[&[u8]]] = &[seeds];
        let decimals = ctx.accounts.mint.decimals;

        // Same rule for the request bond: the business keeps it when the
        // request stands or wins; the customer gets it when the challenge is
        // upheld. On a timeout each side gets its own bond back.
        let request_bond_to_business =
            if !is_authority || business_bps >= CHALLENGE_UPHELD_BPS { request_bond } else { 0 };
        let request_bond_to_customer = request_bond - request_bond_to_business;

        let business_total = business_payout
            .checked_add(bond_to_business)
            .and_then(|value| value.checked_add(request_bond_to_business))
            .ok_or(ErrorCode::MathOverflow)?;
        let customer_total = customer_refund
            .checked_add(bond_to_customer)
            .and_then(|value| value.checked_add(request_bond_to_customer))
            .ok_or(ErrorCode::MathOverflow)?;

        if business_total > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.business_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                business_total,
                decimals,
            )?;
        }
        if fee > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.treasury_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                fee,
                decimals,
            )?;
        }
        if customer_total > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.customer_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                customer_total,
                decimals,
            )?;
        }

        milestone.resolution_hash = resolution_hash;
        milestone.released = amount;
        milestone.bond_amount = 0;
        milestone.request_bond_amount = 0;
        milestone.status = MilestoneStatus::Released;
        state.challenged_count = state.challenged_count.saturating_sub(1);
        state.settled_count = state.settled_count.checked_add(1).ok_or(ErrorCode::MathOverflow)?;
        state.released_amount = state
            .released_amount
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        state.reserved_amount = state
            .reserved_amount
            .checked_sub(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        state.refunded_amount = state
            .refunded_amount
            .checked_add(customer_refund)
            .ok_or(ErrorCode::MathOverflow)?;
        if state.settled_count == state.milestone_count {
            state.status = EscrowV2Status::FullyReleased;
        }

        emit!(ChallengeResolved {
            escrow: escrow_key,
            index,
            business_bps,
            business_payout,
            customer_refund,
            fee_collected: fee,
            resolution_hash,
        });
        Ok(())
    }

    /// After the deadline, return everything still in the vault and close it.
    /// Refused while a challenge is open, because that money is being decided.
    pub fn refund_remaining(ctx: Context<RefundRemaining>) -> Result<()> {
        let state = &mut ctx.accounts.escrow_state;
        let clock = Clock::get()?;
        require!(clock.unix_timestamp >= state.deadline, ErrorCode::DeadlineNotReached);
        require!(state.challenged_count == 0, ErrorCode::ActiveChallenges);
        // A requested release that has not been cranked yet still owns these
        // funds. Without this, refund and release race after the deadline and
        // whichever transaction lands first wins.
        require!(state.reserved_amount == 0, ErrorCode::PendingReleases);
        require!(state.status != EscrowV2Status::Refunded, ErrorCode::AlreadyResolved);

        let refund = ctx.accounts.vault_token_account.amount;
        let escrow_key = state.key();
        let bump_bytes = [state.vault_bump];
        let seeds: &[&[u8]] = &[ESCROW_V2_VAULT_SEED, escrow_key.as_ref(), &bump_bytes];
        let signer: &[&[&[u8]]] = &[seeds];

        if refund > 0 {
            let transfer = TransferChecked {
                from: ctx.accounts.vault_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                to: ctx.accounts.customer_token_account.to_account_info(),
                authority: ctx.accounts.vault_token_account.to_account_info(),
            };
            token_interface::transfer_checked(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), transfer, signer),
                refund,
                ctx.accounts.mint.decimals,
            )?;
        }

        let close = CloseAccount {
            account: ctx.accounts.vault_token_account.to_account_info(),
            destination: ctx.accounts.customer.to_account_info(),
            authority: ctx.accounts.vault_token_account.to_account_info(),
        };
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            close,
            signer,
        ))?;

        state.refunded_amount = state
            .refunded_amount
            .checked_add(refund)
            .ok_or(ErrorCode::MathOverflow)?;
        state.status = EscrowV2Status::Refunded;

        emit!(EscrowV2Refunded {
            escrow: escrow_key,
            refund_amount: refund,
        });
        Ok(())
    }

    /// Close a settled escrow state and reclaim its rent. Milestone accounts
    /// are intentionally left in place: they are the audit trail of what was
    /// released, challenged and resolved.
    pub fn close_escrow(ctx: Context<CloseEscrow>) -> Result<()> {
        let state = &ctx.accounts.escrow_state;
        require!(
            matches!(state.status, EscrowV2Status::FullyReleased | EscrowV2Status::Refunded),
            ErrorCode::EscrowNotSettled
        );
        emit!(EscrowV2Closed { escrow: state.key() });
        Ok(())
    }
}

// ─── Contexts ───────────────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        init,
        payer = admin,
        space = 8 + ProtocolConfig::INIT_SPACE,
        seeds = [b"protocol_config"],
        bump
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [b"protocol_config"],
        bump = protocol_config.bump,
        has_one = admin @ ErrorCode::UnauthorizedAdmin
    )]
    pub protocol_config: Account<'info, ProtocolConfig>,
}

#[derive(Accounts)]
#[instruction(reservation_id: String)]
pub struct InitializeEscrow<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    /// CHECK: Verified non-default and distinct from customer in handler; receives payouts via token account authority check.
    pub business: UncheckedAccount<'info>,

    #[account(mint::token_program = token_program)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        seeds = [b"protocol_config"],
        bump = protocol_config.bump
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        init,
        payer = customer,
        space = 8 + EscrowState::INIT_SPACE,
        seeds = [b"escrow_state", reservation_id.as_bytes(), customer.key().as_ref()],
        bump
    )]
    pub escrow_state: Box<Account<'info, EscrowState>>,

    #[account(
        init,
        payer = customer,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program,
        seeds = [b"escrow_vault", reservation_id.as_bytes(), customer.key().as_ref()],
        bump
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        constraint = oracle.key() == protocol_config.oracle @ ErrorCode::UnauthorizedOracle
    )]
    pub oracle: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Interface<'info, TokenInterface>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct ReleaseEscrow<'info> {
    #[account(
        constraint = oracle_trigger.key() == protocol_config.oracle @ ErrorCode::UnauthorizedOracle
    )]
    pub oracle_trigger: Signer<'info>,

    #[account(
        seeds = [b"protocol_config"],
        bump = protocol_config.bump
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    /// CHECK: Verified against `escrow_state.customer` to receive closed vault rent lamports.
    #[account(mut, address = escrow_state.customer)]
    pub customer: UncheckedAccount<'info>,

    #[account(
        address = escrow_state.mint,
        mint::token_program = token_program
    )]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        seeds = [b"escrow_state", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump,
    )]
    pub escrow_state: Box<Account<'info, EscrowState>>,

    #[account(
        mut,
        seeds = [b"escrow_vault", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program,
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.business,
        token::token_program = token_program
    )]
    pub business_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = protocol_config.treasury,
        token::token_program = token_program
    )]
    pub treasury_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct DisputeEscrow<'info> {
    pub caller: Signer<'info>,

    #[account(
        mut,
        seeds = [b"escrow_state", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump,
    )]
    pub escrow_state: Box<Account<'info, EscrowState>>,
}

#[derive(Accounts)]
pub struct ResolveDispute<'info> {
    #[account(
        constraint = oracle_trigger.key() == protocol_config.oracle @ ErrorCode::UnauthorizedOracle
    )]
    pub oracle_trigger: Signer<'info>,

    #[account(
        seeds = [b"protocol_config"],
        bump = protocol_config.bump
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    /// CHECK: Verified against `escrow_state.customer` to receive closed vault rent lamports.
    #[account(mut, address = escrow_state.customer)]
    pub customer: UncheckedAccount<'info>,

    #[account(
        address = escrow_state.mint,
        mint::token_program = token_program
    )]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        seeds = [b"escrow_state", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump,
    )]
    pub escrow_state: Box<Account<'info, EscrowState>>,

    #[account(
        mut,
        seeds = [b"escrow_vault", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program,
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.business,
        token::token_program = token_program
    )]
    pub business_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = protocol_config.treasury,
        token::token_program = token_program
    )]
    pub treasury_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RefundEscrow<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    #[account(
        address = escrow_state.mint,
        mint::token_program = token_program
    )]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        seeds = [b"escrow_state", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump,
        has_one = customer
    )]
    pub escrow_state: Box<Account<'info, EscrowState>>,

    #[account(
        mut,
        seeds = [b"escrow_vault", escrow_state.reservation_id.as_bytes(), escrow_state.customer.as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program,
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

// ─── Escrow v2 contexts ─────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(reservation_id: [u8; 32])]
pub struct InitializeEscrowV2<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    /// CHECK: stored as the payout authority. It is not required to sign when
    /// the escrow is opened, and payouts later go to a token account whose
    /// authority must equal this key.
    pub business: UncheckedAccount<'info>,

    #[account(mint::token_program = token_program)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(seeds = [b"protocol_config"], bump = protocol_config.bump)]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        init,
        payer = customer,
        space = 8 + EscrowStateV2::INIT_SPACE,
        seeds = [b"escrow_v2", reservation_id.as_ref(), customer.key().as_ref()],
        bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        init,
        payer = customer,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub system_program: Program<'info, System>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct AddMilestone<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    #[account(
        mut,
        has_one = customer,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), customer.key().as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        init,
        payer = customer,
        space = 8 + MilestoneState::INIT_SPACE,
        seeds = [b"milestone", escrow_state.key().as_ref(), &[index]],
        bump
    )]
    pub milestone: Box<Account<'info, MilestoneState>>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FundEscrow<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    #[account(
        mut,
        has_one = customer,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), customer.key().as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(address = escrow_state.mint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct SubmitEvidence<'info> {
    pub submitter: Signer<'info>,

    #[account(
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        mut,
        seeds = [b"milestone", escrow_state.key().as_ref(), &[index]],
        bump = milestone.bump
    )]
    pub milestone: Box<Account<'info, MilestoneState>>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct RequestRelease<'info> {
    pub business: Signer<'info>,

    #[account(
        mut,
        has_one = business,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        mut,
        seeds = [b"milestone", escrow_state.key().as_ref(), &[index]],
        bump = milestone.bump
    )]
    pub milestone: Box<Account<'info, MilestoneState>>,

    #[account(
        mut,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(address = escrow_state.mint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = business,
        token::token_program = token_program
    )]
    pub business_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct ChallengeRelease<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    #[account(
        mut,
        has_one = customer,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), customer.key().as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        mut,
        seeds = [b"milestone", escrow_state.key().as_ref(), &[index]],
        bump = milestone.bump
    )]
    pub milestone: Box<Account<'info, MilestoneState>>,

    #[account(address = escrow_state.mint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct ReleaseMilestone<'info> {
    pub cranker: Signer<'info>,

    #[account(
        mut,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        mut,
        seeds = [b"milestone", escrow_state.key().as_ref(), &[index]],
        bump = milestone.bump
    )]
    pub milestone: Box<Account<'info, MilestoneState>>,

    #[account(address = escrow_state.mint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.business,
        token::token_program = token_program
    )]
    pub business_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(seeds = [b"protocol_config"], bump = protocol_config.bump)]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = protocol_config.treasury,
        token::token_program = token_program
    )]
    pub treasury_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(index: u8)]
pub struct ResolveChallenge<'info> {
    /// The arbitration authority (or, after the timeout, any signer).
    pub oracle_trigger: Signer<'info>,

    #[account(seeds = [b"protocol_config"], bump = protocol_config.bump)]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        mut,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), escrow_state.customer.as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(
        mut,
        seeds = [b"milestone", escrow_state.key().as_ref(), &[index]],
        bump = milestone.bump
    )]
    pub milestone: Box<Account<'info, MilestoneState>>,

    #[account(address = escrow_state.mint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.business,
        token::token_program = token_program
    )]
    pub business_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = protocol_config.treasury,
        token::token_program = token_program
    )]
    pub treasury_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RefundRemaining<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    #[account(
        mut,
        has_one = customer,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), customer.key().as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,

    #[account(address = escrow_state.mint)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,

    #[account(
        mut,
        seeds = [b"escrow_v2_vault", escrow_state.key().as_ref()],
        bump = escrow_state.vault_bump,
        token::mint = mint,
        token::authority = vault_token_account,
        token::token_program = token_program
    )]
    pub vault_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = customer,
        token::token_program = token_program
    )]
    pub customer_token_account: Box<InterfaceAccount<'info, TokenAccount>>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct CloseEscrow<'info> {
    #[account(mut)]
    pub customer: Signer<'info>,

    #[account(
        mut,
        has_one = customer,
        close = customer,
        seeds = [b"escrow_v2", escrow_state.reservation_id.as_ref(), customer.key().as_ref()],
        bump = escrow_state.state_bump
    )]
    pub escrow_state: Box<Account<'info, EscrowStateV2>>,
}

// ─── State ──────────────────────────────────────────────────────────────────

#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    pub admin: Pubkey,
    pub oracle: Pubkey,
    pub treasury: Pubkey,
    pub paused: bool,
    pub bump: u8,
}

#[derive(Accounts)]
#[instruction(event_type: [u8; 24], reference_id: [u8; 64])]
pub struct IssueAttestation<'info> {
    /// CHECK: The wallet is only used as a PDA seed and stored on the account.
    pub wallet: UncheckedAccount<'info>,
    #[account(
        mut,
        constraint = oracle.key() == protocol_config.oracle @ ErrorCode::UnauthorizedOracle
    )]
    pub oracle: Signer<'info>,

    #[account(
        seeds = [b"protocol_config"],
        bump = protocol_config.bump
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        init,
        payer = oracle,
        space = 8 + TrustAttestationAccount::INIT_SPACE,
        seeds = [
            b"attestation",
            wallet.key().as_ref(),
            &event_type[..],
            &reference_id[..32],
            &reference_id[32..],
        ],
        bump
    )]
    pub attestation: Box<Account<'info, TrustAttestationAccount>>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RevokeAttestation<'info> {
    #[account(
        constraint = oracle.key() == protocol_config.oracle @ ErrorCode::UnauthorizedOracle
    )]
    pub oracle: Signer<'info>,

    #[account(
        seeds = [b"protocol_config"],
        bump = protocol_config.bump
    )]
    pub protocol_config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        mut,
        seeds = [
            b"attestation",
            attestation.wallet.as_ref(),
            &attestation.event_type[..],
            &attestation.reference_id[..32],
            &attestation.reference_id[32..],
        ],
        bump = attestation.bump
    )]
    pub attestation: Box<Account<'info, TrustAttestationAccount>>,
}

#[account]
#[derive(InitSpace)]
pub struct TrustAttestationAccount {
    pub wallet: Pubkey,
    pub event_type: [u8; 24],
    pub reference_id: [u8; 64],
    pub score: u8,
    pub issued_at: i64,
    pub revoked: bool,
    pub authority: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum EscrowStatus {
    Active,
    Released,
    Disputed,
    Resolved,
    Refunded,
}

#[account]
#[derive(InitSpace)]
pub struct EscrowState {
    #[max_len(64)]
    pub reservation_id: String,
    pub customer: Pubkey,
    pub business: Pubkey,
    pub mint: Pubkey,

    pub trust_score: u8,
    pub total_amount: u64,
    pub deposit_amount: u64,
    pub platform_fee_amount: u64,

    pub deadline: i64,
    pub status: EscrowStatus,
    pub is_resolved: bool,
    pub dispute_reason_hash: [u8; 32],

    pub state_bump: u8,
    pub vault_bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum ReleaseMode {
    /// Release on the authority's word, with no challenge window.
    Oracle,
    /// Business requests, customer may challenge, otherwise release.
    Optimistic,
    /// Same mechanics, but settlement is expected milestone by milestone.
    Milestone,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum EscrowV2Status {
    Active,
    FullyReleased,
    Refunded,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum MilestoneStatus {
    Pending,
    ReleaseRequested,
    Challenged,
    Released,
}

#[account]
#[derive(InitSpace)]
pub struct EscrowStateV2 {
    pub version: u8,
    pub reservation_id: [u8; 32],
    pub customer: Pubkey,
    pub business: Pubkey,
    pub mint: Pubkey,

    /// Commitment to the signed terms and the release policy document.
    pub policy_hash: [u8; 32],
    pub terms_hash: [u8; 32],

    pub total_amount: u64,
    pub allocated_amount: u64,
    pub funded_amount: u64,
    /// Sum of milestones whose release was requested but not yet settled.
    /// Prevents two milestones from being promised the same vault balance.
    pub reserved_amount: u64,
    pub released_amount: u64,
    pub refunded_amount: u64,

    pub platform_fee_bps: u16,
    pub release_mode: ReleaseMode,
    pub challenge_window: i64,
    /// How long a challenge may sit unresolved before either party can claim a
    /// neutral split. 0 disables the timeout (oracle-only resolution).
    pub arbitration_window: i64,
    pub deadline: i64,

    pub milestone_count: u8,
    pub settled_count: u8,
    pub challenged_count: u8,
    pub status: EscrowV2Status,

    pub created_at: i64,
    pub nonce: u64,
    pub state_bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MilestoneState {
    pub escrow: Pubkey,
    pub index: u8,
    pub amount: u64,
    pub released: u64,
    /// Bond posted by the business when it requested release.
    pub request_bond_amount: u64,
    /// Bond posted by the customer when it challenged.
    pub bond_amount: u64,
    pub evidence_hash: [u8; 32],
    pub challenge_reason_hash: [u8; 32],
    pub resolution_hash: [u8; 32],
    pub release_requested_at: i64,
    /// When the challenge was filed. The arbitration timeout runs from here.
    pub challenged_at: i64,
    pub status: MilestoneStatus,
    pub bump: u8,
}

// ─── Errors & Events ────────────────────────────────────────────────────────

#[error_code]
pub enum ErrorCode {
    #[msg("Escrow is already resolved.")]
    AlreadyResolved,
    #[msg("Escrow is not active.")]
    NotActive,
    #[msg("Escrow is not in disputed state.")]
    NotDisputed,
    #[msg("Deadline has not been reached yet.")]
    DeadlineNotReached,
    #[msg("Deadline must be in the future.")]
    InvalidDeadline,
    #[msg("Trust score must be between 0 and 100.")]
    InvalidTrustScore,
    #[msg("Amount must be greater than zero.")]
    InvalidAmount,
    #[msg("Reservation ID must be 1 to 64 bytes.")]
    InvalidReservationId,
    #[msg("Invalid party address.")]
    InvalidParty,
    #[msg("Invalid public key.")]
    InvalidPubkey,
    #[msg("Caller is not the authorized protocol admin.")]
    UnauthorizedAdmin,
    #[msg("Caller is not the authorized protocol oracle.")]
    UnauthorizedOracle,
    #[msg("Attestation has already been revoked.")]
    AlreadyRevoked,
    #[msg("Caller is not a party to this escrow.")]
    UnauthorizedParty,
    #[msg("Treasury token account does not belong to the configured protocol treasury.")]
    InvalidTreasury,
    #[msg("Dispute split basis points must be <= 10000.")]
    InvalidSplit,
    #[msg("Protocol is currently paused.")]
    ProtocolPaused,
    #[msg("Arithmetic overflow.")]
    MathOverflow,
    #[msg("Challenge window must not be negative.")]
    InvalidChallengeWindow,
    #[msg("An escrow can have at most 8 milestones.")]
    TooManyMilestones,
    #[msg("Milestones must be added in order.")]
    InvalidMilestoneIndex,
    #[msg("Milestone amounts exceed the escrow total.")]
    MilestoneTotalExceedsEscrow,
    #[msg("Funding exceeds the escrow total.")]
    FundingExceedsEscrow,
    #[msg("Add at least one milestone before funding.")]
    NoMilestones,
    #[msg("Milestones cannot be changed after funding.")]
    AlreadyFunded,
    #[msg("Milestone is not in a state that allows this.")]
    InvalidMilestoneStatus,
    #[msg("Milestone is already settled.")]
    MilestoneSettled,
    #[msg("Vault does not hold enough for this milestone.")]
    InsufficientVaultBalance,
    #[msg("Challenge window has not elapsed.")]
    ChallengeWindowActive,
    #[msg("Challenge bond must be greater than zero.")]
    InvalidBond,
    #[msg("Milestone is not challenged.")]
    NotChallenged,
    #[msg("Resolve or refund open challenges first.")]
    ActiveChallenges,
    #[msg("A requested release is still pending; release or resolve it first.")]
    PendingReleases,
    #[msg("This escrow has no arbitration timeout configured.")]
    ArbitrationDisabled,
    #[msg("Arbitration timeout has not been reached.")]
    ArbitrationTimeoutNotReached,
    #[msg("Escrow is not settled yet.")]
    EscrowNotSettled,
    #[msg("Deadline has been reached; use refund_remaining.")]
    DeadlineReached,
}

#[event]
pub struct ProtocolConfigUpdated {
    pub admin: Pubkey,
    pub oracle: Pubkey,
    pub treasury: Pubkey,
    pub paused: bool,
}

#[event]
pub struct EscrowInitialized {
    pub reservation_id: String,
    pub customer: Pubkey,
    pub business: Pubkey,
    pub trust_score: u8,
    pub deposit_amount: u64,
    pub fee_amount: u64,
}

#[event]
pub struct EscrowReleased {
    pub reservation_id: String,
    pub business_payout: u64,
    pub fee_collected: u64,
}

#[event]
pub struct EscrowDisputed {
    pub reservation_id: String,
    pub caller: Pubkey,
    pub reason_hash: [u8; 32],
}

#[event]
pub struct DisputeResolved {
    pub reservation_id: String,
    pub business_bps: u16,
    pub business_payout: u64,
    pub customer_refund: u64,
    pub fee_collected: u64,
}

#[event]
pub struct EscrowRefunded {
    pub reservation_id: String,
    pub refund_amount: u64,
}

#[event]
pub struct TrustAttestationIssued {
    pub wallet: Pubkey,
    pub score: u8,
    pub issued_at: i64,
}

#[event]
pub struct TrustAttestationRevoked {
    pub wallet: Pubkey,
    pub revoked_at: i64,
}

// ─── Escrow v2 events ──────────────────────────────────────────────────────

#[event]
pub struct EscrowV2Initialized {
    pub escrow: Pubkey,
    pub customer: Pubkey,
    pub business: Pubkey,
    pub total_amount: u64,
    pub challenge_window: i64,
    pub deadline: i64,
}

#[event]
pub struct MilestoneAdded {
    pub escrow: Pubkey,
    pub index: u8,
    pub amount: u64,
}

#[event]
pub struct EscrowV2Funded {
    pub escrow: Pubkey,
    pub amount: u64,
    pub funded_amount: u64,
}

#[event]
pub struct MilestoneEvidenceSubmitted {
    pub escrow: Pubkey,
    pub index: u8,
    pub evidence_hash: [u8; 32],
}

#[event]
pub struct MilestoneReleaseRequested {
    pub escrow: Pubkey,
    pub index: u8,
    pub amount: u64,
    pub release_after: i64,
}

#[event]
pub struct MilestoneChallenged {
    pub escrow: Pubkey,
    pub index: u8,
    pub bond_amount: u64,
    pub reason_hash: [u8; 32],
}

#[event]
pub struct MilestoneReleasedV2 {
    pub escrow: Pubkey,
    pub index: u8,
    pub payout: u64,
    pub fee_collected: u64,
}

#[event]
pub struct ChallengeResolved {
    pub escrow: Pubkey,
    pub index: u8,
    pub business_bps: u16,
    pub business_payout: u64,
    pub customer_refund: u64,
    pub fee_collected: u64,
    pub resolution_hash: [u8; 32],
}

#[event]
pub struct EscrowV2Refunded {
    pub escrow: Pubkey,
    pub refund_amount: u64,
}

#[event]
pub struct EscrowV2Closed {
    pub escrow: Pubkey,
}
