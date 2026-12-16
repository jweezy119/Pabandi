import { Router, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { resolveCrmBusiness } from '../middleware/crmContext.middleware';

const router = Router();

const RAIL_LABELS: Record<string, { label: string; feeBps: number; feeNote: string }> = {
  solana: { label: 'Solana USDC', feeBps: 50, feeNote: '0.50% settlement fee' },
  square: { label: 'Square Card', feeBps: 290, feeNote: '2.90% + $0.30 card fee' },
  safepay: { label: 'Safepay / Raast', feeBps: 150, feeNote: '1.50% local rail fee' },
  stripe: { label: 'Stripe', feeBps: 290, feeNote: '2.90% + $0.30 card fee' },
  manual: { label: 'Manual / Bank Transfer', feeBps: 0, feeNote: '0% platform fee' },
};

router.get('/money-flow', authenticate, resolveCrmBusiness, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const businessId = req.crm!.businessId!;
    const invoices = await prisma.invoice.findMany({
      where: { businessId },
      select: {
        id: true,
        status: true,
        subtotal: true,
        currency: true,
        dateDue: true,
        paidAt: true,
        paymentLink: true,
        notes: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const weekAhead = now + 7 * 24 * 60 * 60 * 1000;

    let overdue = 0;
    let dueThisWeek = 0;
    let dueLater = 0;
    let receivedThisWeekTotal = 0;
    let receivedThisWeekCount = 0;
    let outstandingTotal = 0;
    let outstandingCount = 0;
    let oldestPastDueMs: number | null = null;

    const railMap = new Map<string, { amount: number; count: number }>();
    const currencyMap = new Map<string, { receivable: number; received: number; count: number }>();
    let unattributedAmount = 0;
    let unattributedCount = 0;

    for (const inv of invoices) {
      const amount = Number(inv.subtotal || 0);
      const status = String(inv.status || '').toLowerCase();
      const currency = (inv.currency || 'USD').toUpperCase();

      const cur = currencyMap.get(currency) ?? { receivable: 0, received: 0, count: 0 };
      cur.count += 1;

      if (status === 'paid') {
        cur.received += amount;
        const paidTs = inv.paidAt ? new Date(inv.paidAt).getTime() : new Date(inv.createdAt).getTime();
        if (paidTs >= weekAgo) {
          receivedThisWeekTotal += amount;
          receivedThisWeekCount += 1;
        }
        const rawRail = `${inv.paymentLink || ''} ${inv.notes || ''}`.toLowerCase();
        const railKey = Object.keys(RAIL_LABELS).find((k) => rawRail.includes(k));
        if (railKey) {
          const entry = railMap.get(railKey) ?? { amount: 0, count: 0 };
          entry.amount += amount;
          entry.count += 1;
          railMap.set(railKey, entry);
        } else {
          unattributedAmount += amount;
          unattributedCount += 1;
        }
      } else if (status !== 'void' && status !== 'cancelled') {
        cur.receivable += amount;
        outstandingTotal += amount;
        outstandingCount += 1;
        const dueTs = inv.dateDue ? new Date(inv.dateDue).getTime() : null;
        if (dueTs && dueTs < now) {
          overdue += amount;
          const pastDue = now - dueTs;
          if (oldestPastDueMs === null || pastDue > oldestPastDueMs) {
            oldestPastDueMs = pastDue;
          }
        } else if (dueTs && dueTs <= weekAhead) {
          dueThisWeek += amount;
        } else {
          dueLater += amount;
        }
      }

      currencyMap.set(currency, cur);
    }

    const byRail = Array.from(railMap.entries()).map(([railId, stats]) => {
      const meta = RAIL_LABELS[railId] ?? { label: railId, feeBps: 0, feeNote: '' };
      return {
        railId,
        label: meta.label,
        amount: +stats.amount.toFixed(2),
        invoiceCount: stats.count,
        feeBps: meta.feeBps,
        feeNote: meta.feeNote,
        projectedFees: +((stats.amount * meta.feeBps) / 10_000).toFixed(2),
        measured: true,
      };
    });

    const totalProjectedFees = +byRail.reduce((s, r) => s + r.projectedFees, 0).toFixed(2);
    const primaryCurrency = currencyMap.size > 0 ? Array.from(currencyMap.keys())[0] : 'USD';

    return res.json({
      success: true,
      data: {
        businessId,
        currency: primaryCurrency,
        expectedIncoming: {
          total: +(overdue + dueThisWeek + dueLater).toFixed(2),
          overdue: +overdue.toFixed(2),
          dueThisWeek: +dueThisWeek.toFixed(2),
          dueLater: +dueLater.toFixed(2),
        },
        receivedThisWeek: {
          total: +receivedThisWeekTotal.toFixed(2),
          count: receivedThisWeekCount,
        },
        outstanding: {
          total: +outstandingTotal.toFixed(2),
          count: outstandingCount,
          oldestDaysPastDue: oldestPastDueMs !== null ? Math.floor(oldestPastDueMs / (24 * 60 * 60 * 1000)) : null,
        },
        byRail,
        unattributed: {
          amount: +unattributedAmount.toFixed(2),
          invoiceCount: unattributedCount,
        },
        currencyExposure: Array.from(currencyMap.entries()).map(([currency, v]) => ({
          currency,
          receivable: +v.receivable.toFixed(2),
          received: +v.received.toFixed(2),
          net: +(v.received + v.receivable).toFixed(2),
          invoiceCount: v.count,
        })),
        totalProjectedFees,
        links: {
          overdue: '/contact/invoices?status=overdue',
          outstanding: '/contact/invoices?status=sent',
          paid: '/contact/invoices?status=paid',
        },
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
