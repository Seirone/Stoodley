import { View } from 'react-native';

import { Card, Empty, IconBubble, IconName, Row, T } from '@/components/ui';
import type { Notification } from '@/data/types';
import { Colors, Spacing } from '@/theme';
import { relativeTime } from '@/utils/date';

const kindStyle: Record<Notification['kind'], { icon: IconName; color: string }> = {
  due: { icon: 'calendar', color: Colors.warning },
  grade: { icon: 'ribbon', color: Colors.success },
  announcement: { icon: 'megaphone', color: Colors.primary },
  streak: { icon: 'flame', color: Colors.pink },
};

export function NotificationList({ items }: { items: Notification[] }) {
  if (!items.length) return <Empty icon="notifications-off" text="You're all caught up!" />;
  return (
    <Card style={{ paddingVertical: Spacing.xs }}>
      {items.map((n, i) => {
        const k = kindStyle[n.kind];
        return (
          <Row key={n.id} gap={Spacing.md} style={{ paddingVertical: Spacing.md, borderTopWidth: i ? 1 : 0, borderTopColor: Colors.border }}>
            <IconBubble name={k.icon} color={k.color} size={36} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: n.read ? '400' : '700' }}>{n.text}</T>
              <T variant="caption">{relativeTime(n.date)}</T>
            </View>
            {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.pink }} /> : null}
          </Row>
        );
      })}
    </Card>
  );
}
