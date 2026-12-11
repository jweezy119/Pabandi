import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { stripeService } from './stripe.service';
import { offrampService } from './offramp.service';

// Flat payout fee (the "remittance killer" — 1.5% vs ~7% Western Union / bank wires)
const PAYOUT_FEE_PCT = 1.5;

export class PayoutService {
  /**
   * Resolve the user's passport band to gate cash-outs (band E = blocked).
   * Chain: User.walletAddress -> LinkedInProfile.walletAddress -> trustBand
   */
  private async resolveBand(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return 'E';
    const ts = user.trustScore || 50;
    return ts >= 90 ? 'A' : ts >= 70 ? 'B' : ts >= 50 ? 'C' : ts >= 30 ? 'D' : 'E';
  }

  /** Quote a cash-out: shows fee + net delivered. */
  async quote(userId: string, amountUsdc: number) {
    const band = await this.resolveBand(userId);
    const eligible = band !== 'E';
    const fee = +(amountUsdc * (PAYOUT_FEE_PCT / 100)).toFixed(2);
    return {
      band,
      eligible,
      amountUsdc,
      feeUsdc: fee,
      netUsdc: +(amountUsdc - fee).toFixed(2),
      feePct: PAYOUT_FEE_PCT,
      vsRemittance: +((amountUsdc * 0.07) - fee).toFixed(2), // savings vs 7% remittance
      note: eligible ? 'Instant cash-out at 1.5% (vs ~7% remittance).' : 'Band E — build trust to unlock cash-outs.',
    };
  }

  /** Request a cash-out of earned USDC to a real off-ramp rail.
   *  method: BANK (simulated/local), CONNECT (real Stripe transfer), LOCAL (real P2P off-ramp intent to mobile wallet/bank), CASHAPP (Cash App balance).
   *  destinationRef / mobile optional for LOCAL (JazzCash/Easypaisa/Raast account). */
  async request(userId: string, amountUsdc: number, method: 'BANK' | 'CONNECT' | 'LOCAL' | 'CASHAPP' = 'BANK', destinationRef?: string) {
    if (!Number.isFinite(amountUsdc) || amountUsdc <= 0) throw new Error('Invalid amount');
    const band = await this.resolveBand(userId);
    if (band === 'E') throw new Error('Trust band E — build your Trust Passport to unlock cash-outs.');

    const userRow = await prisma.user.findUnique({ where: { id: userId } });
    if (!userRow) throw new Error('User not found');
    // The authoritative balance check happens inside the transaction below.
    // Reading the balance here and decrementing later is a TOCTOU race: two
    // concurrent payouts both see enough funds and the balance goes negative.

    const fee = +(amountUsdc * (PAYOUT_FEE_PCT / 100)).toFixed(2);
    const net = +(amountUsdc - fee).toFixed(2);

    // Atomically reserve/debit USDC balance and create a PENDING payout BEFORE any external transfer.
    const pendingPayout = await prisma.$transaction(async (tx) => {
      const debited = await tx.user.updateMany({
        where: { id: userId, usdcBalance: { gte: amountUsdc } },
        data: { usdcBalance: { decrement: amountUsdc } },
      });
      if (debited.count === 0) {
        throw new Error('Insufficient USDC balance');
      }
      return tx.payout.create({
        data: {
          userId,
          amountUsdc,
          feeUsdc: fee,
          netUsdc: net,
          method,
          destinationRef: destinationRef || null,
          status: 'PENDING',
        },
      });
    });

    let destRef: string | null = destinationRef || null;
    let txHash: string | null = null;
    let status: 'PENDING' | 'SETTLED' | 'FAILED' = 'SETTLED';
    let offrampIntentId: string | null = null;

    try {
      if (method === 'BANK') {
        destRef = destinationRef || 'SIMULATED';
      } else if (method === 'CONNECT') {
        const connectId = process.env.STRIPE_CONNECT_ACCOUNT_ID;
        if (connectId && process.env.STRIPE_SECRET_KEY) {
          const t = await stripeService.payoutToConnect(net, connectId);
          txHash = t.id;
          destRef = connectId;
          status = 'SETTLED';
          logger.info(`[Payout] Stripe Connect transfer ${t.id} for ${userId} net $${net}.`);
        } else {
          destRef = 'SIMULATED';
        }
      } else if (method === 'LOCAL') {
        const intent = await offrampService.requestIntent(
          (userRow.walletAddress || userId),
          net,
          280, // indicative USDC->PKR rate; LP matches live
          'JazzCash',
          (destinationRef || userRow.walletAddress || userId).slice(0, 64),
          undefined,
          `pabandi-payout-${userId}-${Date.now()}`,
        );
        offrampIntentId = intent.id;
        destRef = `OFFRAMP:${intent.id}`;
        status = 'PENDING';
        logger.info(`[Payout] Off-ramp intent ${intent.id} created for ${userId} net $${net}.`);
      } else if (method === 'CASHAPP') {
        const { cashAppService } = await import('./cashapp.service');
        const quote = await cashAppService.getOfframpQuote({
          cryptoAmount: net,
          cryptoCurrency: 'USDC',
          fiatCurrency: 'USD',
        });
        const link = await cashAppService.createPaymentLink({
          amount: quote.netAmount,
          currency: 'USD',
          reference: `pabandi-payout-${userId}-${Date.now()}`,
          note: `Pabandi cash-out ${net} USDC`,
        });
        destRef = `CASHAPP:${link.id}`;
        txHash = link.url;
        status = 'PENDING';
        logger.info(`[Payout] CashApp payment link ${link.id} created for ${userId} net $${quote.netAmount}.`);
      }

      const payout = await prisma.payout.update({
        where: { id: pendingPayout.id },
        data: { destinationRef: destRef, status, txHash },
      });

      logger.info(`[Payout] ${amountUsdc} USDC cashed out for ${userId} (band ${band}, fee ${fee}, net ${net}, method ${method}).`);
      return payout;
    } catch (err: any) {
      // External rail failed — refund reserved balance and mark payout FAILED
      await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { usdcBalance: { increment: amountUsdc } },
        }),
        prisma.payout.update({
          where: { id: pendingPayout.id },
          data: { status: 'FAILED' },
        }),
      ]);
      logger.error(`[Payout] External payout failed for ${userId}, balance refunded: ${err?.message}`);
      throw err;
    }
  }

  /** Payout history for a user. */
  async history(userId: string) {
    return prisma.payout.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }
}

export const payoutService = new PayoutService();
