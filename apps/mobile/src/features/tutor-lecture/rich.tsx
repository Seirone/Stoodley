import { memo } from 'react';
import { StyleSheet } from 'react-native';

import { Text, type TextProps } from '@/components';

interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
}

/** Splits `**bold**` and `*italic*` markers into styled runs. */
export function inlineRuns(text: string): Run[] {
  const runs: Run[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), bold: false, italic: false });
    runs.push({ text: m[1] ?? m[2] ?? '', bold: m[1] !== undefined, italic: m[2] !== undefined });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), bold: false, italic: false });
  return runs;
}

/** One line of text with inline **bold** and *italic*. */
export const RichLine = memo(function RichLine({ text, variant = 'p', color, style, ...rest }: TextProps & { text: string }) {
  // nested runs carry their own variant, so repeat the size from the outer style or it is overridden
  const { fontSize, lineHeight } = StyleSheet.flatten(style) ?? {};
  const size = { fontSize, lineHeight };
  return (
    <Text variant={variant} color={color} style={style} {...rest}>
      {inlineRuns(text).map((r, i) => (
        <Text key={i} variant={variant} color={color} weight={r.bold ? '800' : undefined} style={[size, r.italic ? styles.italic : null]}>
          {r.text}
        </Text>
      ))}
    </Text>
  );
});

const styles = StyleSheet.create({ italic: { fontStyle: 'italic' } });
