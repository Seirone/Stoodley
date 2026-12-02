import { Expo, type ExpoPushMessage, type ExpoPushReceipt, type ExpoPushTicket } from 'expo-server-sdk';
import { readEnv } from './env';

/**
 * Push notifications through Expo (docs/product-logic.md section 7). Workers-only: NOT exported from the
 * `@stoodley/workers/lib` barrel (apps/web never sends pushes). Import it as '../lib/push'.
 * Tests use FakePushSender from `@stoodley/workers/testing`; nothing here may run in a test.
 */

/** One message to ONE device token (one message per token, so tickets map 1:1 to tokens). */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Deep-link payload for the app (core `PushData`). */
  data?: Record<string, unknown>;
  /** null = silent (quiet hours). */
  sound?: 'default' | null;
  priority?: 'default' | 'normal' | 'high';
  /** iOS: 'passive' during quiet hours (no sound, no screen wake). */
  interruptionLevel?: 'active' | 'passive' | 'time-sensitive';
  /** Android notification channel (the app creates 'default' and 'reminders'). */
  channelId?: string;
  /** Seconds the push service keeps trying to deliver. */
  ttlSeconds?: number;
  /** Replace an earlier notification with the same id (iOS collapseId / Android tag). */
  collapseId?: string;
}

/** Expo error codes plus our own 'TransportError' (the HTTP call to Expo failed: safe to retry). */
export type PushErrorCode =
  | 'DeviceNotRegistered'
  | 'MessageTooBig'
  | 'MessageRateExceeded'
  | 'InvalidCredentials'
  | 'DeveloperError'
  | 'ExpoError'
  | 'ProviderError'
  | 'TransportError';

export type PushTicket = { status: 'ok'; id: string } | { status: 'error'; message: string; error?: PushErrorCode };
export type PushReceipt = { status: 'ok' } | { status: 'error'; message: string; error?: PushErrorCode };

export interface PushSender {
  /** True for an Expo push token (ExponentPushToken[...] / ExpoPushToken[...]). Web push endpoints are not. */
  isPushToken(token: string): boolean;
  /**
   * Sends in Expo-sized chunks. Returns one ticket per message, in message order. Never throws for a failed
   * chunk: its messages get `{ status: 'error', error: 'TransportError' }` tickets (retry those later), so a
   * partial failure never re-sends the chunks that already went out.
   */
  send(messages: PushMessage[]): Promise<PushTicket[]>;
  /** Receipts for ticket ids (available ~15 minutes after sending, kept by Expo for 24 hours). Missing = not ready yet. */
  getReceipts(ticketIds: string[]): Promise<Record<string, PushReceipt>>;
}

/** The token is gone for good (app uninstalled / token rotated): delete it from public.push_tokens. */
export function isDeviceNotRegistered(result: PushTicket | PushReceipt): boolean {
  return result.status === 'error' && result.error === 'DeviceNotRegistered';
}

function toExpoMessage(m: PushMessage): ExpoPushMessage {
  return {
    to: m.to,
    title: m.title,
    body: m.body,
    data: m.data,
    sound: m.sound === undefined ? 'default' : m.sound,
    priority: m.priority ?? 'default',
    interruptionLevel: m.interruptionLevel,
    channelId: m.channelId,
    ttl: m.ttlSeconds,
    collapseId: m.collapseId,
  };
}

function fromExpo(t: ExpoPushTicket | ExpoPushReceipt): PushTicket | PushReceipt {
  if (t.status === 'ok') return 'id' in t ? { status: 'ok', id: t.id } : { status: 'ok' };
  return { status: 'error', message: t.message, error: t.details?.error };
}

/** Real sender. Reads EXPO_ACCESS_TOKEN lazily (optional). */
export function createExpoPushSender(opts: { accessToken?: string } = {}): PushSender {
  const accessToken = opts.accessToken ?? readEnv(['EXPO_ACCESS_TOKEN']).EXPO_ACCESS_TOKEN;
  const expo = new Expo(accessToken ? { accessToken } : {});
  return {
    isPushToken: (token) => Expo.isExpoPushToken(token),
    async send(messages) {
      const tickets: PushTicket[] = [];
      for (const chunk of expo.chunkPushNotifications(messages.map(toExpoMessage))) {
        try {
          const res = await expo.sendPushNotificationsAsync(chunk);
          for (const t of res) tickets.push(fromExpo(t) as PushTicket);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          for (let i = 0; i < chunk.length; i++) tickets.push({ status: 'error', message, error: 'TransportError' });
        }
      }
      return tickets;
    },
    async getReceipts(ticketIds) {
      const out: Record<string, PushReceipt> = {};
      for (const chunk of expo.chunkPushNotificationReceiptIds(ticketIds)) {
        const res = await expo.getPushNotificationReceiptsAsync(chunk);
        for (const [id, r] of Object.entries(res)) out[id] = fromExpo(r) as PushReceipt;
      }
      return out;
    },
  };
}
