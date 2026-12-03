import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type Stripe from 'stripe';
import { prisma } from '../lib/prisma.js';
import { logger } from '../config/winstonLogger.js';
import {
  constructStripeWebhookEvent,
  createStripeCheckoutSession,
  retrieveStripeCheckoutSession,
  SUBSCRIPTION_PLANS,
} from '../services/stripe.service.js';
import type { Prisma } from '../../generated/prisma/client.js';

export async function initiatePaymentController(req: Request, res: Response) {
  try {
    const planId = req.body?.planId;
    const plan =
      typeof planId === 'string'
        ? Object.values(SUBSCRIPTION_PLANS).find(
            (subscriptionPlan) => subscriptionPlan.id === planId,
          )
        : undefined;

    if (!plan) {
      return res.status(400).json({ message: 'Invalid or missing plan ID' });
    }

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const tranId = `STRIPE-${randomUUID()}`;
    const { subscription, payment } = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const newSubscription = await tx.subscription.create({
          data: {
            userId: user.id,
            plan: plan.id,
            amount: plan.price,
            status: 'PENDING',
          },
        });

        const newPayment = await tx.payment.create({
          data: {
            userId: user.id,
            subscriptionId: newSubscription.id,
            amount: plan.price,
            tranId,
            status: 'PENDING',
          },
        });

        return { subscription: newSubscription, payment: newPayment };
      },
    );

    try {
      const checkoutSession = await createStripeCheckoutSession({
        plan,
        userId: user.id,
        email: user.email,
        tranId,
        subscriptionId: subscription.id,
      });

      if (!checkoutSession.url) {
        throw new Error('Stripe Checkout did not return a redirect URL');
      }

      await prisma.payment.update({
        where: { id: payment.id },
        data: { valId: checkoutSession.id },
      });

      return res.json({
        success: true,
        redirectUrl: checkoutSession.url,
      });
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      logger.error(`Stripe Checkout initialization failed (${errorName})`);
      await prisma.$transaction([
        prisma.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: { status: 'FAILED' },
        }),
        prisma.subscription.updateMany({
          where: { id: subscription.id, status: 'PENDING' },
          data: { status: 'CANCELLED' },
        }),
      ]);

      return res.status(502).json({
        success: false,
        code: 'STRIPE_CHECKOUT_FAILED',
        message:
          'Unable to start Stripe Checkout. Verify your Stripe settings and supported currency.',
      });
    }
  } catch (error: unknown) {
    logger.error('Initiate payment controller error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

export async function listSubscriptionPlansController(
  _req: Request,
  res: Response,
) {
  return res.json({
    success: true,
    data: Object.values(SUBSCRIPTION_PLANS),
  });
}

async function activateStripePayment(session: Stripe.Checkout.Session) {
  const tranId = session.metadata?.tran_id;
  if (!tranId) {
    logger.error(`Stripe Checkout session ${session.id} has no transaction ID`);
    return;
  }

  const payment = await prisma.payment.findUnique({
    where: { tranId },
    include: { subscription: true },
  });

  if (!payment) {
    throw new Error(
      `Payment record not found for Stripe transaction ${tranId}`,
    );
  }

  if (payment.status === 'SUCCESS') {
    return;
  }

  if (payment.status !== 'PENDING') {
    logger.warn(
      `Ignoring Stripe payment for non-pending transaction ${tranId}`,
    );
    return;
  }

  if (
    payment.valId !== session.id ||
    session.payment_status !== 'paid' ||
    session.currency?.toLowerCase() !== 'bdt' ||
    session.amount_total !== Math.round(payment.amount * 100)
  ) {
    throw new Error(
      `Stripe payment verification failed for transaction ${tranId}`,
    );
  }

  if (!payment.subscriptionId || !payment.subscription) {
    throw new Error(`Subscription not found for Stripe transaction ${tranId}`);
  }

  const subscriptionId = payment.subscriptionId;
  const plan = Object.values(SUBSCRIPTION_PLANS).find(
    (subscriptionPlan) => subscriptionPlan.id === payment.subscription?.plan,
  );
  if (!plan) {
    throw new Error(
      `Unknown subscription plan for Stripe transaction ${tranId}`,
    );
  }

  const now = new Date();
  const expiry = new Date(now);
  expiry.setDate(expiry.getDate() + 30);

  const activated = await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const updatedPayment = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: 'PENDING',
          valId: session.id,
        },
        data: {
          status: 'SUCCESS',
          paymentDate: now,
        },
      });

      if (updatedPayment.count !== 1) {
        return false;
      }

      await tx.subscription.update({
        where: { id: subscriptionId },
        data: {
          status: 'ACTIVE',
          startDate: now,
          endDate: expiry,
        },
      });

      await tx.user.update({
        where: { id: payment.userId },
        data: { credits: { increment: plan.credits } },
      });

      return true;
    },
  );

  if (activated) {
    logger.info(`Stripe payment activated for transaction ${tranId}`);
  }
}

export async function confirmPaymentController(req: Request, res: Response) {
  const sessionId = req.body?.sessionId;
  if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
    return res.status(400).json({
      success: false,
      message: 'A valid Stripe Checkout session ID is required',
    });
  }

  try {
    const session = await retrieveStripeCheckoutSession(sessionId);
    const tranId = session.metadata?.tran_id;
    if (!tranId || session.metadata?.user_id !== req.user?.id) {
      return res.status(404).json({
        success: false,
        message: 'Payment session not found',
      });
    }

    if (session.payment_status !== 'paid') {
      return res.status(202).json({
        success: true,
        data: { status: 'pending' },
        message: 'Payment is still being processed.',
      });
    }

    await activateStripePayment(session);
    const payment = await prisma.payment.findUnique({ where: { tranId } });
    if (!payment || payment.userId !== req.user?.id) {
      return res.status(404).json({
        success: false,
        message: 'Payment record not found',
      });
    }
    if (payment.status !== 'SUCCESS') {
      return res.status(202).json({
        success: true,
        data: { status: 'pending' },
        message: 'Payment is being finalized. Please retry shortly.',
      });
    }

    return res.json({
      success: true,
      data: { status: 'success' },
      message: 'Payment confirmed and credits added.',
    });
  } catch (error: unknown) {
    logger.error('Stripe payment confirmation error:', error);
    return res.status(502).json({
      success: false,
      message: 'Could not confirm payment yet. Please retry shortly.',
    });
  }
}

async function markStripePaymentFailed(
  session: Stripe.Checkout.Session,
  status: 'FAILED' | 'CANCELLED',
) {
  const tranId = session.metadata?.tran_id;
  if (!tranId) {
    logger.warn(`Stripe Checkout session ${session.id} has no transaction ID`);
    return;
  }

  const payment = await prisma.payment.findUnique({ where: { tranId } });
  if (!payment || payment.status !== 'PENDING') {
    return;
  }

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const updatedPayment = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: 'PENDING',
        valId: session.id,
      },
      data: { status },
    });

    if (updatedPayment.count === 1 && payment.subscriptionId) {
      await tx.subscription.updateMany({
        where: { id: payment.subscriptionId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
    }
  });
}

export async function stripeWebhookController(req: Request, res: Response) {
  const signature = req.get('stripe-signature');
  if (!signature || !Buffer.isBuffer(req.body)) {
    return res.status(400).json({ message: 'Invalid Stripe webhook request' });
  }

  let event: Stripe.Event;
  try {
    event = constructStripeWebhookEvent(req.body, signature);
  } catch (error: unknown) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    logger.warn(`Stripe webhook signature verification failed (${errorName})`);
    return res
      .status(400)
      .json({ message: 'Invalid Stripe webhook signature' });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        if (event.data.object.payment_status === 'paid') {
          await activateStripePayment(event.data.object);
        }
        break;
      case 'checkout.session.async_payment_failed':
        await markStripePaymentFailed(event.data.object, 'FAILED');
        break;
      case 'checkout.session.expired':
        await markStripePaymentFailed(event.data.object, 'CANCELLED');
        break;
      default:
        break;
    }

    return res.json({ received: true });
  } catch (error: unknown) {
    logger.error('Stripe webhook processing error:', error);
    return res
      .status(500)
      .json({ message: 'Stripe webhook processing failed' });
  }
}
