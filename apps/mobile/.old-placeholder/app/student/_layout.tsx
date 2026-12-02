import { Redirect } from 'expo-router';

import { RoleTabs } from '@/components/tab-layout';
import { useApp } from '@/store/app-store';

export default function StudentLayout() {
  const { role, notifications } = useApp();
  if (role !== 'student') return <Redirect href="/" />;
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <RoleTabs
      tabs={[
        { name: 'index', title: 'Home', icon: 'home', badge: unread },
        { name: 'tasks', title: 'Tasks', icon: 'checkbox' },
        { name: 'study', title: 'Study', icon: 'bulb' },
        { name: 'profile', title: 'Me', icon: 'person-circle' },
      ]}
    />
  );
}
