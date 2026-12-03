import e, { type Router } from 'express';
import {
  initiatePaymentController,
  stripeWebhookController,
  listSubscriptionPlansController,
  confirmPaymentController,
} from '../controllers/payment.controller.ts';
import { authenticate } from '../middleware/auth.middleware.ts';

const router: Router = e.Router();

router.post('/payments/initiate', authenticate, initiatePaymentController);
router.get('/payments/plans', authenticate, listSubscriptionPlansController);
router.post('/payments/confirm', authenticate, confirmPaymentController);
router.post('/payments/webhook', stripeWebhookController);

export const paymentRouter = router;
