import { logger } from '../utils/logger';
import { parseInvoiceNote } from './square-connection.service';
import { alreadyReconciled, reconcileIncomingPayment } from './auto-reconciliation.service';
import { recordSquareAnomaly } from './square-anomaly.service';
import { squareClient } from './squareCheckout.service';

/**
 * Periodic reconciliation backfill for missed Square invoice webhooks.
 *
 * WHY THIS EXISTS
 * ---------------
 * The Square webhook path reconciles every completed payment, but webhooks
 * can be missed (deployment restarts, endpoint outages, a 5xx that Square
 * eventually gives up on) or a reconciliation can fail before its match row
 * is committed. The money still landed; the invoice is still unpaid. This
 * sweep lists recent Square payments, reads the invoice id out of the Pabandi
 * checkout note, and feeds any payment that has no ReconciliationMatch row
 * through the same idempotent matcher the webhook uses.
 *
 * SCOPE
 * -----
 * Only payments whose note is an invoice note are reconciled. Booking
 * deposits and agent/Universal escrows have their own settlement paths and
 * are deliberately not re-interpreted here; a booking payment must not be
 * matched to an invoice by amount.
 *
 * IDEMPOTENCY
 * -----------
 * `alreadyReconciled(square:${paymentId})` is checked before calling the
 * matcher, and the matcher itself claims `paymentRef` with a unique insert.
 * Re-scanning a 24-hour window therefore cannot double-settle. A payment
 * already queued/orphan for human review is skipped, not re-run.
 *
 * FAILURES
 * --------
 * A reconciliation that throws is recorded as a HIGH RECONCILIATION_SWEEP_ERROR
 * anomaly (which the outbox dispatcher delivers to Telegram) and does not
 * abort the rest of the sweep. The list call itself propagates so the cron
 * logs a failed sweep rather than pretending it succeeded.
 */

const SWEEP_LOOKBACK_HOURS = 24;
const SWEEP_PAGE_SIZE = 100;
const SWEEP_MAX_PAGES = 20;

export interface ReconciliationSweepResult {
  scanned: number;
  skipped: number;
  matched: number;
  queued: number;
  orphan: number;
  duplicates: number;
  errors: number;
  disabled: boolean;
}

const emptyResult = (): ReconciliationSweepResult => ({
  scanned: 0,
  skipped: 0,
  matched: 0,
  queued: 0,
  orphan: 0,
  duplicates: 0,
  errors: 0,
  disabled: false,
});

function toMajor(amount: bigint | number | null | undefined): number {
  if (amount === null || amount === undefined) return 0;
  return typeof amount === 'bigint' ? Number(amount / 100n) : Math.round(Number(amount) / 100);
}

export async function reconcileRecentSquarePayments(
  opts: { lookbackHours?: number; maxPages?: number } = {},
): Promise<ReconciliationSweepResult> {
  if (process.env.RECONCILIATION_AUTO_MATCH === 'false') {
    return { ...emptyResult(), disabled: true };
  }

  const lookbackHours = opts.lookbackHours ?? SWEEP_LOOKBACK_HOURS;
  const maxPages = opts.maxPages ?? SWEEP_MAX_PAGES;
  const beginTime = new Date(Date.now() - lookbackHours * 3_600_000).toISOString();
  const endTime = new Date().toISOString();

  const result = emptyResult();
  const seen = new Set<string>();
  let cursor: string | undefined;
  let page = 0;

  do {
    const pageResponse = await squareClient.payments.list({
      beginTime,
      endTime,
      limit: SWEEP_PAGE_SIZE,
      cursor,
      sortField: 'CREATED_AT',
      sortOrder: 'DESC',
    });
    page++;

    for (const payment of pageResponse.data ?? []) {
      result.scanned++;

      const id = payment.id;
      if (!id || seen.has(id)) {
        result.skipped++;
        continue;
      }
      seen.add(id);

      if (payment.status !== 'COMPLETED') {
        result.skipped++;
        continue;
      }

      // Only invoice-linked payments belong here. Booking/escrow notes are
      // handled by their own settlement paths, not by invoice matching.
      const parsed = parseInvoiceNote(payment.note);
      if (!parsed) {
        result.skipped++;
        continue;
      }

      if (!payment.amountMoney?.amount) {
        result.skipped++;
        continue;
      }

      if (await alreadyReconciled(`square:${id}`)) {
        result.duplicates++;
        continue;
      }

      try {
        const outcome = await reconcileIncomingPayment({
          paymentRef: `square:${id}`,
          rail: 'square',
          amount: toMajor(payment.amountMoney.amount),
          paidAt: new Date(payment.createdAt ?? new Date().toISOString()),
          invoiceId: parsed.invoiceId,
          currency: payment.amountMoney.currency ?? 'USD',
        });

        if (outcome.status === 'matched') result.matched++;
        else if (outcome.status === 'queued') result.queued++;
        else result.orphan++;
      } catch (err: any) {
        result.errors++;
        logger.error(`[ReconciliationSweep] failed to reconcile Square payment ${id}:`, err);
        try {
          await recordSquareAnomaly({
            type: 'RECONCILIATION_SWEEP_ERROR',
            externalId: `square:${id}`,
            localEntityId: parsed.invoiceId,
            severity: 'HIGH',
            payload: {
              paymentId: id,
              invoiceId: parsed.invoiceId,
              error: String(err?.message || err).slice(0, 1000),
            },
            metadata: { source: 'reconciliation-sweep' },
          });
        } catch (anomalyErr: any) {
          logger.error(`[ReconciliationSweep] failed to record anomaly for ${id}:`, anomalyErr);
        }
      }
    }

    cursor = pageResponse.response?.cursor;
    if (page >= maxPages) break;
  } while (cursor);

  return result;
}