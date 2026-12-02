import { logger, task } from '@trigger.dev/sdk';
import { NOTIFICATION_TASK_IDS } from '../lib/contracts';
import { adminDb } from '../lib/deps';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { drainNotifications } from '../notifications';
import { pushSender } from '../notifications/sender';

/** Poked by SQL (pg_net) when a study set notification is queued; the 5-minute cron drains anyway. Payload ignored. */
export const notificationsDrain = task({
  id: NOTIFICATION_TASK_IDS.drain,
  concurrency: TASK_CONCURRENCY.notifications,
  machine: TASK_MACHINES.notifications,
  run: async () => {
    const result = await drainNotifications({ db: adminDb(), push: pushSender() }, { limit: 500, budgetMs: 60_000 });
    logger.info('notifications drained', { ...result });
    return result;
  },
});
