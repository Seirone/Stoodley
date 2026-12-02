import { memo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { colors, layout, radius, shadow, type, spacing } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface TextFieldProps extends TextInputProps {
  /** Label above the field (13px 700). */
  label?: string;
  /** Error message below the field; also turns the border red. */
  error?: string | null;
  /** Leading icon (search, link). */
  icon?: IconName;
  /** Fully rounded (search field) instead of 16px radius. */
  pill?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

/** Labelled text input: 52px tall, 1.5px lavender border, focus ring in Stoodley Purple. */
export function TextField({ label, error, icon, pill = false, containerStyle, onFocus, onBlur, style, ...input }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, containerStyle]}>
      {label ? <Text variant="field">{label}</Text> : null}
      <View style={[styles.shell, pill ? styles.pill : null, focused ? styles.focused : null, error ? styles.errored : null]}>
        {icon ? <Icon name={icon} size={20} color={colors.muted} /> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
        />
      </View>
      {error ? (
        <Text variant="sm" weight="600" color={colors.danger}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export interface OptionCardProps {
  label: string;
  icon?: IconName;
  selected?: boolean;
  /** radio = single choice, checkbox = multi choice. */
  control?: 'radio' | 'checkbox';
  onPress?: () => void;
}

/** Selectable option row for onboarding questions and settings choices. */
export const OptionCard = memo(function OptionCard({ label, icon, selected = false, control = 'radio', onPress }: OptionCardProps) {
  return (
    <Pressable
      accessibilityRole={control === 'radio' ? 'radio' : 'checkbox'}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      style={[styles.option, selected ? styles.optionSelected : null]}>
      {icon ? (
        <View style={[styles.optionIcon, { backgroundColor: selected ? colors.inkViolet : colors.tile }]}>
          <Icon name={icon} size={20} color={selected ? colors.white : colors.link} />
        </View>
      ) : null}
      <Text variant="pLarge" weight="600" color={colors.text} style={styles.optionLabel}>
        {label}
      </Text>
      {control === 'radio' ? (
        <View style={[styles.radio, selected ? styles.radioOn : null]} />
      ) : (
        <View style={[styles.check, selected ? styles.checkOn : null]}>{selected ? <Icon name="check" size={16} color={colors.white} /> : null}</View>
      )}
    </Pressable>
  );
});

export interface SegmentedControlProps<T extends string | number> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** solid = Ink Violet selected with white text (default); tabs = white selected with dark text (Notes tabs). */
  variant?: 'solid' | 'tabs';
}

/** Pill segmented control (daily goal: 15 min / 30 min / 45 min / 1 hr). */
export function SegmentedControl<T extends string | number>({ options, value, onChange, variant = 'solid' }: SegmentedControlProps<T>) {
  const tabs = variant === 'tabs';
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={String(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[styles.segment, tabs ? styles.segmentTab : null, on ? (tabs ? styles.segmentTabOn : styles.segmentOn) : null]}>
            <Text variant="chip" weight="700" color={on ? (tabs ? colors.heading : colors.white) : colors.body} style={tabs ? null : styles.segmentText} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface ToggleProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** 50x30 switch from the design (on = Ink Violet). */
export const Toggle = memo(function Toggle({ value, onValueChange, label, disabled = false }: ToggleProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={[styles.toggle, { backgroundColor: value ? colors.inkViolet : colors.toggleOff }, disabled ? styles.disabled : null]}>
      <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  field: { gap: spacing.s6 },
  shell: {
    height: layout.fieldHeight,
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pill: { borderRadius: radius.pill },
  focused: { borderColor: colors.focus },
  errored: { borderColor: colors.danger },
  input: { ...type.input, flex: 1, color: colors.text, height: '100%', padding: 0 },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.cardBorder, borderRadius: radius.option, paddingVertical: spacing.s14, paddingHorizontal: spacing.lg },
  optionSelected: { borderColor: colors.inkViolet, backgroundColor: colors.surfaceTint, ...shadow.card },
  optionIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  optionLabel: { flex: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.radioBorder },
  radioOn: { borderWidth: 7, borderColor: colors.inkViolet },
  check: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: colors.radioBorder, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.inkViolet, borderColor: colors.inkViolet },
  segmented: { flexDirection: 'row', backgroundColor: colors.segmentBg, borderRadius: radius.pill, padding: spacing.xs, gap: spacing.xs },
  segment: { flex: 1, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.inkViolet },
  segmentTab: { height: 38, paddingHorizontal: spacing.xs },
  segmentTabOn: { backgroundColor: colors.white, shadowColor: colors.text, shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segmentText: { fontSize: 14 },
  toggle: { width: 50, height: 30, borderRadius: radius.pill, justifyContent: 'center' },
  knob: { position: 'absolute', top: 3, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.white },
  knobOn: { right: 3 },
  knobOff: { left: 3 },
  disabled: { opacity: 0.5 },
});
