import { View } from 'react-native';

import { Row, T } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/theme';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Simple bar chart of study minutes for Monday → Sunday. */
export function WeekChart({ minutes, color = Colors.primary }: { minutes: number[]; color?: string }) {
  const max = Math.max(60, ...minutes);
  const today = (new Date().getDay() + 6) % 7;
  const total = minutes.reduce((a, b) => a + b, 0);
  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: Spacing.md }}>
        <T variant="label">Study time this week</T>
        <T variant="label" color={color}>{Math.floor(total / 60)}h {total % 60}m</T>
      </Row>
      <Row style={{ alignItems: 'flex-end', height: 110, justifyContent: 'space-between' }}>
        {minutes.map((m, i) => (
          <View key={i} style={{ alignItems: 'center', flex: 1, gap: 6 }} accessibilityLabel={`${DAYS[i]}: ${m} minutes`}>
            <T variant="caption" style={{ fontSize: 10 }}>{m ? m : ''}</T>
            <View
              style={{
                width: 22, height: Math.max(4, (m / max) * 70), borderRadius: Radius.sm / 2,
                backgroundColor: i === today ? color : color + '55',
              }}
            />
            <T variant="caption" style={{ fontWeight: i === today ? '800' : '400', color: i === today ? Colors.text : Colors.textMuted }}>{DAYS[i]}</T>
          </View>
        ))}
      </Row>
    </View>
  );
}
