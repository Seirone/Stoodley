import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentProps, ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Fonts, Radius, Spacing } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/* ---------- Layout ---------- */

export function Screen({ children, inset = true }: { children: ReactNode; inset?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.screenContent, { paddingTop: inset ? insets.top + Spacing.lg : Spacing.lg }]}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Row({ children, gap = Spacing.sm, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/* ---------- Text ---------- */

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';
export function T({ variant = 'body', muted, color, style, ...rest }: TextProps & { variant?: Variant; muted?: boolean; color?: string }) {
  return <Text {...rest} style={[textStyles[variant], muted && { color: Colors.textMuted }, color ? { color } : null, style]} />;
}

/* ---------- Surfaces ---------- */

export function Card({ children, style, onPress, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; tint?: string }) {
  const body = <View style={[styles.card, tint ? { backgroundColor: tint, borderColor: 'transparent' } : null, style]}>{children}</View>;
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }}>
      {body}
    </Pressable>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: Spacing.xl, marginBottom: Spacing.sm }}>
      <T variant="heading">{title}</T>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <T variant="label" color={Colors.primary}>{action}</T>
        </Pressable>
      ) : null}
    </Row>
  );
}

/* ---------- Controls ---------- */

export function Button({
  title, onPress, icon, variant = 'primary', disabled, style,
}: {
  title: string; onPress?: () => void; icon?: IconName; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const v = buttonVariants[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: v.bg, borderColor: v.border }, pressed && { opacity: 0.85 }, disabled && { opacity: 0.45 }, style]}>
      {icon ? <Ionicons name={icon} size={18} color={v.fg} /> : null}
      <Text style={[styles.buttonText, { color: v.fg }]}>{title}</Text>
    </Pressable>
  );
}

const buttonVariants = {
  primary: { bg: Colors.primary, fg: '#fff', border: Colors.ink },
  secondary: { bg: Colors.primarySoft, fg: Colors.primary, border: 'transparent' },
  ghost: { bg: 'transparent', fg: Colors.primary, border: Colors.border },
  danger: { bg: Colors.dangerSoft, fg: Colors.danger, border: 'transparent' },
};

export function Chips<V extends string>({ options, value, onChange, colorFor }: { options: readonly V[]; value: V; onChange: (v: V) => void; colorFor?: (v: V) => string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
      {options.map((o) => {
        const active = o === value;
        const c = colorFor?.(o) ?? Colors.primary;
        return (
          <Pressable key={o} onPress={() => onChange(o)} style={[styles.chip, active && { backgroundColor: c, borderColor: c }]}>
            <Text style={[styles.chipText, active && { color: '#fff' }]}>{o}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: Spacing.xs, marginBottom: Spacing.lg }}>
      <T variant="label">{label}</T>
      <TextInput placeholderTextColor={Colors.textMuted} {...props} style={[styles.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }]} />
    </View>
  );
}

/* ---------- Bits ---------- */

export function Pill({ text, color = Colors.primary, bg, icon }: { text: string; color?: string; bg?: string; icon?: IconName }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg ?? color + '1F' }]}>
      {icon ? <Ionicons name={icon} size={12} color={color} /> : null}
      <Text style={[styles.pillText, { color }]}>{text}</Text>
    </View>
  );
}

export function ProgressBar({ value, color = Colors.primary, height = 10 }: { value: number; color?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View style={[styles.track, { height, borderRadius: height }]}>
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

export function IconBubble({ name, color = Colors.primary, size = 40 }: { name: IconName; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.5} color={color} />
    </View>
  );
}

export function Avatar({ name, size = 40, color = Colors.primary }: { name: string; size?: number; color?: string }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.38, fontFamily: Fonts.rounded }}>{initials}</Text>
    </View>
  );
}

export function Empty({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ alignItems: 'center', padding: Spacing.xl, gap: Spacing.sm }}>
      <Ionicons name={icon} size={32} color={Colors.primaryLight} />
      <T muted style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

export { Ionicons };

/* ---------- Styles ---------- */

const textStyles = StyleSheet.create({
  display: { fontSize: 30, fontWeight: '900', color: Colors.text, fontFamily: Fonts.rounded, letterSpacing: -0.5 },
  title: { fontSize: 24, fontWeight: '800', color: Colors.text, fontFamily: Fonts.rounded },
  heading: { fontSize: 18, fontWeight: '800', color: Colors.text, fontFamily: Fonts.rounded },
  body: { fontSize: 15, color: Colors.text, lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '700', color: Colors.text },
  caption: { fontSize: 12, color: Colors.textMuted },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  screenContent: { paddingHorizontal: Spacing.lg, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' },
  card: {
    backgroundColor: Colors.card, borderRadius: Radius.md, padding: Spacing.lg,
    borderWidth: 1, borderColor: Colors.border,
  },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
    paddingVertical: 14, paddingHorizontal: Spacing.xl, borderRadius: Radius.pill, borderWidth: 2,
  },
  buttonText: { fontSize: 16, fontWeight: '800', fontFamily: Fonts.rounded },
  chip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: Radius.pill,
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
  },
  chipText: { fontSize: 14, fontWeight: '700', color: Colors.text },
  input: {
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md, paddingVertical: 12, fontSize: 16, color: Colors.text,
  },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 8, borderRadius: Radius.pill },
  pillText: { fontSize: 12, fontWeight: '700' },
  track: { backgroundColor: Colors.primarySoft, overflow: 'hidden', width: '100%' },
});
