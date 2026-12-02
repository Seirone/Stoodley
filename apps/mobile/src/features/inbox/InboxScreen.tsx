import { FlashList } from '@shopify/flash-list';
import { notificationText, type NotificationItem } from '@stoodley/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorState, IconBubble, IconButton, LoadingState, Screen, ScreenHeader, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { DEMO_NOW, isDemo } from '@/lib/demo';
import { friendlyError } from '@/lib/supabase';
import { colors, radius, spacing } from '@/theme';

import { fetchNotifications, loadMoreNotifications, markRead, PAGE_SIZE } from './api';
import { demoInbox } from './demo';
import { inboxHref, KIND_META, timeAgo } from './format';

interface RowProps {
  item: NotificationItem;
  unread: boolean;
  now: Date;
  onOpen: (item: NotificationItem) => void;
}

const InboxRow = memo(function InboxRow({ item, unread, now, onOpen }: RowProps) {
  const text = notificationText(item);
  const meta = KIND_META[item.kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Unread. ' : ''}${text.title}. ${text.body}`}
      onPress={() => onOpen(item)}
      style={({ pressed }) => [styles.row, unread ? styles.unreadRow : null, pressed ? styles.pressed : null]}>
      <IconBubble icon={meta.icon} accent={meta.accent} size={42} />
      <View style={styles.text}>
        <Text variant="pLarge" weight={unread ? '800' : '700'} color={colors.text} numberOfLines={2}>
          {text.title}
        </Text>
        <Text variant="sm" numberOfLines={3}>
          {text.body}
        </Text>
        <Text variant="sm" weight="600" color={colors.placeholder}>
          {timeAgo(item.created_at, now)}
        </Text>
      </View>
      {unread ? <View style={styles.dot} accessibilityElementsHidden /> : null}
    </Pressable>
  );
});

const Separator = () => <View style={styles.separator} />;

/** Opened from the Home bell: the learner's notification inbox (the same copy the push showed). */
export function InboxScreen() {
  const router = useRouter();
  const first = useQuery(['notifications', 'list'], () => fetchNotifications(), { demo: () => demoInbox.slice(0, PAGE_SIZE) });
  const [more, setMore] = useState<NotificationItem[]>([]);
  const [done, setDone] = useState(false);
  const [paging, setPaging] = useState(false);
  const [localRead, setLocalRead] = useState<ReadonlySet<number>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshFirst = first.refresh;
  useFocusEffect(
    useCallback(() => {
      void refreshFirst();
    }, [refreshFirst]),
  );

  const now = useMemo(() => (isDemo ? DEMO_NOW : new Date()), []);
  const items = useMemo(() => {
    const head = first.data ?? [];
    const seen = new Set(head.map((n) => n.id));
    return [...head, ...more.filter((n) => !seen.has(n.id))];
  }, [first.data, more]);
  const isUnread = useCallback((n: NotificationItem) => !n.read_at && !localRead.has(n.id), [localRead]);
  const unreadCount = items.filter(isUnread).length;
  const lastCreated = items[items.length - 1]?.created_at;
  const hasMore = !done && (first.data?.length ?? 0) >= PAGE_SIZE;

  const loadMore = useCallback(async () => {
    if (paging || !hasMore || !lastCreated) return;
    setPaging(true);
    try {
      const page = await loadMoreNotifications(lastCreated);
      setMore((cur) => [...cur, ...page]);
      if (page.length < PAGE_SIZE) setDone(true);
    } catch (e) {
      setActionError(friendlyError(e));
    } finally {
      setPaging(false);
    }
  }, [paging, hasMore, lastCreated]);

  const open = useCallback(
    (item: NotificationItem) => {
      if (isUnread(item)) {
        setLocalRead((cur) => new Set(cur).add(item.id));
        void markRead([item.id]).catch((e) => setActionError(friendlyError(e)));
      }
      router.push(inboxHref(item) as never);
    },
    [isUnread, router],
  );

  const markAll = useCallback(async () => {
    setActionError(null);
    setLocalRead(new Set(items.map((n) => n.id)));
    try {
      await markRead('all');
    } catch (e) {
      setLocalRead(new Set());
      setActionError(friendlyError(e));
    }
  }, [items]);

  const renderItem = useCallback(({ item }: { item: NotificationItem }) => <InboxRow item={item} unread={isUnread(item)} now={now} onOpen={open} />, [isUnread, now, open]);

  const onRefresh = useCallback(() => {
    setMore([]);
    setDone(false);
    void refreshFirst();
  }, [refreshFirst]);

  let body;
  if (first.loading) body = <LoadingState label="Loading notifications" />;
  else if (first.error && !first.data) body = <ErrorState message={first.error} onRetry={first.reload} />;
  else {
    body = (
      <>
        <View style={styles.toolbar}>
          <Text variant="sm" weight="700">
            {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
          </Text>
          <Button label="Mark all read" variant="ghost" size="sm" fullWidth={false} disabled={unreadCount === 0} onPress={markAll} />
        </View>
        {actionError ? (
          <Text variant="sm" weight="600" color={colors.danger} accessibilityRole="alert">
            {actionError}
          </Text>
        ) : null}
        <FlashList
          data={items}
          extraData={localRead}
          renderItem={renderItem}
          keyExtractor={(n) => String(n.id)}
          ItemSeparatorComponent={Separator}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshing={first.refreshing}
          onRefresh={onRefresh}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          ListFooterComponent={paging ? <LoadingState label="Loading more" /> : null}
          ListEmptyComponent={<EmptyState mascotSize={72} title="No notifications yet" message="Study reminders and finished study sets show up here." />}
        />
      </>
    );
  }

  return (
    <Screen>
      <ScreenHeader back title="Notifications" right={<IconButton icon="settings" label="Notification settings" onPress={() => router.push('/notifications/preferences')} />} />
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { paddingBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder },
  unreadRow: { backgroundColor: colors.surfaceSoft, borderColor: colors.lavenderBorder },
  pressed: { opacity: 0.85 },
  text: { flex: 1, gap: spacing.xxs },
  dot: { width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.purple, marginTop: spacing.xs },
  separator: { height: spacing.sm },
});
