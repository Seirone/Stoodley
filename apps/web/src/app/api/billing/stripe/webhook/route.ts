import { stripeWebhookDeps, withBillingDeps } from '../../../../../server/billing/deps';
import { handleStripeWebhook } from '../../../../../server/billing/stripe-webhook';

export async function POST(request: Request): Promise<Response> {
  return withBillingDeps(stripeWebhookDeps, (deps) => handleStripeWebhook(request, deps));
}
