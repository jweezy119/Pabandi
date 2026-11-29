import { Router } from 'express';
import { prisma } from '../utils/database';
import { CustomError } from '../middleware/errorHandler';

const router = Router();

/** Public read-only estimate view, keyed by the unguessable quote reference. */
router.get('/:quoteRef', async (req, res, next) => {
  try {
    const quote = await prisma.crmQuote.findUnique({ where: { quoteRef: req.params.quoteRef } });
    if (!quote) throw new CustomError('Quote not found', 404);
    res.json({
      success: true,
      data: {
        quoteRef: quote.quoteRef,
        title: quote.title,
        description: quote.description,
        totalAmount: quote.totalAmount,
        currency: quote.currency,
        depositPercentage: quote.depositPercentage,
        milestones: quote.milestones,
        status: quote.status,
        createdAt: quote.createdAt,
      },
    });
  } catch (e) {
    next(e);
  }
});

/** Public acceptance: records intent only, never moves money. */
router.post('/:quoteRef/accept', async (req, res, next) => {
  try {
    const quote = await prisma.crmQuote.findUnique({ where: { quoteRef: req.params.quoteRef } });
    if (!quote) throw new CustomError('Quote not found', 404);
    if (!['DRAFT', 'SENT'].includes(quote.status)) throw new CustomError('This quote is no longer open for acceptance', 409);
    const updated = await prisma.crmQuote.update({
      where: { id: quote.id },
      data: { status: 'ACCEPTED', acceptedAt: new Date() },
    });
    res.json({ success: true, data: { status: updated.status, acceptedAt: updated.acceptedAt } });
  } catch (e) {
    next(e);
  }
});

export default router;
