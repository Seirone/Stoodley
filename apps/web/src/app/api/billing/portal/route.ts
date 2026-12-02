import { portalDeps, withBillingDeps } from '../../../../server/billing/deps';
import { handlePortal } from '../../../../server/billing/portal';

export async function POST(request: Request): Promise<Response> {
  return withBillingDeps(portalDeps, (deps) => handlePortal(request, deps));
}
