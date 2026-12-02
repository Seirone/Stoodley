import { memo } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, spacing } from '@/theme';

import { Button } from './Button';
import { Mascot } from './Mascot';
import { Text } from './Text';

export interface EmptyStateProps {
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Mascot size; 0 hides it (default 96). */
  mascotSize?: number;
  style?: StyleProp<ViewStyle>;
}

/** Nothing here yet: mascot, headline, one-line help, optional action. */
export const EmptyState = memo(function EmptyState({ title, message, actionLabel, onAction, mascotSize = 96, style }: EmptyStateProps) {
  return (
    <View style={[styles.center, style]}>
      {mascotSize > 0 ? <Mascot size={mascotSize} /> : null}
      <Text variant="h2Heavy" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="p" align="center">
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} fullWidth={false} size="md" /> : null}
    </View>
  );
});

export interface ErrorStateProps {
  message?: string | null;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Something failed: friendly line and a retry button. */
export const ErrorState = memo(function ErrorState({ message, onRetry, style }: ErrorStateProps) {
  return (
    <View style={[styles.center, style]} accessibilityRole="alert">
      <Text variant="h2Heavy" align="center">
        Something went wrong
      </Text>
      <Text variant="p" align="center">
        {message || 'Please check your connection and try again.'}
      </Text>
      {onRetry ? <Button label="Try again" onPress={onRetry} fullWidth={false} size="md" variant="secondary" icon="refresh-cw" /> : null}
    </View>
  );
});

export interface LoadingStateProps {
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/** Centred spinner for a screen or section that has no data yet. */
export const LoadingState = memo(function LoadingState({ label, style }: LoadingStateProps) {
  return (
    <View style={[styles.center, style]} accessibilityRole="progressbar" accessibilityLabel={label ?? 'Loading'}>
      <ActivityIndicator color={colors.purple} size="large" />
      {label ? <Text variant="sm">{label}</Text> : null}
    </View>
  );
});

export interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Static lavender placeholder block for list rows while loading. */
export const Skeleton = memo(function Skeleton({ width = '100%', height = 16, radius: r = radius.sm, style }: SkeletonProps) {
  return <View style={[{ width, height, borderRadius: r, backgroundColor: colors.segmentBg }, style]} />;
});

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl, flex: 1 },
});
