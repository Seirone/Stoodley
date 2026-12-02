import { createExpoPushSender, type PushSender } from '../lib/push';

let sender: PushSender | undefined;
/** One Expo client per worker process (reads EXPO_ACCESS_TOKEN lazily). Used only by the Trigger.dev tasks. */
export const pushSender = (): PushSender => (sender ??= createExpoPushSender());
