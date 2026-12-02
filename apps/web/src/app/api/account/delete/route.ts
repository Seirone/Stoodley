import { createAdminClient, createUserClient } from '@stoodley/workers/lib';
import { handleDeleteAccount } from '../../../../server/billing/delete-account';
import { createStripe } from '../../../../server/billing/stripe';
import { withBillingDeps } from '../../../../server/billing/deps';

export async function POST(request: Request): Promise<Response> {
  return withBillingDeps(
    () => ({
      userClientFor: (jwt: string) => createUserClient(jwt),
      stripe: createStripe(),
      deleteUser: async (userId: string) => {
        const { error } = await createAdminClient().auth.admin.deleteUser(userId);
        if (error) throw new Error('delete_user_failed');
      },
    }),
    (deps) => handleDeleteAccount(request, deps),
  );
}
