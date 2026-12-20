import { Prisma } from '@prisma/client';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { trueUpFallbackFees } from './fee-assessment.service';
import { recordSquareAnomaly } from './square-anomaly.service';

/**
 * Merchant fee statement engine.
 *
 * WHY THIS EXISTS
 * ---------------
 * Fees are accrued on each charge (FeeAssessment). A statement is the
 * billable period that turns those accruals into one invoice the merchant pays
 * the platform. The engine is idempotent per (business, period, currency): a
 * re-run returns the same statement instead of double-billing. Line items
 * snapshot the assessment's rate/tier/category/source, and the statement
 * stores the feeRateSource mix, so a schedule change cannot rewrite history.
 *
 * REFUNDS/ADJUSTMENTS
 * -------------------
 * A fallback 3% assessment can be trued up after the real rate is known. The
 * true-up posts a negative adjustment and voids the fallback; both are part of
 * the same immutable ledger, and the statement includes the correction so the
 * total is the real fee, not fallback + real.
 *
 * SETTLEMENT
 * ----------
 * This engine creates the local statement. Issuing/sending the Square invoice
 * is a separate integration; the webhook applies paid/canceled/refunded/updated
 * transitions to an existing statement and raises an anomaly when the Square
 * invoice does not match one.
 */

export interface GenerateStatementArgs {
  businessId: string;
  periodStart: Date | string;
  periodEnd: Date | string;
  currency?: string;
}

export interface StatementResult {
  statement: any;
  created: boolean;
  refreshed: boolean;
  reason?: string;
}

type FeeAssessmentForStatement = Prisma.FeeAssessmentGetPayload<{}>;

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setUTCHours(23, 59, 59, 999);
  return x;
}

function lineKind(row: FeeAssessmentForStatement): string {
  if (row.feeRateSource === 'FALLBACK_3PCT') return 'FALLBACK';
  if (row.feeRateSource === 'TRUE_UP' || row.sourceType === 'adjustment') return 'ADJUSTMENT';
  if (row.status === 'fallback') return 'FALLBACK';
  return 'FEE';
}

async function loadStatementAssessments(args: {
  businessId: string;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
  includeLinkedTo?: string;
  excludeLinkedToOther?: boolean;
}): Promise<FeeAssessmentForStatement[]> {
  const fallbacks = await prisma.feeAssessment.findMany({
    where: {
      businessId: args.businessId,
      currency: args.currency,
      status: 'fallback',
      createdAt: { gte: args.periodStart, lt: args.periodEnd },
    },
    select: { id: true },
  });
  const fallbackIds = fallbacks.map((f) => f.id);

  const adjustments = fallbackIds.length
    ? await prisma.feeAssessment.findMany({
        where: {
          businessId: args.businessId,
          currency: args.currency,
          sourceType: 'adjustment',
          sourceId: { in: fallbackIds },
        },
      })
    : [];

  const regular = await prisma.feeAssessment.findMany({
    where: {
      businessId: args.businessId,
      currency: args.currency,
      status: { notIn: ['voided'] },
      createdAt: { gte: args.periodStart, lt: args.periodEnd },
      ...(args.includeLinkedTo
        ? { OR: [{ statementId: null }, { statementId: args.includeLinkedTo }] }
        : args.excludeLinkedToOther
          ? { statementId: null }
          : {}),
    },
    orderBy: { createdAt: 'asc' },
  });

  const seen = new Set<string>();
  return [...regular, ...adjustments]
    .filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    })
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

function statementFeeRateSource(rows: FeeAssessmentForStatement[]): string {
  if (rows.some((r) => r.feeRateSource === 'FALLBACK_3PCT' || r.feeRateSource === 'TRUE_UP')) return 'MIXED';
  return 'ASSESSED';
}

function lineItemData(row: FeeAssessmentForStatement, statementId: string) {
  const data: Prisma.MerchantFeeLineItemUncheckedCreateInput = {
    statementId,
    feeAssessmentId: row.id,
    kind: lineKind(row),
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    description: `${row.sourceType} ${row.sourceId} (${row.tier ?? 'n/a'} @ ${((row.rateBps ?? 0) / 10_000).toFixed(4)}%)`,
    chargeCents: row.chargeCents,
    feeCents: row.feeCents,
    rateBps: row.rateBps,
    tier: row.tier,
    category: row.category,
    feeRateSource: row.feeRateSource,
    feeRateSnapshot: {
      rateBps: row.rateBps,
      tier: row.tier,
      category: row.category,
      status: row.status,
      feeRateSource: row.feeRateSource,
      breakdown: row.breakdown,
      chargeCents: row.chargeCents,
      feeCents: row.feeCents,
    },
  };
  return data;
}

async function nextStatementNumber(businessId: string, periodStart: Date): Promise<string> {
  const ym = `${periodStart.getUTCFullYear()}${String(periodStart.getUTCMonth() + 1).padStart(2, '0')}`;
  const suffix = businessId.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase();
  const nonce = Date.now().toString(36).toUpperCase().slice(-4);
  return `FEE-${ym}-${suffix}-${nonce}`;
}

export async function generateMerchantFeeStatement(
  args: GenerateStatementArgs,
): Promise<StatementResult> {
  const periodStart = startOfDay(new Date(args.periodStart));
  const periodEnd = endOfDay(new Date(args.periodEnd));
  if (periodEnd <= periodStart) throw new Error('periodEnd must be after periodStart');
  const currency = (args.currency ?? 'USD').toUpperCase();

  // True up any fallback that now has a real assessment before totalling.
  await trueUpFallbackFees(args.businessId);

  const existing = await prisma.merchantFeeStatement.findFirst({
    where: {
      businessId: args.businessId,
      periodStart,
      periodEnd,
      currency,
    },
    include: { lineItems: true },
  });

  if (existing) {
    if (['paid', 'refunded', 'void'].includes(existing.status)) {
      return { statement: existing, created: false, refreshed: false };
    }
    const linked = new Set(existing.lineItems.map((l) => l.feeAssessmentId).filter(Boolean) as string[]);
    const missing = await loadStatementAssessments({
      businessId: args.businessId,
      currency,
      periodStart,
      periodEnd,
      includeLinkedTo: existing.id,
    });
    const toAdd = missing.filter((row) => !linked.has(row.id));
    if (toAdd.length === 0) return { statement: existing, created: false, refreshed: false };

    const totalCents =
      existing.totalCents + toAdd.reduce((sum, row) => sum + row.feeCents, 0);
    const sources = [
      ...existing.lineItems.map((l) => l.feeRateSource),
      ...toAdd.map((r) => r.feeRateSource),
    ];
    const feeRateSource = sources.some((s) => s === 'FALLBACK_3PCT' || s === 'TRUE_UP') ? 'MIXED' : 'ASSESSED';
    const statement = await prisma.merchantFeeStatement.update({
      where: { id: existing.id },
      data: { totalCents, feeRateSource },
      include: { lineItems: true },
    });
    await prisma.merchantFeeLineItem.createMany({
      data: toAdd.map((row) => lineItemData(row, existing.id)),
    });
    await prisma.feeAssessment.updateMany({
      where: { id: { in: toAdd.map((r) => r.id) } },
      data: { statementId: existing.id },
    });
    return { statement, created: false, refreshed: true };
  }

  const rows = await loadStatementAssessments({
    businessId: args.businessId,
    currency,
    periodStart,
    periodEnd,
  });
  if (rows.length === 0) return { statement: null, created: false, refreshed: false, reason: 'no_fees' };

  const totalCents = rows.reduce((sum, row) => sum + row.feeCents, 0);
  const number = await nextStatementNumber(args.businessId, periodStart);

  try {
    const statement = await prisma.merchantFeeStatement.create({
      data: {
        businessId: args.businessId,
        number,
        periodStart,
        periodEnd,
        currency,
        totalCents,
        status: 'draft',
        feeRateSource: statementFeeRateSource(rows),
        metadata: {
          generatedAt: new Date().toISOString(),
          assessmentCount: rows.length,
          fallbackCount: rows.filter((r) => r.feeRateSource === 'FALLBACK_3PCT').length,
          adjustmentCount: rows.filter((r) => r.feeRateSource === 'TRUE_UP' || r.sourceType === 'adjustment').length,
        },
        lineItems: { create: [] },
      },
      include: { lineItems: true },
    });
    await prisma.merchantFeeLineItem.createMany({
      data: rows.map((row) => lineItemData(row, statement.id)),
    });
    // The assessment back-reference is set separately so a statement generated
    // twice cannot leave accruals orphaned.
    await prisma.feeAssessment.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { statementId: statement.id },
    });
    return { statement, created: true, refreshed: false };
  } catch (err: any) {
    if (err?.code === 'P2002') {
      const raced = await prisma.merchantFeeStatement.findFirst({
        where: {
          businessId: args.businessId,
          periodStart,
          periodEnd,
          currency,
        },
        include: { lineItems: true },
      });
      if (raced) return { statement: raced, created: false, refreshed: false };
    }
    throw err;
  }
}

export interface SquareInvoiceLike {
  id: string;
  status?: string | null;
  amount_money?: { amount?: number | string; currency?: string | null } | null;
  amountMoney?: { amount?: number | string; currency?: string | null } | null;
  total_amount?: number | string | null;
  currency?: string | null;
  invoiced_at?: string | null;
  paid_at?: string | null;
  submitted_at?: string | null;
  description?: string | null;
  [key: string]: unknown;
}

export interface ApplySquareInvoiceResult {
  changed: boolean;
  statement: any;
  expectedCents: number | null;
  actualCents: number | null;
  reason?: string;
}

/**
 * Apply a Square fee-invoice event to the local statement. The statement is
 * the source of truth for what was billed; the Square invoice is the money
 * movement. A paid event that does not match the statement total is a
 * reconciliation anomaly, not a silent overwrite.
 */
export async function applySquareInvoiceEvent(args: {
  statementId: string;
  squareInvoice: SquareInvoiceLike;
  event: 'paid' | 'failed' | 'canceled' | 'refunded' | 'updated';
}): Promise<ApplySquareInvoiceResult> {
  const statement = await prisma.merchantFeeStatement.findUnique({
    where: { id: args.statementId },
    include: { lineItems: true },
  });
  if (!statement) return { changed: false, statement: null, expectedCents: null, actualCents: null, reason: 'statement_not_found' };

  const money = args.squareInvoice.amount_money ?? args.squareInvoice.amountMoney ?? null;
  const actualCents =
    money?.amount != null
      ? Math.round(Number(money.amount))
      : args.squareInvoice.total_amount != null
        ? Math.round(Number(args.squareInvoice.total_amount) * 100)
        : null;
  const expectedCents = statement.totalCents;
  const amountMismatch = actualCents != null && actualCents !== expectedCents;
  if (amountMismatch) {
    // A Square payment for the wrong amount must not mark the statement paid.
    // The controller records a high-severity anomaly and acks; the statement
    // stays open for reconciliation/manual review.
    return {
      changed: false,
      statement,
      expectedCents,
      actualCents,
      reason: 'amount_mismatch',
    };
  }

  const status = (args.squareInvoice.status ?? '').toLowerCase();
  let nextStatus = statement.status;
  let paidAt: Date | undefined;
  let voidedAt: Date | undefined;

  if (args.event === 'paid' || status === 'paid' || status === 'completed') {
    nextStatus = 'paid';
    paidAt = new Date();
  } else if (args.event === 'failed' || status === 'unpaid' || status === 'overdue') {
    // A failed payment keeps the fee invoice open. Use overdue only when the
    // due date has actually passed; otherwise the statement stays unpaid.
    const due = args.squareInvoice.due_at ?? args.squareInvoice.dueAt ?? null;
    const pastDue = due != null && new Date(String(due)).getTime() < Date.now();
    nextStatus = pastDue ? 'overdue' : 'unpaid';
  } else if (args.event === 'canceled' || status === 'canceled' || status === 'voided') {
    nextStatus = 'void';
    voidedAt = new Date();
  } else if (args.event === 'refunded' || status === 'refunded') {
    nextStatus = 'refunded';
    paidAt = new Date();
  } else if (args.event === 'updated') {
    // Keep the existing lifecycle; update the mutable billing fields.
  } else {
    // Unknown status: leave the lifecycle alone and let the caller reconcile.
    return {
      changed: false,
      statement,
      expectedCents,
      actualCents,
      reason: `unknown_square_status_${status || 'none'}`,
    };
  }

  if (statement.status === 'paid' && nextStatus === 'void') {
    // A paid statement must not be silently voided by a late canceled event.
    return { changed: false, statement, expectedCents, actualCents, reason: 'paid_statement_cannot_be_voided' };
  }
  if (statement.status === 'refunded' && nextStatus === 'paid') {
    return { changed: false, statement, expectedCents, actualCents, reason: 'refunded_statement_cannot_be_paid' };
  }
  // Redelivered terminal events are no-ops, not conflicts. Square retries
  // after network timeouts; a second paid webhook must not open a settled
  // statement or create a spurious anomaly.
  if (args.event === 'paid' && statement.status === 'paid') {
    return { changed: false, statement, expectedCents, actualCents, reason: 'already_paid' };
  }
  if (args.event === 'refunded' && statement.status === 'refunded') {
    return { changed: false, statement, expectedCents, actualCents, reason: 'already_refunded' };
  }
  if (args.event === 'canceled' && statement.status === 'void') {
    return { changed: false, statement, expectedCents, actualCents, reason: 'already_void' };
  }
  // A paid fee statement can be refunded; that is a legitimate terminal
  // transition, not an attempt to reopen a settled bill. Handle it with a
  // conditional paid->refunded update because the generic update below
  // deliberately excludes terminal rows.
  if (args.event === 'refunded' && statement.status === 'paid') {
    const updated = await prisma.merchantFeeStatement.updateMany({
      where: { id: statement.id, status: 'paid' },
      data: { status: 'refunded' },
    });
    if (updated.count !== 1) {
      return {
        changed: false,
        statement: await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } }),
        expectedCents,
        actualCents,
        reason: 'statement_state_changed',
      };
    }
    logger.info(`[FeeStatement] refunded ${statement.id} (expected ${expectedCents}c, square ${actualCents ?? 'n/a'}c)`);
    return {
      changed: true,
      statement: await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } }),
      expectedCents,
      actualCents,
    };
  }
  if (args.event !== 'paid' && ['paid', 'refunded', 'void'].includes(statement.status)) {
    // A settled statement is immutable. A late failed/updated/canceled event
    // must not reopen it; record a conflict instead and let reconciliation
    // apply an approved adjustment.
    return {
      changed: false,
      statement,
      expectedCents,
      actualCents,
      reason: `terminal_statement_cannot_${args.event}`,
    };
  }

  const data: any = {};
  if (nextStatus !== statement.status) data.status = nextStatus;
  if (paidAt && nextStatus === 'paid') data.paidAt = paidAt;
  if (voidedAt && nextStatus === 'void') data.paidAt = null;
  if (args.squareInvoice.paymentLink) data.paymentLink = args.squareInvoice.paymentLink as any;

  const updated = await prisma.merchantFeeStatement.updateMany({
    where: { id: statement.id, status: { notIn: ['paid', 'refunded', 'void'] } },
    data,
  });

  if (updated.count === 0) {
    return {
      changed: false,
      statement: await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } }),
      expectedCents,
      actualCents,
      reason: 'statement_state_changed',
    };
  }

  logger.info(
    `[FeeStatement] ${args.event} ${statement.id} -> ${nextStatus} ` +
      `(expected ${expectedCents}c, square ${actualCents ?? 'n/a'}c, mismatch=${amountMismatch})`,
  );

  return {
    changed: true,
    statement: await prisma.merchantFeeStatement.findUnique({ where: { id: statement.id } }),
    expectedCents,
    actualCents,
    reason: amountMismatch ? 'amount_mismatch' : undefined,
  };
}

export interface FeeInvoiceEventResult {
  handled: boolean;
  statementId?: string;
  changed: boolean;
  reason?: string;
  anomalyId?: string;
}

/**
 * Apply an invoice.payment_made/failed/updated/canceled event to the local
 * statement. If the Square invoice has no local statement, or the amount/lifecycle
 * conflicts, record a high-severity anomaly and ack: this is a persistent
 * business state, not a transient failure. Square retries only on 5xx, so the
 * controller must return 200 once the anomaly is committed.
 */
export async function handleFeeInvoiceEvent(args: {
  squareInvoice: SquareInvoiceLike;
  event: 'paid' | 'failed' | 'canceled' | 'refunded' | 'updated';
}): Promise<FeeInvoiceEventResult> {
  const squareInvoiceId = args.squareInvoice.id;
  const statement = await prisma.merchantFeeStatement.findFirst({
    where: { squareInvoiceId },
    include: { lineItems: true },
  });
  if (!statement) {
    const anomaly = await recordSquareAnomaly({
      type: 'FEE_INVOICE_NO_STATEMENT',
      externalId: squareInvoiceId,
      localEntityId: squareInvoiceId,
      severity: 'HIGH',
      payload: { squareInvoiceId, event: args.event, amountCents: args.squareInvoice.amount_money?.amount ?? args.squareInvoice.amountMoney?.amount ?? null },
      metadata: { reason: 'no_merchant_fee_statement_for_square_invoice' },
    });
    return { handled: false, changed: false, reason: 'no_statement', anomalyId: anomaly.anomaly.id };
  }

  const result = await applySquareInvoiceEvent({
    statementId: statement.id,
    squareInvoice: args.squareInvoice,
    event: args.event,
  });

  if (
    ['already_paid', 'already_refunded', 'already_void'].includes(result.reason ?? '')
  ) {
    return { handled: true, statementId: statement.id, changed: false, reason: result.reason };
  }
  if (
    result.reason === 'amount_mismatch' ||
    result.reason === 'paid_statement_cannot_be_voided' ||
    result.reason === 'refunded_statement_cannot_be_paid' ||
    result.reason === 'statement_state_changed' ||
    (result.reason?.startsWith('terminal_statement_cannot_') ?? false)
  ) {
    const anomaly = await recordSquareAnomaly({
      type: result.reason === 'amount_mismatch' ? 'FEE_INVOICE_AMOUNT_MISMATCH' : 'FEE_INVOICE_STATE_CONFLICT',
      externalId: squareInvoiceId,
      localEntityId: statement.id,
      severity: 'HIGH',
      payload: {
        squareInvoiceId,
        statementId: statement.id,
        event: args.event,
        expectedCents: result.expectedCents,
        actualCents: result.actualCents,
      },
      metadata: { reason: result.reason },
    });
    return { handled: true, statementId: statement.id, changed: result.changed, reason: result.reason, anomalyId: anomaly.anomaly.id };
  }

  return { handled: true, statementId: statement.id, changed: result.changed, reason: result.reason };
}

export async function getOutstandingFeeCents(
  businessId: string,
  currency = 'USD',
  excludeFeeAssessmentId?: string,
): Promise<number> {
  const agg = await prisma.feeAssessment.aggregate({
    where: {
      businessId,
      currency: currency.toUpperCase(),
      status: { notIn: ['paid', 'waived', 'voided'] },
      ...(excludeFeeAssessmentId ? { id: { not: excludeFeeAssessmentId } } : {}),
    },
    _sum: { feeCents: true },
  });
  return Math.max(0, agg._sum.feeCents ?? 0);
}