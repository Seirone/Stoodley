import { revenueCatWebhookDeps, withBillingDeps } from '../../../../../server/billing/deps';
import { handleRevenueCatWebhook } from '../../../../../server/billing/revenuecat-webhook';

export async function POST(request: Request): Promise<Response> {
  return withBillingDeps(revenueCatWebhookDeps, (deps) => handleRevenueCatWebhook(request, deps));
}
