import { checkoutDeps, withBillingDeps } from '../../../../server/billing/deps';
import { handleCheckout } from '../../../../server/billing/checkout';

export async function POST(request: Request): Promise<Response> {
  return withBillingDeps(checkoutDeps, (deps) => handleCheckout(request, deps));
}
