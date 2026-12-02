import { bearerToken, getUserIdFromJwt, type UserClient } from '@stoodley/workers/lib';
import { EnvError, billingError, errName, json, methodNotAllowed } from './http';
import { listLiveSubscriptions, type StripeLike } from './stripe';

export interface DeleteAccountDeps {
  userClientFor(jwt: string): UserClient;
  stripe: StripeLike;
  /** Deletes the auth user (cascades every learner table). Service role only. */
  deleteUser(userId: string): Promise<void>;
}

/**
 * POST /api/account/delete -> { deleted: true, store_subscription: boolean }.
 * Cancels every live Stripe subscription first (a deleted learner must never keep being billed), then deletes the
 * auth user. If Stripe fails, nothing is deleted (502) so the learner can retry. `store_subscription` tells the
 * client to show "cancel in the App Store / Google Play" (those cannot be cancelled server-side).
 */
export async function handleDeleteAccount(request: Request, deps: DeleteAccountDeps): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const jwt = bearerToken(request.headers.get('authorization'));
  if (!jwt) return billingError(401, 'unauthorized');
  try {
    const userClient = deps.userClientFor(jwt);
    const userId = await getUserIdFromJwt(userClient, jwt);
    if (!userId) return billingError(401, 'unauthorized');

    const { data: ent, error } = await userClient.from('entitlements').select('stripe_customer_id, store, plan').eq('user_id', userId).maybeSingle();
    if (error) return billingError(502, 'checkout_failed');

    if (ent?.stripe_customer_id) {
      for (const sub of await listLiveSubscriptions(deps.stripe, ent.stripe_customer_id)) {
        try {
          await deps.stripe.subscriptions.cancel(sub.id, { prorate: false });
        } catch (err) {
          const code = (err as { code?: string } | null)?.code;
          if (code !== 'resource_missing') throw err;
        }
      }
    }
    await deps.deleteUser(userId);
    return json(200, { deleted: true, store_subscription: ent?.plan === 'pro' && (ent.store === 'app_store' || ent.store === 'play_store') });
  } catch (err) {
    if (err instanceof EnvError) return billingError(503, 'billing_unavailable');
    console.error('delete account failed', errName(err));
    return billingError(502, 'checkout_failed');
  }
}
