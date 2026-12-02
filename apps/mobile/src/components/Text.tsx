import { memo } from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { colors, fontFamily, type, type FontWeightKey, type TypeVariant } from '@/theme';

export interface TextProps extends RNTextProps {
  /** Type scale entry from theme.type. Default 'p'. */
  variant?: TypeVariant;
  color?: string;
  /** Override the weight (picks the right Plus Jakarta Sans family). */
  weight?: FontWeightKey;
  align?: 'left' | 'center' | 'right';
}

const defaultColor: Partial<Record<TypeVariant, string>> = {
  h1: colors.heading,
  h1Large: colors.heading,
  h2: colors.text,
  h2Heavy: colors.heading,
  title: colors.heading,
  p: colors.body,
  pLarge: colors.body,
  sm: colors.body,
  lbl: colors.body,
  button: colors.heading,
  buttonSmall: colors.heading,
  chip: colors.heading,
  field: colors.heading,
  input: colors.text,
  tab: colors.muted,
  stat: colors.heading,
};

/** The only text primitive screens should use: design type scale + brand colours. */
export const Text = memo(function Text({ variant = 'p', color, weight, align, style, ...rest }: TextProps) {
  return (
    <RNText
      {...rest}
      style={[
        type[variant],
        { color: color ?? defaultColor[variant] ?? colors.text },
        weight ? { fontFamily: fontFamily(weight) } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
});
