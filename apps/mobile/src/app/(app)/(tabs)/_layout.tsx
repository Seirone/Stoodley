import { Tabs, useRouter } from 'expo-router';
import type { ComponentProps } from 'react';

import { TabBar, type TabKey } from '@/components';

/** Which of the four visible tabs a route highlights. Planner is a Home sub-screen, Progress a Profile one. */
const activeTabFor: Record<string, TabKey> = {
  home: 'home',
  planner: 'home',
  courses: 'courses',
  library: 'library',
  profile: 'profile',
  progress: 'profile',
};

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function AppTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const router = useRouter();
  const current = state.routes[state.index];
  const active = activeTabFor[current.name] ?? 'home';

  const onTabPress = (tab: TabKey) => {
    const route = state.routes.find((r) => r.name === tab);
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (current.name !== tab && !event.defaultPrevented) navigateToTab(route.key);
  };

  return <TabBar active={active} onTabPress={onTabPress} onCreatePress={() => router.push('/create')} />;
}

/**
 * Tabs with the designed TabBar. courses and library are nested stacks (their own _layout) so the hub and
 * material list keep the bar. planner and progress are hidden tabs: reachable by route, highlighting Home / Profile.
 */
export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="courses" />
      <Tabs.Screen name="library" />
      <Tabs.Screen name="profile" />
      {/* Not in the TabBar (it renders only the four tabs). No href: null, which blocks direct links on web. */}
      <Tabs.Screen name="planner" />
      <Tabs.Screen name="progress" />
    </Tabs>
  );
}
