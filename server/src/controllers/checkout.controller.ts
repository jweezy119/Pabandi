import { Request, Response } from 'express';
import { prisma } from '../utils/database';
import { logger } from '../utils/logger';
import { stripeService } from '../services/stripe.service';
import { safepayService } from '../services/safepay.service';
import { escrowService } from '../services/escrow.service';
import { fail, ok } from '../utils/apiResponse';
import { cashAppService } from '../services/cashapp.service';
import { onrampService } from '../services/onramp.service';
import { paylioService } from '../services/paylio.service';

export const createCheckoutSession = async (req: Request, res: Response) => {
  try {
    const { businessId, amount, currency, escrowTerms, successUrl, cancelUrl, metadata } = req.body;

    if (!businessId || !amount || !successUrl || !cancelUrl) {
      return fail(res, 'Missing required fields for checkout session', 400);
    }

    const business = await prisma.business.findUnique({
      where: { id: businessId }
    });

    if (!business) {
      return fail(res, 'Business not found', 404);
    }

    const authUser = (req as any).user;
    if (!authUser?.id || (business.ownerId !== authUser.id && authUser.role !== 'ADMIN')) {
      return fail(res, 'Not authorized to create checkout sessions for this business', 403);
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    const session = await prisma.checkoutSession.create({
      data: {
        businessId,
        amount: parseFloat(amount),
        currency: currency || 'USD',
        escrowTerms: escrowTerms || {},
        successUrl,
        cancelUrl,
        metadata: metadata || {},
        expiresAt,
        status: 'PENDING'
      }
    });

    const host = process.env.FRONTEND_URL || 'http://localhost:3000';
    const checkoutUrl = `${host}/checkout/${session.id}`;

    let gateway = 'UNIVERSAL';
    let providerUrl: string | undefined;
    if (business.currency === 'PKR') {
      try {
        const checkoutReference = `cs_${session.id}`;
        providerUrl = await safepayService.createCheckoutUrl(amount, checkoutReference);
        gateway = 'safepay';
        await prisma.checkoutSession.update({
          where: { id: session.id },
          data: { metadata: { ...(metadata || {}), gateway, providerUrl, safepayReference: checkoutReference } },
        });
      } catch {
        providerUrl = checkoutUrl;
      }
    }

    if (providerUrl && providerUrl !== checkoutUrl) {
      await prisma.checkoutSession.update({
        where: { id: session.id },
        data: { metadata: { ...(metadata || {}), gateway, providerUrl } },
      });
    }

    return ok(res, { sessionId: session.id, checkoutUrl: providerUrl || checkoutUrl, gateway }, 201);
  } catch (error) {
    logger.error('Error creating checkout session:', error);
    return fail(res, 'Failed to create checkout session', 500);
  }
};

export const getCheckoutSession = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: {
        business: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            trustScore: true,
            isVerified: true
          }
        }
      }
    });

    if (!session) {
      return fail(res, 'Checkout session not found', 404);
    }

    if (new Date() > new Date(session.expiresAt) && session.status === 'PENDING') {
      await prisma.checkoutSession.update({
        where: { id },
        data: { status: 'EXPIRED' }
      });
      session.status = 'EXPIRED';
    }

    const metadata = (session.metadata as any) || {};
    const responsePayload: any = session;
    if (metadata.gateway) responsePayload.gateway = metadata.gateway;
    if (metadata.providerUrl) responsePayload.providerUrl = metadata.providerUrl;

    return ok(res, responsePayload);
  } catch (error) {
    logger.error('Error fetching checkout session:', error);
    return fail(res, 'Failed to fetch checkout session', 500);
  }
};

export const completeCheckoutSession = async (req: Request, res: Response) => {
  // Security: Checkout sessions MUST NOT be marked PAID by unauthenticated client calls.
  // Settlement occurs exclusively via verified payment webhooks (Stripe, Square, Safepay, PayLio, or on-chain verification).
  return fail(
    res,
    'Direct client checkout completion is disabled. Payment must settle via verified webhook or on-chain confirmation.',
    403
  );
};

export const createEmbedCheckoutSession = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) {
      return fail(res, 'Authentication required', 401);
    }

    const { businessId, amount, currency, successUrl, cancelUrl, escrowTerms, metadata, source } = req.body;

    if (!businessId || !amount || !successUrl || !cancelUrl) {
      return fail(res, 'Missing required fields for embed checkout session', 400);
    }

    const business = await prisma.business.findUnique({ where: { id: businessId } });
    if (!business) {
      return fail(res, 'Business not found', 404);
    }

    if (business.ownerId !== authUser.id && authUser.role !== 'ADMIN') {
      return fail(res, 'Not authorized to create checkout sessions for this business', 403);
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    const session = await prisma.checkoutSession.create({
      data: {
        businessId,
        amount: parseFloat(amount),
        currency: currency || business.currency || 'USD',
        source: source || 'UNIVERSAL',
        escrowTerms: escrowTerms || null,
        metadata: metadata || null,
        successUrl,
        cancelUrl,
        expiresAt,
        status: 'PENDING',
      },
    });

    const host = process.env.FRONTEND_URL || 'http://localhost:3000';
    const checkoutUrl = `${host}/checkout/${session.id}`;

    let gateway = 'UNIVERSAL';
    let providerUrl: string | undefined;
    if (business.currency === 'PKR') {
      try {
        const checkoutReference = `cs_${session.id}`;
        providerUrl = await safepayService.createCheckoutUrl(amount, checkoutReference);
        gateway = 'safepay';
        await prisma.checkoutSession.update({
          where: { id: session.id },
          data: { metadata: { ...(metadata || {}), gateway, providerUrl, safepayReference: checkoutReference } },
        });
      } catch {
        providerUrl = checkoutUrl;
      }
    }

    if (providerUrl && providerUrl !== checkoutUrl) {
      await prisma.checkoutSession.update({
        where: { id: session.id },
        data: {
          metadata: { ...(metadata || {}), gateway, providerUrl },
        },
      });
    }

    return ok(res, { sessionId: session.id, checkoutUrl: providerUrl || checkoutUrl, gateway }, 201);
  } catch (error) {
    logger.error('Error creating embed checkout session:', error);
    return fail(res, 'Failed to create embed checkout session', 500);
  }
};

export const createPartnerEmbedCheckoutSession = async (req: any, res: Response) => {
  try {
    const apiClient = req.apiClient;
    const partnerBusinessId = apiClient?.businessId;

    const { businessId, amount, currency, successUrl, cancelUrl, escrowTerms, metadata, source } = req.body;

    if (!partnerBusinessId || !businessId) {
      return fail(res, 'Missing businessId or partner API key business context', 400);
    }
    if (businessId !== partnerBusinessId && !apiClient?.scopes?.includes('*')) {
      return fail(res, 'API key is not authorized to create checkout sessions for another business', 403);
    }
    if (!amount || !successUrl || !cancelUrl) {
      return fail(res, 'Missing required fields for embed checkout session', 400);
    }

    const targetBusinessId = partnerBusinessId as string;
    const business = await prisma.business.findUnique({ where: { id: targetBusinessId } });
    if (!business) {
      return fail(res, 'Business not found', 404);
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    const session = await prisma.checkoutSession.create({
      data: {
        businessId: targetBusinessId,
        amount: parseFloat(amount),
        currency: currency || business.currency || 'USD',
        source: source || 'UNIVERSAL',
        escrowTerms: escrowTerms || null,
        metadata: metadata || null,
        successUrl,
        cancelUrl,
        expiresAt,
        status: 'PENDING',
      },
    });

    const host = process.env.FRONTEND_URL || 'http://localhost:3000';
    const checkoutUrl = `${host}/checkout/${session.id}`;

    let gateway = 'UNIVERSAL';
    let providerUrl: string | undefined;
    if (business.currency === 'PKR') {
      try {
        const checkoutReference = `cs_${session.id}`;
        providerUrl = await safepayService.createCheckoutUrl(amount, checkoutReference);
        gateway = 'safepay';
        await prisma.checkoutSession.update({
          where: { id: session.id },
          data: { metadata: { ...(metadata || {}), gateway, providerUrl, safepayReference: checkoutReference } },
        });
      } catch {
        providerUrl = checkoutUrl;
      }
    }

    if (providerUrl && providerUrl !== checkoutUrl) {
      await prisma.checkoutSession.update({
        where: { id: session.id },
        data: {
          metadata: { ...(metadata || {}), gateway, providerUrl },
        },
      });
    }

    return ok(res, { sessionId: session.id, checkoutUrl: providerUrl || checkoutUrl, gateway }, 201);
  } catch (error) {
    logger.error('Error creating partner embed checkout session:', error);
    return fail(res, 'Failed to create partner embed checkout session', 500);
  }
};

export const initiateStripeCheckout = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: { business: true }
    });

    if (!session || session.status !== 'PENDING') {
      return fail(res, 'Valid checkout session not found', 404);
    }

    const amountCents = Math.round(session.amount * 100);

    const stripeUrl = await stripeService.createCheckoutUrl(
      amountCents,
      session.currency,
      session.id,
      session.successUrl,
      session.cancelUrl,
      session.business.stripeAccountId || undefined
    );

    return ok(res, { url: stripeUrl });
  } catch (error: any) {
    logger.error('Error initiating Stripe checkout', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const initiateCryptoCheckout = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!session || session.status !== 'PENDING') {
      return fail(res, 'Valid checkout session not found', 404);
    }

    const mint = process.env.USDC_MINT_DEVNET || 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtCJr';
    const treasury =
      process.env.TAP_TREASURY ||
      process.env.NEXT_PUBLIC_PLATFORM_WALLET ||
      process.env.PLATFORM_WALLET_ADDRESS ||
      '';

    // persist crypto gateway so frontend shows the USDC button
    await prisma.checkoutSession.update({
      where: { id: session.id },
      data: { metadata: { ...(session.metadata as any || {}), gateway: 'crypto' } },
    });

    return ok(res, {
      url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout/${session.id}`,
      gateway: 'crypto',
      currency: session.currency || 'USD',
      amount: session.amount,
      mint,
      treasury,
      reservationId: session.id,
      businessId: session.businessId,
    }, 201);
  } catch (error: any) {
    logger.error('Error initiating crypto checkout', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const initiateCashAppCheckout = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!session || session.status !== 'PENDING') {
      return fail(res, 'Valid checkout session not found', 404);
    }

    const link = await cashAppService.createPaymentLink({
      amount: session.amount,
      currency: session.currency || 'USD',
      reference: session.id,
      note: `Pabandi checkout ${session.id}`,
    });

    await prisma.checkoutSession.update({
      where: { id: session.id },
      data: {
        metadata: {
          ...(session.metadata as any || {}),
          gateway: 'cashapp',
          providerUrl: link.url,
          cashAppPaymentId: link.id,
        },
      },
    });

    return ok(res, { url: link.url, gateway: 'cashapp', status: link.status }, 201);
  } catch (error: any) {
    logger.error('Error initiating Cash App checkout', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const getOnrampQuotes = async (req: Request, res: Response) => {
  try {
    const { fiatAmount, fiatCurrency = 'USD', cryptoCurrency = 'USDC' } = req.query as Record<string, string>;

    if (!fiatAmount || isNaN(Number(fiatAmount))) {
      return fail(res, 'fiatAmount is required', 400);
    }

    const quotes = await onrampService.getQuotes({
      fiatAmount: Number(fiatAmount),
      fiatCurrency: fiatCurrency,
      cryptoCurrency,
    });

    return ok(res, { quotes });
  } catch (error: any) {
    logger.error('Error fetching on-ramp quotes', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const createOnrampSession = async (req: Request, res: Response) => {
  try {
    const { provider, fiatAmount, fiatCurrency = 'USD', cryptoCurrency = 'USDC', walletAddress } = req.body;

    if (!provider || !fiatAmount || !walletAddress) {
      return fail(res, 'provider, fiatAmount, and walletAddress are required', 400);
    }

    const reference = `onramp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const session = await onrampService.createSession({
      provider: provider as any,
      fiatAmount: Number(fiatAmount),
      fiatCurrency,
      cryptoCurrency,
      walletAddress,
      reference,
    });

    return ok(res, session, 201);
  } catch (error: any) {
    logger.error('Error creating on-ramp session', error);
    return fail(res, error?.message || 'Internal server error', 500);
  }
};

export const initiateEscrowCheckout = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { buyerEmail, sellerEmail } = req.body;

    if (!process.env.ESCROW_API_EMAIL || !process.env.ESCROW_API_KEY) {
      return fail(res, 'Escrow.com checkout is unavailable right now.', 503);
    }

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!session || session.status !== 'PENDING') {
      return fail(res, 'Valid checkout session not found', 404);
    }

    const description = session.escrowTerms
      ? `Escrow session ${id}`
      : `Pabandi escrow session ${id}`;
    const title = `Reservation ${id}`;

    const result = await escrowService.createTransaction({
      amount: session.amount,
      currency: session.currency,
      buyerEmail: buyerEmail || session.successUrl.replace(/.*\/\//, '').split('/')[0] || 'buyer@pabandi.com',
      sellerEmail: sellerEmail || 'seller@pabandi.com',
      description,
      itemTitle: title,
      reference: id,
    });

    await prisma.checkoutSession.update({
      where: { id: session.id },
      data: {
        metadata: {
          ...(session.metadata as any || {}),
          gateway: 'escrow',
          escrowTransactionId: result.id,
          providerUrl: result.url,
        },
      },
    });

    return ok(res, {
      url: result.url || `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout/${id}`,
      gateway: 'escrow',
      currency: session.currency || 'USD',
      amount: session.amount,
      reservationId: id,
      businessId: session.businessId,
      transactionId: result.id,
    }, 201);
  } catch (error: any) {
    logger.error('Error initiating escrow checkout', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const getCheckoutReceipt = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!session) {
      return fail(res, 'Checkout session not found', 404);
    }

    const events: any[] = [];

    const latestEvent = events[events.length - 1] || null;
    const metadata = (session.metadata as any) || {};
    const transactionId = metadata.escrowTransactionId || metadata.transactionId || null;

    const statusLabel =
      session.status === 'PAID'
        ? 'Payment confirmed'
        : session.status === 'FUNDED'
          ? 'Funds secured in escrow'
          : session.status === 'RELEASED'
            ? 'Funds released to seller'
            : session.status === 'CANCELLED'
              ? 'Transaction cancelled'
              : session.status === 'DISPUTED'
                ? 'Dispute opened'
                : session.status === 'EXPIRED'
                  ? 'Session expired'
                  : 'Awaiting payment';

    const receipt = {
      sessionId: session.id,
      businessName: session.business?.name || 'Pabandi',
      amount: session.amount,
      currency: session.currency,
      status: session.status,
      statusLabel,
      gateway: metadata.gateway || 'UNIVERSAL',
      providerUrl: metadata.providerUrl || null,
      transactionId,
      webhookUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout/${id}`,
      eventCount: events.length,
      lastEvent: latestEvent,
      events,
      updatedAt: session.updatedAt,
    };

    return ok(res, { receipt });
  } catch (error: any) {
    logger.error('Error fetching checkout receipt', error);
    return fail(res, 'Failed to fetch receipt', 500);
  }
};

export const createDemoCheckoutSession = async (_req: Request, res: Response) => {
  try {
    const demoBusinessId = 'cms28eons000k2358v5n5y9o9';
    const amount = 5000;
    const currency = 'USD';
    const escrowConfigured = Boolean(process.env.ESCROW_API_EMAIL && process.env.ESCROW_API_KEY);
    const gateway = escrowConfigured ? 'escrow' : 'stripe';

    const session = await prisma.checkoutSession.create({
      data: {
        businessId: demoBusinessId,
        amount,
        currency,
        source: 'UNIVERSAL',
        successUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout/demo`,
        cancelUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout/demo`,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        metadata: {
          source: 'demo',
          gateway,
          ...(gateway === 'escrow' ? { rails: ['escrow'] } : {}),
        },
      },
    });

    return ok(res, {
      sessionId: session.id,
      checkoutUrl: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout/${session.id}`,
      gateway,
      currency,
      amount,
    }, 201);
  } catch (error: any) {
    logger.error('Error creating demo checkout session', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const initiatePayLioCheckout = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { walletAddress, email, note } = req.body as {
      walletAddress?: string;
      email?: string;
      note?: string;
    };

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
      include: { business: true },
    });

    if (!session || session.status !== 'PENDING') {
      return fail(res, 'Valid checkout session not found', 404);
    }

    const API_BASE = (process.env.API_URL || process.env.FRONTEND_URL || 'http://localhost:5000/api/v1').replace(/\/$/, '');
    const callback = `${API_BASE}/checkout/${session.id}/paylio/callback`;
    const amount = Number(session.amount);
    const currency = session.currency || 'USD';

    if (!walletAddress) {
      return fail(res, 'walletAddress is required', 400);
    }

    const checkout = await paylioService.createCheckout({
      address: walletAddress,
      amount,
      currency,
      callback,
      email,
      note: note || `Pabandi checkout ${session.id}`,
    });

    await prisma.checkoutSession.update({
      where: { id: session.id },
      data: {
        metadata: {
          ...(session.metadata as any || {}),
          gateway: 'paylio',
          providerUrl: checkout.url,
          paylioId: checkout.id,
          ipnToken: checkout.ipnToken,
          walletAddress,
        },
      },
    });

    return ok(res, { url: checkout.url, gateway: 'paylio', status: checkout.status, ipnToken: checkout.ipnToken }, 201);
  } catch (error: any) {
    logger.error('Error initiating PayLio checkout', error);
    return fail(res, 'Internal server error', 500);
  }
};

export const paylioCallback = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const status = String(req.query.status || '').toLowerCase();

    const session = await prisma.checkoutSession.findUnique({
      where: { id },
    });

    if (!session) {
      return res.status(404).send('Session not found');
    }

    const metadata = (session.metadata as any) || {};
    if (metadata.gateway !== 'paylio' || !metadata.ipnToken) {
      return res.status(400).send('Invalid PayLio session');
    }

    // Security: NEVER trust unauthenticated query params (?status=paid) to mark a session PAID.
    // Only redirect based on the server-verified session.status (updated via signed PayLio IPN/webhook).
    let finalStatus = session.status;
    if (['canceled', 'failed'].includes(status) && session.status === 'PENDING') {
      finalStatus = 'CANCELLED';
      await prisma.checkoutSession.updateMany({
        where: { id: session.id, status: 'PENDING' },
        data: {
          status: 'CANCELLED',
          metadata: {
            ...metadata,
            lastCallbackStatus: status,
            callbackAt: new Date().toISOString(),
          },
        },
      });
      logger.info(`[PayLio] callback for ${id}: ${status} -> CANCELLED`);
    }

    const FRONTEND = process.env.FRONTEND_URL || process.env.CLIENT_URL || 'https://pabandi.com';
    const successUrl = `${FRONTEND}/checkout/${id}?status=${finalStatus.toLowerCase()}`;
    const cancelUrl = `${FRONTEND}/checkout/${id}?status=cancelled`;

    if (finalStatus === 'PAID') {
      return res.redirect(successUrl);
    }

    return res.redirect(cancelUrl);
  } catch (error: any) {
    logger.error('[PayLio] callback error:', error);
    return res.status(500).send('Callback processing failed');
  }
};
