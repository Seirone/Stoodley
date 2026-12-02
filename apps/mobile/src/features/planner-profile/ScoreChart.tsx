import type { Progress } from '@stoodley/core';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { Card, Text } from '@/components';
import { colors, spacing } from '@/theme';

type History = Progress['score_history'];

const W = 320;
const H = 110;
const GRID = [25, 60, 95] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function seriesPoints(items: History): { x: number; y: number }[] {
  const n = items.length;
  return items.map((it, i) => ({
    x: n === 1 ? W / 2 : 10 + (i * (W - 20)) / (n - 1),
    y: Math.round(108 - (Math.min(100, Math.max(0, it.score_percent)) - 50) * 2),
  }));
}

function last6(history: History, kind: 'quiz' | 'written_test'): History {
  return history
    .filter((h) => h.kind === kind)
    .sort((a, b) => a.finished_at.localeCompare(b.finished_at))
    .slice(-6);
}

const toPolyline = (pts: { x: number; y: number }[]) => pts.map((p) => `${p.x},${p.y}`).join(' ');

export interface ScoreChartProps {
  history: History;
  quizAvg: number | null;
  testAvg: number | null;
}

/** "Quiz & test scores" line chart (design 41): quizzes solid violet, written tests dotted amber. */
export const ScoreChart = memo(function ScoreChart({ history, quizAvg, testAvg }: ScoreChartProps) {
  const { quizzes, tests, range, avg } = useMemo(() => {
    const q = last6(history, 'quiz');
    const t = last6(history, 'written_test');
    const all = [...q, ...t].map((h) => h.finished_at).sort();
    const parts = [quizAvg, testAvg].filter((v): v is number => v !== null);
    return {
      quizzes: q,
      tests: t,
      range: all.length ? `${MONTHS[new Date(all[0]).getMonth()]} → ${MONTHS[new Date(all[all.length - 1]).getMonth()]}` : '',
      avg: parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null,
    };
  }, [history, quizAvg, testAvg]);

  const qPts = seriesPoints(quizzes);
  const tPts = seriesPoints(tests);
  const lastQuiz = quizzes[quizzes.length - 1];
  const lastTest = tests[tests.length - 1];
  const end = qPts[qPts.length - 1];
  const summary = lastQuiz ? `Quiz scores from ${quizzes[0].score_percent}% to ${lastQuiz.score_percent}%` : 'No quiz scores yet';

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.head}>
        <Text variant="title">Quiz & test scores</Text>
        {avg !== null ? (
          <Text variant="sm" weight="700">{`avg ${avg}%`}</Text>
        ) : null}
      </View>
      <Svg width="100%" style={styles.chart} viewBox={`0 0 ${W} ${H}`} accessibilityRole="image" accessibilityLabel={summary}>
        {GRID.map((y) => (
          <Line key={y} x1={0} x2={W} y1={y} y2={y} stroke={colors.divider} strokeWidth={1} />
        ))}
        {tPts.length > 1 ? <Polyline points={toPolyline(tPts)} fill="none" stroke={colors.flame} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 7" /> : null}
        {qPts.length > 1 ? <Polyline points={toPolyline(qPts)} fill="none" stroke={colors.inkViolet} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {end ? <Circle cx={end.x} cy={end.y} r={5} fill={colors.inkViolet} /> : null}
      </Svg>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.inkViolet }]} />
          <Text variant="sm" weight="700">{lastQuiz ? `Quizzes ${Math.round(lastQuiz.score_percent)}%` : 'Quizzes'}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.flame }]} />
          <Text variant="sm" weight="700">{lastTest ? `Written tests ${Math.round(lastTest.score_percent)}%` : 'Written tests'}</Text>
        </View>
        <Text variant="sm" weight="700" style={styles.range}>
          {range}
        </Text>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: { gap: spacing.s10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chart: { aspectRatio: W / H },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6 },
  swatch: { width: 14, height: 3, borderRadius: 2 },
  range: { marginLeft: 'auto' },
});
