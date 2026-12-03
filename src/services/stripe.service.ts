import Stripe from 'stripe';
import { config } from '../config/index.js';
import { logger } from '../config/winstonLogger.js';

export interface Plan {
  id: string;
  name: string;
  price: number;
  credits: number;
}

export const SUBSCRIPTION_PLANS: Record<string, Plan> = {
  STARTER: {
    id: 'STARTER',
    name: 'Starter Plan',
    price: 500,
    credits: 100,
  },
  PRO: {
    id: 'PRO',
    name: 'Pro Plan',
    price: 1000,
    credits: 300,
  },
  ENTERPRISE: {
    id: 'ENTERPRISE',
    name: 'Enterprise Plan',
    price: 2500,
    credits: 1000,
  },
};

const stripe = new Stripe(config.STRIPE_SECRET_KEY);

interface CreateCheckoutSessionInput {
  plan: Plan;
  userId: string;
  email: string;
  tranId: string;
  subscriptionId: string;
}

export async function createStripeCheckoutSession({
  plan,
  userId,
  email,
  tranId,
  subscriptionId,
}: CreateCheckoutSessionInput): Promise<Stripe.Checkout.Session> {
  const plansUrl = new URL('/plans', config.FRONTEND_URL).toString();

  try {
    return await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: [
          {
            price_data: {
              currency: 'bdt',
              product_data: { name: plan.name },
              unit_amount: Math.round(plan.price * 100),
            },
            quantity: 1,
          },
        ],
        success_url: `${plansUrl}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${plansUrl}?payment=cancel`,
        customer_email: email,
        client_reference_id: tranId,
        metadata: {
          tran_id: tranId,
          subscription_id: subscriptionId,
          user_id: userId,
          plan_id: plan.id,
        },
      },
      { idempotencyKey: tranId },
    );
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      logger.error(
        `Stripe Checkout error: type=${error.type}, code=${error.code || 'none'}`,
      );
    } else {
      logger.error('Stripe Checkout request failed with a non-Stripe error.');
    }
    throw error;
  }
}

export function retrieveStripeCheckoutSession(
  sessionId: string,
): Promise<Stripe.Checkout.Session> {
  return stripe.checkout.sessions.retrieve(sessionId);
}

export function constructStripeWebhookEvent(
  payload: Buffer,
  signature: string,
): Stripe.Event {
  return stripe.webhooks.constructEvent(
    payload,
    signature,
    config.STRIPE_WEBHOOK_SECRET,
  );
}
