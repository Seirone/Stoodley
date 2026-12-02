import { Tabs } from 'expo-router/js-tabs';

import { Ionicons, IconName } from '@/components/ui';
import { Colors, Fonts } from '@/theme';

export type TabDef = { name: string; title: string; icon: IconName; badge?: number };

/** Bottom tab bar shared by the student, parent and teacher areas. */
export function RoleTabs({ tabs }: { tabs: TabDef[] }) {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarStyle: { backgroundColor: Colors.card, borderTopColor: Colors.border },
        tabBarLabelStyle: { fontWeight: '700', fontFamily: Fonts.rounded },
      }}>
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarBadge: t.badge ? t.badge : undefined,
            tabBarBadgeStyle: { backgroundColor: Colors.pink },
            tabBarIcon: ({ size, focused }) => (
              <Ionicons name={(focused ? t.icon : `${t.icon}-outline`) as IconName} color={focused ? Colors.primary : Colors.textMuted} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
