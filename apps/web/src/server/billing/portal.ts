import type { PortalResponse } from '@stoodley/core';
import { bearerToken, getUserIdFromJwt, type UserClient } from '@stoodley/workers/lib';
import { subscriptionPageUrl, type BillingConfig } from './checkout';
import { EnvError, billingError, errName, json, methodNotAllowed } from './http';
import type { StripeLike } from './stripe';

export interface PortalDeps {
  userClientFor(jwt: string): UserClient;
  stripe: StripeLike;
  config: Pick<BillingConfig, 'appUrl'>;
}

/** POST /api/billing/portal -> { url } (Stripe Customer Portal). 404 no_billing_customer without a Stripe customer. */
export async function handlePortal(request: Request, deps: PortalDeps): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const jwt = bearerToken(request.headers.get('authorization'));
  if (!jwt) return billingError(401, 'unauthorized');

  try {
    const userClient = deps.userClientFor(jwt);
    const userId = await getUserIdFromJwt(userClient, jwt);
    if (!userId) return billingError(401, 'unauthorized');

    const { data, error } = await userClient.from('entitlements').select('stripe_customer_id').eq('user_id', userId).maybeSingle();
    if (error) return billingError(502, 'checkout_failed');
    if (!data?.stripe_customer_id) return billingError(404, 'no_billing_customer');

    const session = await deps.stripe.billingPortal.sessions.create({
      customer: data.stripe_customer_id,
      return_url: subscriptionPageUrl(deps.config.appUrl),
    });
    const out: PortalResponse = { url: session.url };
    return json(200, out);
  } catch (err) {
    if (err instanceof EnvError) return billingError(503, 'billing_unavailable');
    console.error('portal failed', errName(err));
    return billingError(502, 'checkout_failed');
  }
}
