import { timingSafeEqual } from 'node:crypto';
import { BillingDb, BillingDbError, isUuid } from './db';
import { errName, json, methodNotAllowed } from './http';
import { candidateUserIds, planRevenueCatEvent, revenueCatBodySchema, type RevenueCatEvent } from './revenuecat-map';

export interface RevenueCatWebhookDeps {
  db: BillingDb;
  /** REVENUECAT_WEBHOOK_SECRET: RevenueCat sends `Authorization: Bearer <secret>`. */
  secret: string;
  now?: () => Date;
}

/** Constant-time `Authorization` check. Unequal lengths fail (the length of the secret is not a secret worth hiding). */
export function authorizationMatches(header: string | null, secret: string): boolean {
  if (!header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * POST /api/billing/revenuecat/webhook (docs/product-logic.md 3.4).
 * auth -> begin_event (duplicate -> 200) -> process -> finish_event(final) -> 200; unexpected error -> 500 (RC retries).
 */
export async function handleRevenueCatWebhook(request: Request, deps: RevenueCatWebhookDeps): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  if (!authorizationMatches(request.headers.get('authorization'), deps.secret)) return json(401, { error: 'unauthorized' });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json(400, { error: 'invalid_request' });
  }
  const parsed = revenueCatBodySchema.safeParse(raw);
  if (!parsed.success) return json(400, { error: 'invalid_request' });
  const event = parsed.data.event;
  const { db } = deps;
  const now = (deps.now ?? (() => new Date()))();

  let userId: string | null = null;
  try {
    userId = await resolveUser(event, db);
    if (!(await db.beginEvent('revenuecat', event.id, event.type, parsed.data, userId))) {
      return json(200, { ok: true, duplicate: true });
    }
  } catch (err) {
    console.error('revenuecat webhook: begin failed', event.type, errName(err));
    return json(500, { error: 'internal_error' });
  }

  try {
    const error = await process(event, userId, db, now);
    await db.finishEvent('revenuecat', event.id, { error, final: true, userId });
    return json(200, { ok: true, ...(error ? { error } : {}) });
  } catch (err) {
    console.error('revenuecat webhook: processing failed', event.type, event.id, errName(err));
    try {
      await db.finishEvent('revenuecat', event.id, { error: `${errName(err)}: ${err instanceof BillingDbError ? err.message : 'failed'}`.slice(0, 200), final: false });
    } catch {
      /* the event stays unprocessed either way */
    }
    return json(500, { error: 'internal_error' });
  }
}

/** app_user_id -> original_app_user_id -> aliases: the first one that is a UUID of an existing user. */
async function resolveUser(event: RevenueCatEvent, db: BillingDb): Promise<string | null> {
  for (const id of candidateUserIds(event)) {
    if (isUuid(id) && (await db.userExists(id))) return id;
  }
  return null;
}

/** Returns the error code to record (acknowledged, not retried), or undefined. */
async function process(event: RevenueCatEvent, userId: string | null, db: BillingDb, now: Date): Promise<string | undefined> {
  const action = planRevenueCatEvent(event, now);
  switch (action.kind) {
    case 'record':
      return action.error;
    case 'transfer': {
      const from = await existing(action.from, db);
      const to = (await existing(action.to, db))[0];
      if (!to) return 'unknown_user';
      for (const source of from) if (source !== to) await db.transferSubscriptions('revenuecat', source, to);
      return undefined;
    }
    case 'upsert': {
      // Anonymous ($RCAnonymousID:...) and unknown ids never get a subscription.
      if (!userId) return 'unknown_user';
      const snapshot = { ...action.snapshot };
      if (action.keepStatus) {
        const stored = await db.getSubscription('revenuecat', snapshot.external_id);
        if (stored) snapshot.status = stored.status;
      }
      try {
        await db.upsertSubscription(userId, snapshot);
      } catch (err) {
        if (err instanceof BillingDbError && err.is('user_not_found')) return 'unknown_user';
        throw err;
      }
      return undefined;
    }
  }
}

async function existing(ids: string[], db: BillingDb): Promise<string[]> {
  const out: string[] = [];
  for (const id of ids) if (isUuid(id) && (await db.userExists(id))) out.push(id);
  return out;
}
