use anchor_lang::{
    prelude::{rent, Clock, Pubkey},
    solana_program::program_option::COption,
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use anchor_spl::token::spl_token::state::{
    Account as SplTokenAccount, AccountState, Mint as SplMint,
};
use litesvm::LiteSVM;
use pabandi_escrow::{
    accounts, instruction, EscrowState, EscrowStateV2, EscrowStatus, EscrowV2Status,
    MilestoneState, MilestoneStatus, ProtocolConfig, ReleaseMode, ID,
};
use solana_account::Account as SolanaAccount;
use solana_keypair::Keypair;
use solana_message::Message;
use solana_program_pack::Pack;
use solana_signer::Signer;
use solana_transaction::Transaction;

const SYSTEM_PROGRAM_ID: Pubkey = Pubkey::new_from_array([0u8; 32]);
const RENT_SYSVAR_ID: Pubkey = rent::ID;
const TOKEN_PROGRAM_ID: Pubkey = anchor_spl::token::ID;
const TOKEN_2022_PROGRAM_ID: Pubkey = anchor_spl::token_2022::ID;

fn setup_svm() -> LiteSVM {
    let mut svm = LiteSVM::new();
    let so_path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../target/deploy/pabandi_escrow.so"
    );
    svm.add_program_from_file(ID, so_path)
        .expect("load pabandi_escrow.so");
    svm
}

fn create_mint_account(svm: &mut LiteSVM, mint: &Pubkey, token_program: Pubkey, decimals: u8) {
    let mut data = vec![0u8; SplMint::LEN];
    let mint_state = SplMint {
        mint_authority: COption::None,
        supply: 1_000_000_000_000,
        decimals,
        is_initialized: true,
        freeze_authority: COption::None,
    };
    SplMint::pack(mint_state, &mut data).unwrap();
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(
        *mint,
        SolanaAccount {
            lamports,
            data,
            owner: token_program,
            executable: false,
            rent_epoch: 0,
        },
    )
    .unwrap();
}

fn create_token_account(
    svm: &mut LiteSVM,
    account: &Pubkey,
    mint: &Pubkey,
    owner: &Pubkey,
    token_program: Pubkey,
    amount: u64,
) {
    let mut data = vec![0u8; SplTokenAccount::LEN];
    let state = SplTokenAccount {
        mint: *mint,
        owner: *owner,
        amount,
        delegate: COption::None,
        state: AccountState::Initialized,
        is_native: COption::None,
        delegated_amount: 0,
        close_authority: COption::None,
    };
    SplTokenAccount::pack(state, &mut data).unwrap();
    let lamports = svm.minimum_balance_for_rent_exemption(data.len());
    svm.set_account(
        *account,
        SolanaAccount {
            lamports,
            data,
            owner: token_program,
            executable: false,
            rent_epoch: 0,
        },
    )
    .unwrap();
}

fn token_balance(svm: &LiteSVM, account: &Pubkey) -> u64 {
    let acc = svm.get_account(account).expect("token account exists");
    SplTokenAccount::unpack(&acc.data[..SplTokenAccount::LEN])
        .unwrap()
        .amount
}

fn send_ix(
    svm: &mut LiteSVM,
    ix: anchor_lang::solana_program::instruction::Instruction,
    payer: &Keypair,
    signers: &[&Keypair],
) -> litesvm::types::TransactionResult {
    let blockhash = svm.latest_blockhash();
    let msg = Message::new(&[ix], Some(&payer.pubkey()));
    let tx = Transaction::new(signers, msg, blockhash);
    svm.send_transaction(tx)
}

fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"protocol_config"], &ID).0
}

fn escrow_pdas(reservation_id: &str, customer: &Pubkey) -> (Pubkey, Pubkey) {
    let state = Pubkey::find_program_address(
        &[b"escrow_state", reservation_id.as_bytes(), customer.as_ref()],
        &ID,
    )
    .0;
    let vault = Pubkey::find_program_address(
        &[b"escrow_vault", reservation_id.as_bytes(), customer.as_ref()],
        &ID,
    )
    .0;
    (state, vault)
}

fn init_protocol(svm: &mut LiteSVM, admin: &Keypair, oracle: &Keypair, treasury: &Pubkey) {
    let ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeConfig {
            admin: admin.pubkey(),
            protocol_config: config_pda(),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeConfig {
            oracle: oracle.pubkey(),
            treasury: *treasury,
        }
        .data(),
    };
    send_ix(svm, ix, admin, &[admin]).expect("initialize_config succeeds");
}

#[test]
fn test_drpe_platinum_and_release_with_spl_token_usdc() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }

    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    // Verify ProtocolConfig stored correctly
    let cfg_acc = svm.get_account(&config_pda()).unwrap();
    let cfg = ProtocolConfig::try_deserialize(&mut cfg_acc.data.as_slice()).unwrap();
    assert_eq!(cfg.admin, admin.pubkey());
    assert_eq!(cfg.oracle, oracle.pubkey());
    assert_eq!(cfg.treasury, treasury.pubkey());
    assert!(!cfg.paused);

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);

    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 500_000_000); // 500 USDC
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let res_id = "res-platinum-001";
    let (escrow_state, vault) = escrow_pdas(res_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 3600;

    // Booking total = 100 USDC (100_000_000). Trust Score = 98 (Platinum):
    // Deposit required = 10% = 10 USDC (10_000_000)
    // Fee = 0.30% of 100 = 0.30 USDC (300_000)
    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrow {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            customer_token_account: customer_ata,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            oracle: oracle.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
            rent: RENT_SYSVAR_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrow {
            reservation_id: res_id.to_string(),
            trust_score: 98,
            total_amount: 100_000_000,
            deadline,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer, &oracle]).expect("platinum init succeeds");

    assert_eq!(token_balance(&svm, &vault), 10_000_000);
    assert_eq!(token_balance(&svm, &customer_ata), 490_000_000);

    // Release escrow by authorized oracle
    let rel_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseEscrow {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            customer: customer.pubkey(),
            mint,
            escrow_state,
            vault_token_account: vault,
            business_token_account: business_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseEscrow {}.data(),
    };
    send_ix(&mut svm, rel_ix, &oracle, &[&oracle]).expect("release succeeds");

    assert_eq!(token_balance(&svm, &business_ata), 9_700_000); // 9.70 USDC
    assert_eq!(token_balance(&svm, &treasury_ata), 300_000); // 0.30 USDC
    // Vault account should be closed (rent reclaimed to customer)
    assert!(svm.get_account(&vault).map(|a| a.lamports).unwrap_or(0) == 0);

    let st_acc = svm.get_account(&escrow_state).unwrap();
    let st = EscrowState::try_deserialize(&mut st_acc.data.as_slice()).unwrap();
    assert_eq!(st.status, EscrowStatus::Released);
    assert!(st.is_resolved);
}

#[test]
fn test_token_2022_cash_gold_tier_and_security_rejections() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let fake_oracle = Keypair::new();
    let attacker = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    for kp in [&admin, &oracle, &fake_oracle, &attacker, &customer, &business] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }

    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    // Token-2022 mint (Phantom CASH standard)
    let cash_mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &cash_mint, TOKEN_2022_PROGRAM_ID, 6);

    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    let attacker_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &cash_mint, &customer.pubkey(), TOKEN_2022_PROGRAM_ID, 200_000_000);
    create_token_account(&mut svm, &business_ata, &cash_mint, &business.pubkey(), TOKEN_2022_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &cash_mint, &treasury.pubkey(), TOKEN_2022_PROGRAM_ID, 0);
    create_token_account(&mut svm, &attacker_ata, &cash_mint, &attacker.pubkey(), TOKEN_2022_PROGRAM_ID, 0);

    let res_id = "res-cash-gold-001";
    let (escrow_state, vault) = escrow_pdas(res_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 3600;

    // 1. Spoofed oracle MUST fail
    let spoof_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrow {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint: cash_mint,
            customer_token_account: customer_ata,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            oracle: fake_oracle.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_2022_PROGRAM_ID,
            rent: RENT_SYSVAR_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrow {
            reservation_id: res_id.to_string(),
            trust_score: 100,
            total_amount: 100_000_000,
            deadline,
        }
        .data(),
    };
    assert!(
        send_ix(&mut svm, spoof_ix, &customer, &[&customer, &fake_oracle]).is_err(),
        "spoofed oracle must be rejected"
    );

    // 2. Real oracle initializes Gold tier (score 85 -> 25% deposit = 25 CASH, 0.80% fee = 0.80 CASH)
    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrow {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint: cash_mint,
            customer_token_account: customer_ata,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            oracle: oracle.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_2022_PROGRAM_ID,
            rent: RENT_SYSVAR_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrow {
            reservation_id: res_id.to_string(),
            trust_score: 85,
            total_amount: 100_000_000,
            deadline,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer, &oracle]).expect("Token-2022 CASH init succeeds");
    assert_eq!(token_balance(&svm, &vault), 25_000_000);

    // 3. Unauthorized caller trying to release MUST fail
    let bad_rel_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseEscrow {
            oracle_trigger: attacker.pubkey(),
            protocol_config: config_pda(),
            customer: customer.pubkey(),
            mint: cash_mint,
            escrow_state,
            vault_token_account: vault,
            business_token_account: business_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_2022_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseEscrow {}.data(),
    };
    assert!(
        send_ix(&mut svm, bad_rel_ix, &attacker, &[&attacker]).is_err(),
        "unauthorized release must fail"
    );

    // 4. Real oracle with attacker treasury token account MUST fail
    let bad_treasury_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseEscrow {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            customer: customer.pubkey(),
            mint: cash_mint,
            escrow_state,
            vault_token_account: vault,
            business_token_account: business_ata,
            treasury_token_account: attacker_ata,
            token_program: TOKEN_2022_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseEscrow {}.data(),
    };
    assert!(
        send_ix(&mut svm, bad_treasury_ix, &oracle, &[&oracle]).is_err(),
        "attacker treasury account must fail"
    );

    // 5. Real oracle releases Token-2022 CASH to business + treasury
    let ok_rel_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseEscrow {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            customer: customer.pubkey(),
            mint: cash_mint,
            escrow_state,
            vault_token_account: vault,
            business_token_account: business_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_2022_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseEscrow {}.data(),
    };
    send_ix(&mut svm, ok_rel_ix, &oracle, &[&oracle]).expect("Token-2022 CASH release succeeds");
    assert_eq!(token_balance(&svm, &business_ata), 24_200_000); // 24.20 CASH
    assert_eq!(token_balance(&svm, &treasury_ata), 800_000); // 0.80 CASH
}

#[test]
fn test_dispute_freeze_and_sulha_resolution_split() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }

    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);

    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 100_000_000);
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let res_id = "res-dispute-001";
    let (escrow_state, vault) = escrow_pdas(res_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 3600;

    // Standard tier (score 60): 100% deposit = 100 USDC, 1.50% fee = 1.50 USDC
    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrow {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            customer_token_account: customer_ata,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            oracle: oracle.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
            rent: RENT_SYSVAR_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrow {
            reservation_id: res_id.to_string(),
            trust_score: 60,
            total_amount: 100_000_000,
            deadline,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer, &oracle]).unwrap();

    // Customer files dispute
    let dispute_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::DisputeEscrow {
            caller: customer.pubkey(),
            escrow_state,
        }
        .to_account_metas(None),
        data: instruction::DisputeEscrow {
            reason_hash: [7u8; 32],
        }
        .data(),
    };
    send_ix(&mut svm, dispute_ix, &customer, &[&customer]).expect("dispute succeeds");

    // Normal release MUST be blocked while Disputed
    let blocked_rel_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseEscrow {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            customer: customer.pubkey(),
            mint,
            escrow_state,
            vault_token_account: vault,
            business_token_account: business_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseEscrow {}.data(),
    };
    assert!(
        send_ix(&mut svm, blocked_rel_ix, &oracle, &[&oracle]).is_err(),
        "release must fail when escrow is disputed"
    );

    // Sulha oracle resolves 60% to business (6000 bps), 40% refund to customer
    let resolve_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ResolveDispute {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            customer: customer.pubkey(),
            mint,
            escrow_state,
            vault_token_account: vault,
            business_token_account: business_ata,
            customer_token_account: customer_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ResolveDispute {
            business_bps: 6_000,
        }
        .data(),
    };
    send_ix(&mut svm, resolve_ix, &oracle, &[&oracle]).expect("resolve_dispute succeeds");

    // 60 USDC gross to business -> proportional fee = 60% of 1.50 = 0.90 USDC -> business gets 59.10 USDC, customer gets 40.00 USDC
    assert_eq!(token_balance(&svm, &business_ata), 59_100_000);
    assert_eq!(token_balance(&svm, &treasury_ata), 900_000);
    assert_eq!(token_balance(&svm, &customer_ata), 40_000_000);
}

#[test]
fn test_refund_enforces_deadline_and_returns_full_deposit() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }

    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);

    let customer_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 100_000_000);

    let res_id = "res-refund-001";
    let (escrow_state, vault) = escrow_pdas(res_id, &customer.pubkey());
    let now = svm.get_sysvar::<Clock>().unix_timestamp;
    let deadline = now + 1000;

    // New user (score 20): 100% deposit = 50 USDC
    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrow {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            customer_token_account: customer_ata,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            oracle: oracle.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
            rent: RENT_SYSVAR_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrow {
            reservation_id: res_id.to_string(),
            trust_score: 20,
            total_amount: 50_000_000,
            deadline,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer, &oracle]).unwrap();

    // Early refund before deadline MUST fail
    let refund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RefundEscrow {
            customer: customer.pubkey(),
            mint,
            escrow_state,
            vault_token_account: vault,
            customer_token_account: customer_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RefundEscrow {}.data(),
    };
    assert!(
        send_ix(&mut svm, refund_ix.clone(), &customer, &[&customer]).is_err(),
        "early refund before deadline must fail"
    );

    // Advance Clock sysvar past deadline and rotate blockhash for retry
    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = deadline + 10;
    svm.set_sysvar(&clock);
    svm.expire_blockhash();

    // Refund now succeeds
    send_ix(&mut svm, refund_ix, &customer, &[&customer]).expect("post-deadline refund succeeds");
    assert_eq!(token_balance(&svm, &customer_ata), 100_000_000);
    assert!(svm.get_account(&vault).map(|a| a.lamports).unwrap_or(0) == 0);
}

// ─── Escrow v2 ──────────────────────────────────────────────────────────────

fn escrow_v2_pdas(reservation_id: &[u8; 32], customer: &Pubkey) -> (Pubkey, Pubkey) {
    let state = Pubkey::find_program_address(
        &[b"escrow_v2", reservation_id.as_ref(), customer.as_ref()],
        &ID,
    )
    .0;
    let vault = Pubkey::find_program_address(&[b"escrow_v2_vault", state.as_ref()], &ID).0;
    (state, vault)
}

fn milestone_pda(escrow: &Pubkey, index: u8) -> Pubkey {
    Pubkey::find_program_address(&[b"milestone", escrow.as_ref(), &[index]], &ID).0
}

#[test]
fn test_escrow_v2_optimistic_release() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    let cranker = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business, &cranker] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }
    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);
    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 200_000_000);
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let reservation_id = [7u8; 32];
    let (escrow_state, vault) = escrow_v2_pdas(&reservation_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 3600;

    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrowV2 {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrowV2 {
            reservation_id,
            policy_hash: [1u8; 32],
            terms_hash: [2u8; 32],
            total_amount: 100_000_000,
            platform_fee_bps: 150,
            release_mode: ReleaseMode::Optimistic,
            challenge_window: 0,
            arbitration_window: 0,
            deadline,
            nonce: 1,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer]).expect("initialize v2");

    for (index, amount) in [(0u8, 40_000_000u64), (1u8, 60_000_000u64)] {
        let ix = anchor_lang::solana_program::instruction::Instruction {
            program_id: ID,
            accounts: accounts::AddMilestone {
                customer: customer.pubkey(),
                escrow_state,
                milestone: milestone_pda(&escrow_state, index),
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: instruction::AddMilestone { index, amount }.data(),
        };
        send_ix(&mut svm, ix, &customer, &[&customer]).expect("add milestone");
    }

    let fund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::FundEscrow {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::FundEscrow { amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, fund_ix, &customer, &[&customer]).expect("fund");
    assert_eq!(token_balance(&svm, &vault), 100_000_000);

    let milestone0 = milestone_pda(&escrow_state, 0);
    let request_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RequestRelease {
            business: business.pubkey(),
            escrow_state,
            milestone: milestone0,
            vault_token_account: vault,
            mint,
            business_token_account: business_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RequestRelease { index: 0, bond_amount: 0 }.data(),
    };
    send_ix(&mut svm, request_ix, &business, &[&business]).expect("request release");

    // A customer cannot request release on the business's behalf.
    let bad_request_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RequestRelease {
            business: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            vault_token_account: vault,
            mint,
            business_token_account: business_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RequestRelease { index: 0, bond_amount: 0 }.data(),
    };
    assert!(send_ix(&mut svm, bad_request_ix, &customer, &[&customer]).is_err());

    let release_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseMilestone {
            cranker: cranker.pubkey(),
            escrow_state,
            milestone: milestone0,
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            protocol_config: config_pda(),
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseMilestone { index: 0 }.data(),
    };
    send_ix(&mut svm, release_ix, &cranker, &[&cranker]).expect("release");

    // 40 USDC milestone, 1.50% fee = 0.60 USDC
    assert_eq!(token_balance(&svm, &business_ata), 39_400_000);
    assert_eq!(token_balance(&svm, &treasury_ata), 600_000);

    let m_acc = svm.get_account(&milestone0).unwrap();
    let m = MilestoneState::try_deserialize(&mut m_acc.data.as_slice()).unwrap();
    assert_eq!(m.status, MilestoneStatus::Released);
    assert_eq!(m.released, 40_000_000);

    let s_acc = svm.get_account(&escrow_state).unwrap();
    let s = EscrowStateV2::try_deserialize(&mut s_acc.data.as_slice()).unwrap();
    assert_eq!(s.settled_count, 1);
    assert_eq!(s.status, EscrowV2Status::Active);
}

#[test]
fn test_escrow_v2_challenge_and_resolution() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let fake_oracle = Keypair::new();
    let attacker = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    let cranker = Keypair::new();
    for kp in [&admin, &oracle, &fake_oracle, &attacker, &customer, &business, &cranker] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }
    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);
    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 200_000_000);
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let reservation_id = [9u8; 32];
    let (escrow_state, vault) = escrow_v2_pdas(&reservation_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 3600;
    let milestone0 = milestone_pda(&escrow_state, 0);

    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrowV2 {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrowV2 {
            reservation_id,
            policy_hash: [1u8; 32],
            terms_hash: [2u8; 32],
            total_amount: 100_000_000,
            platform_fee_bps: 150,
            release_mode: ReleaseMode::Optimistic,
            challenge_window: 3600,
            arbitration_window: 0,
            deadline,
            nonce: 2,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer]).unwrap();

    let add_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::AddMilestone {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::AddMilestone { index: 0, amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, add_ix, &customer, &[&customer]).unwrap();

    let fund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::FundEscrow {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::FundEscrow { amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, fund_ix, &customer, &[&customer]).unwrap();

    let request_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RequestRelease {
            business: business.pubkey(),
            escrow_state,
            milestone: milestone0,
            vault_token_account: vault,
            mint,
            business_token_account: business_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RequestRelease { index: 0, bond_amount: 0 }.data(),
    };
    send_ix(&mut svm, request_ix, &business, &[&business]).unwrap();

    // Release before the challenge window MUST fail.
    let early_release_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseMilestone {
            cranker: cranker.pubkey(),
            escrow_state,
            milestone: milestone0,
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            protocol_config: config_pda(),
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseMilestone { index: 0 }.data(),
    };
    assert!(send_ix(&mut svm, early_release_ix, &cranker, &[&cranker]).is_err());

    // Only the customer may challenge.
    let bad_challenge_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ChallengeRelease {
            customer: attacker.pubkey(),
            escrow_state,
            milestone: milestone0,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ChallengeRelease {
            index: 0,
            reason_hash: [4u8; 32],
            bond_amount: 10_000_000,
        }
        .data(),
    };
    assert!(send_ix(&mut svm, bad_challenge_ix, &attacker, &[&attacker]).is_err());

    let challenge_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ChallengeRelease {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ChallengeRelease {
            index: 0,
            reason_hash: [4u8; 32],
            bond_amount: 10_000_000,
        }
        .data(),
    };
    send_ix(&mut svm, challenge_ix, &customer, &[&customer]).expect("challenge");
    assert_eq!(token_balance(&svm, &vault), 110_000_000);

    // A non-oracle cannot resolve.
    let bad_resolve_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ResolveChallenge {
            oracle_trigger: fake_oracle.pubkey(),
            protocol_config: config_pda(),
            escrow_state,
            milestone: milestone0,
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            customer_token_account: customer_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ResolveChallenge {
            index: 0,
            business_bps: 3_000,
            resolution_hash: [5u8; 32],
        }
        .data(),
    };
    assert!(send_ix(&mut svm, bad_resolve_ix, &fake_oracle, &[&fake_oracle]).is_err());

    let resolve_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ResolveChallenge {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            escrow_state,
            milestone: milestone0,
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            customer_token_account: customer_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ResolveChallenge {
            index: 0,
            business_bps: 3_000,
            resolution_hash: [5u8; 32],
        }
        .data(),
    };
    send_ix(&mut svm, resolve_ix, &oracle, &[&oracle]).expect("resolve");

    // 100 USDC milestone at 30%: business gross 30, fee 0.45, payout 29.55.
    // Challenge upheld (< 50%), so the 10 USDC bond returns to the customer.
    assert_eq!(token_balance(&svm, &business_ata), 29_550_000);
    assert_eq!(token_balance(&svm, &treasury_ata), 450_000);
    // 200 - 100 funded - 10 bond + 70 refund + 10 bond back = 170
    assert_eq!(token_balance(&svm, &customer_ata), 170_000_000);
    assert_eq!(token_balance(&svm, &vault), 0);

    let m_acc = svm.get_account(&milestone0).unwrap();
    let m = MilestoneState::try_deserialize(&mut m_acc.data.as_slice()).unwrap();
    assert_eq!(m.status, MilestoneStatus::Released);
    assert_eq!(m.resolution_hash, [5u8; 32]);
}

#[test]
fn test_escrow_v2_refund_after_deadline() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }
    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);
    let customer_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 100_000_000);

    let reservation_id = [11u8; 32];
    let (escrow_state, vault) = escrow_v2_pdas(&reservation_id, &customer.pubkey());
    let now = svm.get_sysvar::<Clock>().unix_timestamp;
    let deadline = now + 1000;

    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrowV2 {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrowV2 {
            reservation_id,
            policy_hash: [1u8; 32],
            terms_hash: [2u8; 32],
            total_amount: 50_000_000,
            platform_fee_bps: 100,
            release_mode: ReleaseMode::Milestone,
            challenge_window: 600,
            arbitration_window: 0,
            deadline,
            nonce: 3,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer]).unwrap();

    let add_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::AddMilestone {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone_pda(&escrow_state, 0),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::AddMilestone { index: 0, amount: 50_000_000 }.data(),
    };
    send_ix(&mut svm, add_ix, &customer, &[&customer]).unwrap();

    let fund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::FundEscrow {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::FundEscrow { amount: 50_000_000 }.data(),
    };
    send_ix(&mut svm, fund_ix, &customer, &[&customer]).unwrap();

    let refund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RefundRemaining {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            vault_token_account: vault,
            customer_token_account: customer_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RefundRemaining {}.data(),
    };
    assert!(send_ix(&mut svm, refund_ix.clone(), &customer, &[&customer]).is_err());

    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = deadline + 10;
    svm.set_sysvar(&clock);
    svm.expire_blockhash();

    send_ix(&mut svm, refund_ix, &customer, &[&customer]).expect("refund after deadline");
    assert_eq!(token_balance(&svm, &customer_ata), 100_000_000);
    assert!(svm.get_account(&vault).map(|a| a.lamports).unwrap_or(0) == 0);

    let s_acc = svm.get_account(&escrow_state).unwrap();
    let s = EscrowStateV2::try_deserialize(&mut s_acc.data.as_slice()).unwrap();
    assert_eq!(s.status, EscrowV2Status::Refunded);
}

#[test]
fn test_escrow_v2_reservation_and_refund_race() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    let cranker = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business, &cranker] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }
    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);
    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 100_000_000);
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let reservation_id = [13u8; 32];
    let (escrow_state, vault) = escrow_v2_pdas(&reservation_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 1000;

    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrowV2 {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrowV2 {
            reservation_id,
            policy_hash: [1u8; 32],
            terms_hash: [2u8; 32],
            total_amount: 100_000_000,
            platform_fee_bps: 100,
            release_mode: ReleaseMode::Optimistic,
            challenge_window: 600,
            arbitration_window: 0,
            deadline,
            nonce: 4,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer]).unwrap();

    for (index, amount) in [(0u8, 40_000_000u64), (1u8, 60_000_000u64)] {
        let ix = anchor_lang::solana_program::instruction::Instruction {
            program_id: ID,
            accounts: accounts::AddMilestone {
                customer: customer.pubkey(),
                escrow_state,
                milestone: milestone_pda(&escrow_state, index),
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: instruction::AddMilestone { index, amount }.data(),
        };
        send_ix(&mut svm, ix, &customer, &[&customer]).unwrap();
    }

    // Fund only the first milestone.
    let fund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::FundEscrow {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::FundEscrow { amount: 40_000_000 }.data(),
    };
    send_ix(&mut svm, fund_ix, &customer, &[&customer]).unwrap();

    let request = |index: u8| anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RequestRelease {
            business: business.pubkey(),
            escrow_state,
            milestone: milestone_pda(&escrow_state, index),
            vault_token_account: vault,
            mint,
            business_token_account: business_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RequestRelease { index, bond_amount: 0 }.data(),
    };
    send_ix(&mut svm, request(0), &business, &[&business]).expect("request 0");

    // The 40 already promised to milestone 0 cannot back milestone 1.
    assert!(
        send_ix(&mut svm, request(1), &business, &[&business]).is_err(),
        "second request must not over-reserve the vault"
    );

    // Past the deadline, refund must wait for the pending release.
    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = deadline + 10;
    svm.set_sysvar(&clock);
    svm.expire_blockhash();

    let refund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RefundRemaining {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            vault_token_account: vault,
            customer_token_account: customer_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RefundRemaining {}.data(),
    };
    assert!(
        send_ix(&mut svm, refund_ix.clone(), &customer, &[&customer]).is_err(),
        "refund must not race a pending release"
    );

    // The release was requested before the deadline, so it still settles.
    let release_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ReleaseMilestone {
            cranker: cranker.pubkey(),
            escrow_state,
            milestone: milestone_pda(&escrow_state, 0),
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            protocol_config: config_pda(),
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ReleaseMilestone { index: 0 }.data(),
    };
    send_ix(&mut svm, release_ix, &cranker, &[&cranker]).expect("release after deadline");
    assert_eq!(token_balance(&svm, &business_ata), 39_600_000);
    assert_eq!(token_balance(&svm, &treasury_ata), 400_000);

    // The earlier rejected attempt used the same message; rotate the blockhash
    // so this is a new transaction rather than an AlreadyProcessed replay.
    svm.expire_blockhash();
    send_ix(&mut svm, refund_ix, &customer, &[&customer]).expect("refund once nothing is reserved");
    assert!(svm.get_account(&vault).map(|a| a.lamports).unwrap_or(0) == 0);
}

#[test]
fn test_escrow_v2_arbitration_timeout_neutral_split() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    let cranker = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business, &cranker] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }
    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);
    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 200_000_000);
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 0);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let reservation_id = [17u8; 32];
    let (escrow_state, vault) = escrow_v2_pdas(&reservation_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 10_000;
    let milestone0 = milestone_pda(&escrow_state, 0);

    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrowV2 {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrowV2 {
            reservation_id,
            policy_hash: [1u8; 32],
            terms_hash: [2u8; 32],
            total_amount: 100_000_000,
            platform_fee_bps: 150,
            release_mode: ReleaseMode::Optimistic,
            challenge_window: 600,
            arbitration_window: 600,
            deadline,
            nonce: 5,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer]).unwrap();

    let add_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::AddMilestone {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::AddMilestone { index: 0, amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, add_ix, &customer, &[&customer]).unwrap();

    let fund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::FundEscrow {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::FundEscrow { amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, fund_ix, &customer, &[&customer]).unwrap();

    let request_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RequestRelease {
            business: business.pubkey(),
            escrow_state,
            milestone: milestone0,
            vault_token_account: vault,
            mint,
            business_token_account: business_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RequestRelease { index: 0, bond_amount: 0 }.data(),
    };
    send_ix(&mut svm, request_ix, &business, &[&business]).unwrap();

    let challenge_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ChallengeRelease {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ChallengeRelease {
            index: 0,
            reason_hash: [4u8; 32],
            bond_amount: 10_000_000,
        }
        .data(),
    };
    send_ix(&mut svm, challenge_ix, &customer, &[&customer]).unwrap();

    let resolve = |bps: u16| anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ResolveChallenge {
            oracle_trigger: cranker.pubkey(),
            protocol_config: config_pda(),
            escrow_state,
            milestone: milestone0,
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            customer_token_account: customer_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ResolveChallenge {
            index: 0,
            business_bps: bps,
            resolution_hash: [0u8; 32],
        }
        .data(),
    };

    // Before the timeout a non-authority cannot settle, and never with a skewed split.
    assert!(send_ix(&mut svm, resolve(5_000), &cranker, &[&cranker]).is_err());

    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp += 601;
    svm.set_sysvar(&clock);
    svm.expire_blockhash();

    // After the timeout the split is forced to neutral.
    assert!(send_ix(&mut svm, resolve(6_000), &cranker, &[&cranker]).is_err());
    svm.expire_blockhash();
    send_ix(&mut svm, resolve(5_000), &cranker, &[&cranker]).expect("timeout settlement");

    // 100 milestone at 50%: business gross 50, fee 0.75, payout 49.25.
    // Bond returns to the customer because the authority never decided.
    assert_eq!(token_balance(&svm, &business_ata), 49_250_000);
    assert_eq!(token_balance(&svm, &treasury_ata), 750_000);
    assert_eq!(token_balance(&svm, &customer_ata), 150_000_000);
}

#[test]
fn test_escrow_v2_request_bond_routes_to_winner() {
    let mut svm = setup_svm();
    let admin = Keypair::new();
    let oracle = Keypair::new();
    let customer = Keypair::new();
    let business = Keypair::new();
    let treasury = Keypair::new();
    for kp in [&admin, &oracle, &customer, &business] {
        svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    }
    init_protocol(&mut svm, &admin, &oracle, &treasury.pubkey());

    let mint = Keypair::new().pubkey();
    create_mint_account(&mut svm, &mint, TOKEN_PROGRAM_ID, 6);
    let customer_ata = Keypair::new().pubkey();
    let business_ata = Keypair::new().pubkey();
    let treasury_ata = Keypair::new().pubkey();
    create_token_account(&mut svm, &customer_ata, &mint, &customer.pubkey(), TOKEN_PROGRAM_ID, 200_000_000);
    create_token_account(&mut svm, &business_ata, &mint, &business.pubkey(), TOKEN_PROGRAM_ID, 20_000_000);
    create_token_account(&mut svm, &treasury_ata, &mint, &treasury.pubkey(), TOKEN_PROGRAM_ID, 0);

    let reservation_id = [19u8; 32];
    let (escrow_state, vault) = escrow_v2_pdas(&reservation_id, &customer.pubkey());
    let deadline = svm.get_sysvar::<Clock>().unix_timestamp + 3600;
    let milestone0 = milestone_pda(&escrow_state, 0);

    let init_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::InitializeEscrowV2 {
            customer: customer.pubkey(),
            business: business.pubkey(),
            mint,
            protocol_config: config_pda(),
            escrow_state,
            vault_token_account: vault,
            system_program: SYSTEM_PROGRAM_ID,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::InitializeEscrowV2 {
            reservation_id,
            policy_hash: [1u8; 32],
            terms_hash: [2u8; 32],
            total_amount: 100_000_000,
            platform_fee_bps: 150,
            release_mode: ReleaseMode::Optimistic,
            challenge_window: 600,
            arbitration_window: 0,
            deadline,
            nonce: 6,
        }
        .data(),
    };
    send_ix(&mut svm, init_ix, &customer, &[&customer]).unwrap();

    let add_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::AddMilestone {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::AddMilestone { index: 0, amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, add_ix, &customer, &[&customer]).unwrap();

    let fund_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::FundEscrow {
            customer: customer.pubkey(),
            escrow_state,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::FundEscrow { amount: 100_000_000 }.data(),
    };
    send_ix(&mut svm, fund_ix, &customer, &[&customer]).unwrap();

    let request_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::RequestRelease {
            business: business.pubkey(),
            escrow_state,
            milestone: milestone0,
            vault_token_account: vault,
            mint,
            business_token_account: business_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::RequestRelease { index: 0, bond_amount: 5_000_000 }.data(),
    };
    send_ix(&mut svm, request_ix, &business, &[&business]).expect("request with bond");
    assert_eq!(token_balance(&svm, &business_ata), 15_000_000);
    assert_eq!(token_balance(&svm, &vault), 105_000_000);

    let challenge_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ChallengeRelease {
            customer: customer.pubkey(),
            escrow_state,
            milestone: milestone0,
            mint,
            customer_token_account: customer_ata,
            vault_token_account: vault,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ChallengeRelease {
            index: 0,
            reason_hash: [4u8; 32],
            bond_amount: 10_000_000,
        }
        .data(),
    };
    send_ix(&mut svm, challenge_ix, &customer, &[&customer]).unwrap();

    let resolve_ix = anchor_lang::solana_program::instruction::Instruction {
        program_id: ID,
        accounts: accounts::ResolveChallenge {
            oracle_trigger: oracle.pubkey(),
            protocol_config: config_pda(),
            escrow_state,
            milestone: milestone0,
            mint,
            vault_token_account: vault,
            business_token_account: business_ata,
            customer_token_account: customer_ata,
            treasury_token_account: treasury_ata,
            token_program: TOKEN_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: instruction::ResolveChallenge {
            index: 0,
            business_bps: 3_000,
            resolution_hash: [5u8; 32],
        }
        .data(),
    };
    send_ix(&mut svm, resolve_ix, &oracle, &[&oracle]).expect("resolve");

    // Challenge upheld: both bonds go to the customer.
    // business: 20 - 5 bond + 29.55 payout = 44.55
    assert_eq!(token_balance(&svm, &business_ata), 44_550_000);
    // customer: 200 - 100 funded - 10 challenge + 70 refund + 10 + 5 bonds = 175
    assert_eq!(token_balance(&svm, &customer_ata), 175_000_000);
    assert_eq!(token_balance(&svm, &treasury_ata), 450_000);
    assert_eq!(token_balance(&svm, &vault), 0);
}
