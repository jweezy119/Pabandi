import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  deriveAssociatedTokenAddress,
} from '../utils/solana';
import { logger } from '../utils/logger';
import {
  buildAddMilestone,
  buildChallengeRelease,
  buildFundEscrow,
  buildInitializeEscrowV2,
  buildRefundRemaining,
  buildReleaseMilestone,
  buildRequestRelease,
  buildResolveChallenge,
  buildSubmitEvidence,
  decodeEscrowV2State,
  decodeMilestoneState,
  deriveEscrowV2State,
  deriveEscrowV2Vault,
  deriveMilestone,
  deriveProtocolConfig,
  ESCROW_V2_PROGRAM_ID,
  ReleaseMode,
} from './escrowV2.service';

/**
 * Server-side orchestration for escrow v2.
 *
 * The split follows who must sign:
 *
 * - customer/business actions are returned as unsigned transactions. The
 *   server cannot execute them even if it wanted to, because the on-chain
 *   program requires that party's signature.
 * - release/resolve are oracle-only on-chain. Those are sent here, and the
 *   route gates them by role.
 */

const SOLANA_CLUSTER = (process.env.SOLANA_CLUSTER || 'devnet').toLowerCase();
const IS_MAINNET = SOLANA_CLUSTER === 'mainnet-beta' || SOLANA_CLUSTER === 'mainnet';

const TREASURY_WALLET = new PublicKey(
  process.env.PABANDI_TREASURY_WALLET ||
    process.env.SOLANA_TREASURY_WALLET ||
    'F5W934e6qJb8z2GZJj3kGjUfN6xLqK4W7CpHbBvRmN3D',
);
const CASH_MINT =
  process.env.SOLANA_CASH_MINT || 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH';

const connection = new Connection(
  process.env.SOLANA_RPC_URL ||
    (IS_MAINNET ? 'https://api.mainnet-beta.solana.com' : 'https://api.devnet.solana.com'),
  'confirmed',
);

let oracle: Keypair | null = null;
const oracleSecret = process.env.SOLANA_ORACLE_SECRET_KEY;
if (oracleSecret) {
  oracle = Keypair.fromSecretKey(new Uint8Array(JSON.parse(oracleSecret)));
}

function tokenProgramFor(mint: PublicKey, override?: string): PublicKey {
  if (override) return new PublicKey(override);
  return mint.toBase58() === CASH_MINT ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
}

function requireOracle(): Keypair {
  if (!oracle) throw new Error('SOLANA_ORACLE_SECRET_KEY is not configured');
  return oracle;
}

async function serializeUnsigned(
  transaction: Transaction,
  feePayer: PublicKey,
): Promise<{ transaction: string; blockhash: string; lastValidBlockHeight: number }> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  transaction.feePayer = feePayer;
  transaction.recentBlockhash = blockhash;
  return {
    transaction: transaction
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString('base64'),
    blockhash,
    lastValidBlockHeight,
  };
}

async function sendOracleTransaction(transaction: Transaction): Promise<string> {
  const signer = requireOracle();
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  transaction.feePayer = signer.publicKey;
  transaction.recentBlockhash = blockhash;
  transaction.sign(signer);
  const signature = await connection.sendRawTransaction(transaction.serialize());
  await connection.confirmTransaction(signature, 'confirmed');
  return signature;
}

async function fetchEscrow(escrowState: PublicKey) {
  const info = await connection.getAccountInfo(escrowState);
  if (!info) throw new Error('Escrow account not found');
  return decodeEscrowV2State(info.data as Buffer);
}

export const solanaEscrowV2Service = {
  getProgramInfo() {
    return {
      programId: ESCROW_V2_PROGRAM_ID.toBase58(),
      protocolConfig: deriveProtocolConfig().toBase58(),
      treasuryWallet: TREASURY_WALLET.toBase58(),
      cluster: SOLANA_CLUSTER,
      oracleConfigured: Boolean(oracle),
    };
  },

  /**
   * Build one unsigned transaction that opens the escrow, adds every
   * milestone and optionally funds it. All of it is customer-signed, so
   * batching removes three round trips without changing who authorizes it.
   */
  async openEscrow(params: {
    customer: PublicKey;
    business: PublicKey;
    mint: PublicKey;
    reservationId: Buffer;
    policyHash: Buffer;
    termsHash: Buffer;
    totalAmount: bigint;
    platformFeeBps: number;
    releaseMode: ReleaseMode;
    challengeWindow: bigint;
    arbitrationWindow: bigint;
    deadline: bigint;
    nonce: bigint;
    milestones: bigint[];
    fundAmount?: bigint;
    tokenProgram?: string;
  }) {
    if (!params.milestones.length) throw new Error('At least one milestone is required');
    const tokenProgram = tokenProgramFor(params.mint, params.tokenProgram);
    const escrowState = deriveEscrowV2State(params.reservationId, params.customer);
    const vault = deriveEscrowV2Vault(escrowState);

    const instructions = [
      buildInitializeEscrowV2({
        customer: params.customer,
        business: params.business,
        mint: params.mint,
        reservationId: params.reservationId,
        policyHash: params.policyHash,
        termsHash: params.termsHash,
        totalAmount: params.totalAmount,
        platformFeeBps: params.platformFeeBps,
        releaseMode: params.releaseMode,
        challengeWindow: params.challengeWindow,
        arbitrationWindow: params.arbitrationWindow,
        deadline: params.deadline,
        nonce: params.nonce,
        tokenProgram,
      }),
    ];

    params.milestones.forEach((amount, index) => {
      instructions.push(
        buildAddMilestone({ customer: params.customer, escrowState, index, amount }),
      );
    });

    if (params.fundAmount && params.fundAmount > 0n) {
      const customerAta = await deriveAssociatedTokenAddress(
        params.mint,
        params.customer,
        tokenProgram,
      );
      instructions.push(
        buildFundEscrow({
          customer: params.customer,
          escrowState,
          mint: params.mint,
          customerTokenAccount: customerAta,
          vault,
          amount: params.fundAmount,
          tokenProgram,
        }),
      );
    }

    const serialized = await serializeUnsigned(
      new Transaction().add(...instructions),
      params.customer,
    );
    return {
      escrowState: escrowState.toBase58(),
      vault: vault.toBase58(),
      milestones: params.milestones.map((_, index) => deriveMilestone(escrowState, index).toBase58()),
      ...serialized,
    };
  },

  async getEscrow(escrowStateStr: string) {
    const escrowState = new PublicKey(escrowStateStr);
    const state = await fetchEscrow(escrowState);
    const milestones = [];
    for (let index = 0; index < state.milestoneCount; index += 1) {
      const address = deriveMilestone(escrowState, index);
      const info = await connection.getAccountInfo(address);
      milestones.push(
        info
          ? { address: address.toBase58(), ...decodeMilestoneState(info.data as Buffer) }
          : { address: address.toBase58(), missing: true },
      );
    }
    return { address: escrowState.toBase58(), ...state, milestones };
  },

  async buildEvidenceTx(params: {
    submitter: PublicKey;
    escrowState: PublicKey;
    index: number;
    evidenceHash: Buffer;
  }) {
    const instruction = buildSubmitEvidence(params);
    return serializeUnsigned(new Transaction().add(instruction), params.submitter);
  },

  async buildRequestReleaseTx(params: {
    business: PublicKey;
    escrowState: PublicKey;
    index: number;
    bondAmount: bigint;
    tokenProgram?: string;
  }) {
    const state = await fetchEscrow(params.escrowState);
    const tokenProgram = tokenProgramFor(state.mint, params.tokenProgram);
    const businessAta = await deriveAssociatedTokenAddress(
      state.mint,
      params.business,
      tokenProgram,
    );
    const instruction = buildRequestRelease({
      business: params.business,
      escrowState: params.escrowState,
      mint: state.mint,
      businessTokenAccount: businessAta,
      vault: deriveEscrowV2Vault(params.escrowState),
      index: params.index,
      bondAmount: params.bondAmount,
      tokenProgram,
    });
    return serializeUnsigned(new Transaction().add(instruction), params.business);
  },

  async buildChallengeTx(params: {
    customer: PublicKey;
    escrowState: PublicKey;
    index: number;
    reasonHash: Buffer;
    bondAmount: bigint;
    tokenProgram?: string;
  }) {
    const state = await fetchEscrow(params.escrowState);
    const tokenProgram = tokenProgramFor(state.mint, params.tokenProgram);
    const customerAta = await deriveAssociatedTokenAddress(
      state.mint,
      params.customer,
      tokenProgram,
    );
    const instruction = buildChallengeRelease({
      customer: params.customer,
      escrowState: params.escrowState,
      mint: state.mint,
      customerTokenAccount: customerAta,
      vault: deriveEscrowV2Vault(params.escrowState),
      index: params.index,
      reasonHash: params.reasonHash,
      bondAmount: params.bondAmount,
      tokenProgram,
    });
    return serializeUnsigned(new Transaction().add(instruction), params.customer);
  },

  async buildRefundTx(params: {
    customer: PublicKey;
    escrowState: PublicKey;
    tokenProgram?: string;
  }) {
    const state = await fetchEscrow(params.escrowState);
    const tokenProgram = tokenProgramFor(state.mint, params.tokenProgram);
    const customerAta = await deriveAssociatedTokenAddress(
      state.mint,
      params.customer,
      tokenProgram,
    );
    const instruction = buildRefundRemaining({
      customer: params.customer,
      escrowState: params.escrowState,
      mint: state.mint,
      vault: deriveEscrowV2Vault(params.escrowState),
      customerTokenAccount: customerAta,
      tokenProgram,
    });
    return serializeUnsigned(new Transaction().add(instruction), params.customer);
  },

  /** Oracle-signed: release an unchallenged milestone after its window. */
  async triggerRelease(params: { escrowState: PublicKey; index: number; tokenProgram?: string }) {
    const state = await fetchEscrow(params.escrowState);
    const tokenProgram = tokenProgramFor(state.mint, params.tokenProgram);
    const businessAta = await deriveAssociatedTokenAddress(
      state.mint,
      state.business,
      tokenProgram,
    );
    const treasuryAta = await deriveAssociatedTokenAddress(
      state.mint,
      TREASURY_WALLET,
      tokenProgram,
    );
    const instruction = buildReleaseMilestone({
      cranker: requireOracle().publicKey,
      escrowState: params.escrowState,
      mint: state.mint,
      vault: deriveEscrowV2Vault(params.escrowState),
      businessTokenAccount: businessAta,
      treasuryTokenAccount: treasuryAta,
      index: params.index,
      tokenProgram,
    });
    const signature = await sendOracleTransaction(new Transaction().add(instruction));
    logger.info(`[EscrowV2] released milestone ${params.index} of ${params.escrowState.toBase58()}: ${signature}`);
    return { signature };
  },

  /** Oracle-signed: resolve a challenged milestone at an explicit split. */
  async triggerResolve(params: {
    escrowState: PublicKey;
    index: number;
    businessBps: number;
    resolutionHash: Buffer;
    tokenProgram?: string;
  }) {
    const state = await fetchEscrow(params.escrowState);
    const tokenProgram = tokenProgramFor(state.mint, params.tokenProgram);
    const businessAta = await deriveAssociatedTokenAddress(
      state.mint,
      state.business,
      tokenProgram,
    );
    const customerAta = await deriveAssociatedTokenAddress(
      state.mint,
      state.customer,
      tokenProgram,
    );
    const treasuryAta = await deriveAssociatedTokenAddress(
      state.mint,
      TREASURY_WALLET,
      tokenProgram,
    );
    const instruction = buildResolveChallenge({
      signer: requireOracle().publicKey,
      escrowState: params.escrowState,
      mint: state.mint,
      vault: deriveEscrowV2Vault(params.escrowState),
      businessTokenAccount: businessAta,
      customerTokenAccount: customerAta,
      treasuryTokenAccount: treasuryAta,
      index: params.index,
      businessBps: params.businessBps,
      resolutionHash: params.resolutionHash,
      tokenProgram,
    });
    const signature = await sendOracleTransaction(new Transaction().add(instruction));
    logger.info(`[EscrowV2] resolved milestone ${params.index} at ${params.businessBps} bps: ${signature}`);
    return { signature };
  },
};

/** Deserialize a customer-signed transaction back to bytes for inspection/tests. */
export function inspectUnsignedTransaction(base64: string): VersionedTransaction {
  return VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
}
