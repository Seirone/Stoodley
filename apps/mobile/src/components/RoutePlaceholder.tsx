import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Card } from './Card';
import { Mascot } from './Mascot';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { Text } from './Text';
import { spacing } from '@/theme';

export interface RoutePlaceholderProps {
  title: string;
  /** Feature group key that owns the route (src/features/<group>). */
  group: string;
  /** Spec file in docs/mobile-specs and screen number. */
  spec: string;
  /** The route sits inside the tab bar: skip the back button and bottom inset. */
  tab?: boolean;
}

/**
 * Temporary screen for routes the group builder has not built yet. The owner replaces the route file's body and
 * stops importing this.
 */
export function RoutePlaceholder({ title, group, spec, tab = false }: RoutePlaceholderProps) {
  const params = useLocalSearchParams();
  const entries = Object.entries(params);
  return (
    <Screen scroll tabs={tab}>
      <ScreenHeader title={title} back={!tab} />
      <Card style={{ alignItems: 'center', gap: spacing.s10 }}>
        <Mascot size={72} />
        <Text variant="h2Heavy">{title}</Text>
        <Text variant="sm" align="center">
          Placeholder. Owner: {group}. Spec: {spec}.
        </Text>
        {entries.length > 0 ? (
          <View style={{ alignSelf: 'stretch' }}>
            {entries.map(([k, v]) => (
              <Text key={k} variant="sm">
                {k} = {String(v)}
              </Text>
            ))}
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}
