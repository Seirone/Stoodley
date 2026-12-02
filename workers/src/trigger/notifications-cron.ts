import { logger, schedules } from '@trigger.dev/sdk';
import { NOTIFICATION_TASK_IDS } from '../lib/contracts';
import { adminDb } from '../lib/deps';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { checkPushReceipts, drainNotifications } from '../notifications';
import { pushSender } from '../notifications/sender';

/** Every 5 minutes: drain the outbox (safety net for missed pokes), then check Expo receipts. */
export const notificationsCron = schedules.task({
  id: NOTIFICATION_TASK_IDS.cron,
  cron: '*/5 * * * *',
  concurrency: TASK_CONCURRENCY.notifications,
  machine: TASK_MACHINES.notifications,
  run: async () => {
    const deps = { db: adminDb(), push: pushSender() };
    const drained = await drainNotifications(deps, { limit: 500, budgetMs: 60_000 });
    let receipts = null;
    try {
      receipts = await checkPushReceipts(deps, { now: new Date() });
    } catch (err) {
      logger.error('push receipt check failed', { error: err instanceof Error ? err.message : String(err) });
    }
    logger.info('notifications cron', { drained, receipts });
    return { drained, receipts };
  },
});
