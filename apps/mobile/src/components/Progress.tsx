import { memo, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { colors, radius, spacing } from '@/theme';

const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

export interface ProgressBarProps {
  /** 0 to 1. */
  value: number;
  height?: number;
  color?: string;
  track?: string;
  style?: StyleProp<ViewStyle>;
}

/** Thin rounded progress bar (course progress, quiz progress). */
export const ProgressBar = memo(function ProgressBar({ value, height = 8, color = colors.inkViolet, track = colors.segmentBg, style }: ProgressBarProps) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamp(value) * 100) }}
      style={[{ height, borderRadius: radius.pill, backgroundColor: track, overflow: 'hidden' }, style]}>
      <View style={{ width: `${clamp(value) * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: color }} />
    </View>
  );
});

export interface ProgressRingProps {
  /** 0 to 1. */
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  /** Centre content (percentage text, icon). */
  children?: ReactNode;
}

/** Circular progress (readiness, mastery, daily goal). */
export const ProgressRing = memo(function ProgressRing({ value, size = 64, stroke = 8, color = colors.inkViolet, track = colors.segmentBg, children }: ProgressRingProps) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = clamp(value);
  return (
    <View style={{ width: size, height: size }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={styles.ringCenter}>{children}</View>
    </View>
  );
});

export interface SegmentedProgressProps {
  total: number;
  /** Number of filled segments. */
  filled: number;
}

/** Onboarding step bar: `total` segments, the first `filled` in Ink Violet. */
export const SegmentedProgress = memo(function SegmentedProgress({ total, filled }: SegmentedProgressProps) {
  return (
    <View style={styles.segments} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: filled }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.segment, { backgroundColor: i < filled ? colors.inkViolet : colors.border }]} />
      ))}
    </View>
  );
});

export interface PageDotsProps {
  count: number;
  /** Zero-based active index. */
  active: number;
  gap?: number;
}

/** Page dots: 8px dots, the active one is a 24px Ink Violet pill. */
export const PageDots = memo(function PageDots({ count, active, gap = 6 }: PageDotsProps) {
  return (
    <View style={[styles.dots, { gap }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.dot, i === active ? styles.dotActive : null]} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  ringCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  segments: { flex: 1, flexDirection: 'row', gap: spacing.s6 },
  segment: { flex: 1, height: 6, borderRadius: 6 },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 8, backgroundColor: colors.dotInactive },
  dotActive: { width: 24, backgroundColor: colors.inkViolet },
});
