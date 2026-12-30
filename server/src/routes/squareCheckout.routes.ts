import { Router } from 'express';
import {
  createSquareCheckout,
  getSquarePayment,
  handleSquareWebhook,
  createSquareRefund,
  processSquarePayment,
  verifySalonSquareReturn,
} from '../controllers/squareCheckout.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

// Webhook endpoint — NO auth (Square calls this externally)
router.post('/webhook', handleSquareWebhook);

// Public Square token payment processing (Card, Apple Pay, Google Pay, Cash App from checkout modal)
router.post('/process-payment', processSquarePayment);

// Public zero-login Magic Link hosted checkout (amount & note are strictly resolved from DB, never client body)
router.post('/public-checkout', createSquareCheckout);

// Public server-to-server verification on Square Hosted Checkout return (?square_return=1)
router.post('/verify-salon-return/:id', verifySalonSquareReturn);

// Protected routes (require auth)
router.post('/checkout', authenticate, createSquareCheckout);
router.get('/payment/:paymentId', authenticate, getSquarePayment);
router.post('/refund', authenticate, createSquareRefund);

export default router;
