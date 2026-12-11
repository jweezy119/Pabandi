import { Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/database';
import { CustomError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth.middleware';
import { logger } from '../utils/logger';
import { UserRole } from '@prisma/client';
import { 
  createUSDCpayment, 
  createBTCPayInvoice, 
  createManualPayment,
  verifyUSDCpayment,
  verifyBTCPayPayment,
  createPayLioPayment,
  verifyPayLioPayment,
} from '../services/payment.service';
import { markInvoicePaid } from '../services/invoice.service';
import { paymentOrchestrator } from '../services/payment-orchestration/orchestrator.service';
import crypto from 'crypto';

interface OwnablePayment {
  payerId?: string | null;
  payeeId?: string | null;
  payer?: { id?: string } | null;
  payee?: { id?: string } | null;
}

/**
 * Payment detail/status/verify routes must never be answerable by ID alone.
 * Both stored CryptoPayment rows and in-memory orchestration intents are checked,
 * because either can be the source of the response.
 */
function canAccessPayment(req: AuthRequest, payment: OwnablePayment | undefined): boolean {
  if (!payment || !req.user) return false;
  if (req.user.role === UserRole.ADMIN) return true;
  const userId = req.user.id;
  return (
    payment.payerId === userId ||
    payment.payeeId === userId ||
    payment.payer?.id === userId ||
    payment.payee?.id === userId
  );
}

// Create a new crypto payment request
export const createPaymentRequest = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { amount, currency = 'USDC', type = 'usdc', memo, reference, businessId, payeeId } = req.body;
    
    if (!amount || amount <= 0) {
      throw new CustomError('Amount must be greater than 0', 400);
    }

    const paymentRef = reference || `pab_${crypto.randomBytes(8).toString('hex')}`;

    let paymentRequest: any;
    
    switch (type) {
      case 'usdc':
      case 'solana': {
        paymentRequest = await createUSDCpayment({ 
          amount: parseFloat(amount), 
          reference: paymentRef, 
          memo 
        });
        break;
      }
      case 'btcpay':
      case 'bitcoin': {
        paymentRequest = await createBTCPayInvoice({ 
          amount: parseFloat(amount), 
          currency: currency || 'USD', 
          reference: paymentRef 
        });
        break;
      }
      case 'manual': {
        paymentRequest = createManualPayment({ 
          amount: parseFloat(amount), 
          reference: paymentRef,
          method: req.body.method 
        });
        break;
      }
      default:
        throw new CustomError(`Unsupported payment type: ${type}`, 400);
    }

    // Create crypto payment record in database
    const payment = await prisma.cryptoPayment.create({
      data: {
        type: paymentRequest.type,
        amount: parseFloat(amount),
        currency,
        status: 'PENDING',
        reference: paymentRef,
        payerId: req.user?.id || null,
        payeeId: payeeId || null,
        metadata: {
          ...paymentRequest,
          ...(memo ? { memo } : {}),
        },
      },
    });

    logger.info(`Crypto payment created: ${payment.id} via ${type}`);

    res.status(201).json({
      success: true,
      message: 'Payment request created',
      data: {
        payment,
        request: paymentRequest,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Get crypto payment by ID
export const getPaymentById = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const payment = await prisma.cryptoPayment.findUnique({
      where: { id },
      include: {
        payer: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
        payee: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!payment) {
      const orchestrated = paymentOrchestrator.getPayment(id);
      if (orchestrated) {
        if (!canAccessPayment(req, orchestrated)) throw new CustomError('Unauthorized', 403);
        return res.json({
          success: true,
          data: orchestrated,
        });
      }
      throw new CustomError('Payment not found', 404);
    }

    if (!canAccessPayment(req, payment)) throw new CustomError('Unauthorized', 403);

    res.json({
      success: true,
      data: { payment },
    });
  } catch (error) {
    next(error);
  }
};

// Verify a crypto payment
export const verifyPayment = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;
    const { txSig, invoiceId } = req.body;

    const payment = await prisma.cryptoPayment.findUnique({
      where: { id },
    });

    if (!payment) {
      const orchestrated = paymentOrchestrator.getPayment(id);
      if (orchestrated) {
        if (!canAccessPayment(req, orchestrated)) throw new CustomError('Unauthorized', 403);
        return res.json({
          success: true,
          data: orchestrated,
        });
      }
      throw new CustomError('Payment not found', 404);
    }

    if (!canAccessPayment(req, payment)) throw new CustomError('Unauthorized', 403);

    let verificationResult: any = { verified: false };

    if (payment.type === 'solana' && txSig) {
      verificationResult = await verifyUSDCpayment({ 
        reference: payment.reference, 
        txSig 
      });
      if (verificationResult.verified && Number(verificationResult.amount ?? 0) < Number(payment.amount)) {
        verificationResult = {
          verified: false,
          error: `Verified on-chain amount (${verificationResult.amount}) is less than required payment amount (${payment.amount})`,
        };
      }
    } else if (payment.type === 'btcpay' && invoiceId) {
      const btcpayResult = await verifyBTCPayPayment(invoiceId);
      verificationResult = { 
        verified: btcpayResult.confirmed, 
        status: btcpayResult.status 
      };
    } else {
      throw new CustomError(
        'Verification requires txSig for USDC or invoiceId for BTCPay',
        400
      );
    }

    if (verificationResult.verified) {
      await prisma.cryptoPayment.update({
        where: { id: payment.id },
        data: { 
          status: 'COMPLETED', 
          txSignature: txSig || invoiceId || null,
        },
      });

      const boundInvoiceId = (payment.metadata as Record<string, any> | null)?.invoiceId;
      if (boundInvoiceId) {
        try {
          const invoice = await prisma.invoice.findFirst({
            where: {
              id: String(boundInvoiceId),
              business: { ownerId: payment.payeeId ?? '__none__' },
            },
            select: { id: true, businessId: true, subtotal: true },
          });
          if (invoice && payment.amount >= Number(invoice.subtotal)) {
            await markInvoicePaid(invoice.businessId, invoice.id, txSig || String(boundInvoiceId));
          } else {
            logger.warn(`[Payment] Bound invoice ${boundInvoiceId} failed payee or amount check`);
          }
        } catch (err: any) {
          logger.error(`[Payment] Failed to mark invoice paid: ${err.message}`);
        }
      }
    }

    res.json({
      success: true,
      data: {
        verified: verificationResult.verified,
        status: verificationResult.verified ? 'COMPLETED' : payment.status,
        details: verificationResult,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Process BTCPay webhook
export const processBTCPayWebhook = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { invoiceId, status, metadata } = req.body;
    
    logger.info(`[BTCPay Webhook] Invoice ${invoiceId} status: ${status}`);

    if (!invoiceId) {
      return res.status(400).json({ success: false, error: 'Missing invoiceId' });
    }

    // Find payment by reference
    const payment = await prisma.cryptoPayment.findFirst({
      where: {
        reference: metadata?.reference || invoiceId,
      },
    });

    if (!payment) {
      logger.warn(`[BTCPay Webhook] No payment found for invoice ${invoiceId}`);
      return res.status(404).json({ success: false, error: 'Payment not found' });
    }

    const newStatus = status === 'Settled' || status === 'Complete' ? 'COMPLETED' : 
                      status === 'Expired' ? 'FAILED' : payment.status;

    await prisma.cryptoPayment.update({
      where: { id: payment.id },
      data: {
        status: newStatus,
        txSignature: invoiceId,
        metadata: {
          ...((payment.metadata as any) || {}),
          btcpayWebhook: req.body,
        },
      },
    });

    res.json({ success: true, status: newStatus });
  } catch (error: any) {
    logger.error(`[BTCPay Webhook] Error: ${error.message}`);
    next(error);
  }
};

// Create escrow for a crypto payment
export const createEscrow = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { paymentId, payerId, payeeId, amount } = req.body;

    if (!paymentId || !payerId || !payeeId || !amount) {
      throw new CustomError('paymentId, payerId, payeeId, and amount are required', 400);
    }

    const payment = await prisma.cryptoPayment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      const orchestrated = paymentOrchestrator.getPayment(paymentId);
      if (orchestrated) {
        return res.json({
          success: true,
          data: orchestrated,
        });
      }
      throw new CustomError('Payment not found', 404);
    }

    // Only payer or admin can create escrow
    if (payerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      throw new CustomError('Only payer can create escrow', 403);
    }

    const escrow = await prisma.escrow.create({
      data: {
        paymentId,
        amount: parseFloat(amount),
        status: 'PENDING',
        payerId,
        payeeId,
      },
    });

    logger.info(`Escrow created: ${escrow.id} for payment ${paymentId}`);

    res.status(201).json({
      success: true,
      data: escrow,
    });
  } catch (error) {
    next(error);
  }
};

// Release escrow
export const releaseEscrow = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const escrow = await prisma.escrow.findUnique({ where: { id } });
    if (!escrow) {
      throw new CustomError('Escrow not found', 404);
    }

    // Only payer (or admin) can release escrow
    if (escrow.payerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      throw new CustomError('Only payer or admin can release escrow', 403);
    }

    if (escrow.status !== 'HELD') {
      throw new CustomError(`Cannot release from status ${escrow.status}`, 400);
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.escrow.updateMany({
        where: { id, status: 'HELD' },
        data: {
          status: 'RELEASED',
          releasedAt: new Date(),
          releasedBy: req.user!.id,
        },
      });
      if (updated.count === 0) {
        throw new CustomError('Escrow state changed concurrently or is not HELD', 409);
      }
      if (escrow.paymentId) {
        await tx.cryptoPayment.update({
          where: { id: escrow.paymentId },
          data: { status: 'COMPLETED' },
        });
      }
    });

    logger.info(`Escrow released: ${id} by ${req.user!.id}`);

    res.json({ success: true, data: { status: 'RELEASED' } });
  } catch (error) {
    next(error);
  }
};

// Refund escrow
export const refundEscrow = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const escrow = await prisma.escrow.findUnique({ where: { id } });
    if (!escrow) {
      throw new CustomError('Escrow not found', 404);
    }

    // Only payer can request refund (or admin)
    if (escrow.payerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      throw new CustomError('Only payer can request refund', 403);
    }

    if (escrow.status === 'RELEASED' || escrow.status === 'REFUNDED') {
      throw new CustomError(`Cannot refund an escrow in status ${escrow.status}`, 400);
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.escrow.updateMany({
        where: { id, status: { in: ['PENDING', 'HELD', 'DISPUTED'] } },
        data: {
          status: 'REFUNDED',
          refundReason: reason,
          releasedAt: new Date(),
        },
      });
      if (updated.count === 0) {
        throw new CustomError('Escrow cannot be refunded from its current state', 409);
      }
      if (escrow.paymentId) {
        await tx.cryptoPayment.update({
          where: { id: escrow.paymentId },
          data: { status: 'REFUNDED' },
        });
      }
    });

    logger.info(`Escrow refunded: ${id} (reason: ${reason})`);

    res.json({ success: true, data: { status: 'REFUNDED' } });
  } catch (error) {
    next(error);
  }
};

// Get escrow details
export const getEscrowById = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const escrow = await prisma.escrow.findUnique({
      where: { id },
      include: {
        payer: { select: { id: true, email: true, firstName: true, lastName: true } },
        payee: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });

    if (!escrow) {
      throw new CustomError('Escrow not found', 404);
    }

    // Only involved parties or admin can view
    if (
      escrow.payerId !== req.user!.id &&
      escrow.payeeId !== req.user!.id &&
      req.user!.role !== UserRole.ADMIN
    ) {
      throw new CustomError('Unauthorized', 403);
    }

    res.json({ success: true, data: escrow });
  } catch (error) {
    next(error);
  }
};

// Get crypto payment status
export const getPaymentStatus = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    const payment = await prisma.cryptoPayment.findUnique({
      where: { id },
    });

    if (!payment) {
      const orchestrated = paymentOrchestrator.getPayment(id);
      if (orchestrated) {
        if (!canAccessPayment(req, orchestrated)) throw new CustomError('Unauthorized', 403);
        return res.json({
          success: true,
          data: orchestrated,
        });
      }
      throw new CustomError('Payment not found', 404);
    }

    if (!canAccessPayment(req, payment)) throw new CustomError('Unauthorized', 403);

    res.json({
      success: true,
      data: {
        id: payment.id,
        status: payment.status,
        type: payment.type,
        amount: payment.amount,
        currency: payment.currency,
        reference: payment.reference,
        txSignature: payment.txSignature,
        createdAt: payment.createdAt,
        updatedAt: payment.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

// ── PayLio Controllers ──────────────────────────────────────────────────────

export const createPayLio = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { amount, reference, customerEmail } = req.body;
    if (!amount || !reference) {
      return res.status(400).json({ success: false, error: 'amount and reference are required' });
    }
    const result = await createPayLioPayment({
      amount: parseFloat(amount),
      reference,
      customerEmail,
    });
    if (result.error) {
      return res.status(400).json({ success: false, error: result.error });
    }
    res.json({
      success: true,
      data: { id: result.id, url: result.url, type: 'paylio' },
    });
  } catch (error) {
    next(error);
  }
};

export const getPayLioPaymentStatus = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    // A provider payment id on its own is not authorization. Resolve it to a
    // local payment/orchestration record and check ownership before querying
    // the provider (which also avoids using our API key as a free status oracle).
    const local = await prisma.cryptoPayment.findFirst({
      where: { OR: [{ id }, { reference: id }] },
    });
    const orchestrated = paymentOrchestrator.getPayment(id);
    if (!local && !orchestrated) throw new CustomError('Payment not found', 404);
    if (!canAccessPayment(req, local ?? orchestrated)) throw new CustomError('Unauthorized', 403);

    const status = await verifyPayLioPayment(id);
    res.json({ success: true, data: status });
  } catch (error) {
    next(error);
  }
};

export const processPayLioWebhook = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    // Signature verification is enforced by webhookVerifierMiddleware('paylio')
    // on the route: it fails closed, verifies the raw body bytes, and avoids the
    // timingSafeEqual length crash of the old inline check.
    const { event, data } = req.body;
    logger.info(`[PayLio Webhook] Event: ${event}`, data);
    
    if (event === 'payment.completed' || event === 'payment.success') {
      const reference = data?.reference || data?.payment_id || data?.id;
      const paylioId = data?.id || data?.payment_id;
      logger.info(`[PayLio] Payment completed: reference=${reference}, id=${paylioId}`);
      
      if (reference) {
        try {
          const { confirmPaymentAndCreateEscrow } = await import('../services/booking.service');
          const result = await confirmPaymentAndCreateEscrow(reference);
          if (result.success) {
            logger.info(`[PayLio] Escrow created for ${reference}: ${result.escrowId}`);
          } else {
            logger.warn(`[PayLio] Escrow creation failed for ${reference}: ${result.message}`);
          }
        } catch (escrowErr: any) {
          logger.error(`[PayLio] Error creating escrow for ${reference}: ${escrowErr.message}`);
        }
      }
    }
    res.json({ received: true });
  } catch (error) {
    next(error);
  }
};

/**
 * Section 3: Manual Review Approval Queue
 * POST /api/v1/payments/manual-approve
 * Protected by Coordinator/Admin role.
 * Allows a human to review the uploaded receipt and approve it,
 * triggering the on-chain / ledger release.
 */
export const manualApprovePayment = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const { receiptId, intentId, paymentId, notes } = req.body;

    if (!receiptId && !intentId && !paymentId) {
      throw new CustomError('At least one of receiptId, intentId, or paymentId is required', 400);
    }

    let receipt: any = null;
    if (receiptId) {
      receipt = await prisma.paymentReceipt.findUnique({ where: { id: receiptId } });
    } else if (intentId) {
      receipt = await prisma.paymentReceipt.findFirst({ where: { intentId }, orderBy: { createdAt: 'desc' } });
    } else if (paymentId) {
      receipt = await prisma.paymentReceipt.findFirst({ where: { paymentId }, orderBy: { createdAt: 'desc' } });
    }

    const reviewerTag = req.user?.email || req.user?.id || 'COORDINATOR_ADMIN';

    // 1. Update PaymentReceipt record if found
    if (receipt) {
      receipt = await prisma.paymentReceipt.update({
        where: { id: receipt.id },
        data: {
          status: 'VERIFIED',
          verifiedBy: reviewerTag,
          reviewNotes: notes || `Manually approved by ${req.user?.role || 'COORDINATOR'}`,
        },
      });
      logger.info(`[ManualReview] PaymentReceipt ${receipt.id} approved by ${reviewerTag}`);
    }

    // 2. If associated with an OfframpIntent, trigger ledger release & smart contract settlement
    const targetIntentId = intentId || receipt?.intentId;
    let updatedIntent: any = null;
    if (targetIntentId) {
      const { offrampService } = await import('../services/offramp.service');
      updatedIntent = await offrampService.acceptProof(targetIntentId, 'MANUAL_ADMIN');
      logger.info(`[ManualReview] Offramp intent ${targetIntentId} settled via manual approval`);
    }

    // 3. If associated with a standard Payment, mark as completed
    const targetPaymentId = paymentId || receipt?.paymentId;
    let updatedPayment: any = null;
    if (targetPaymentId) {
      updatedPayment = await prisma.payment.update({
        where: { id: targetPaymentId },
        data: { status: 'COMPLETED' },
      }).catch(() => null);
    }

    return res.status(200).json({
      success: true,
      message: 'Payment manually approved and ledger release executed successfully.',
      data: {
        receipt,
        intent: updatedIntent,
        payment: updatedPayment,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/payments/manual-review-queue
 * Fetches receipts waiting for coordinator/admin human review.
 */
export const getManualReviewQueue = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const queue = await prisma.paymentReceipt.findMany({
      where: { status: 'PENDING_MANUAL_REVIEW' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return res.status(200).json({
      success: true,
      data: {
        queue,
        count: queue.length,
      },
    });
  } catch (error) {
    next(error);
  }
};
