import type { PushMessage, PushReceipt, PushSender, PushTicket } from '../push';

/**
 * In-memory PushSender (never calls Expo). Configure, then assert on `sent`:
 *   const push = new FakePushSender();
 *   push.unregistered.add(token);              // send() returns DeviceNotRegistered for it
 *   push.receipts.set(ticketId, { status: 'error', message: 'gone', error: 'DeviceNotRegistered' });
 *   push.failTransport = true;                 // every message gets a TransportError ticket
 * Ticket ids are 'ticket-1', 'ticket-2', ... in send order.
 */
export class FakePushSender implements PushSender {
  readonly sent: PushMessage[] = [];
  readonly receiptRequests: string[][] = [];
  readonly unregistered = new Set<string>();
  readonly receipts = new Map<string, PushReceipt>();
  failTransport = false;
  private seq = 0;

  isPushToken(token: string): boolean {
    return /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);
  }

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    return messages.map((m) => {
      if (this.failTransport) return { status: 'error', message: 'fake transport failure', error: 'TransportError' };
      if (this.unregistered.has(m.to)) {
        return { status: 'error', message: `"${m.to}" is not a registered push notification recipient`, error: 'DeviceNotRegistered' };
      }
      this.sent.push(m);
      return { status: 'ok', id: `ticket-${++this.seq}` };
    });
  }

  async getReceipts(ticketIds: string[]): Promise<Record<string, PushReceipt>> {
    this.receiptRequests.push([...ticketIds]);
    const out: Record<string, PushReceipt> = {};
    for (const id of ticketIds) {
      const r = this.receipts.get(id);
      if (r) out[id] = r;
    }
    return out;
  }
}

/** A syntactically valid Expo push token for tests. */
export const fakeExpoToken = (n: number | string = 1) => `ExponentPushToken[fake-${n}]`;
