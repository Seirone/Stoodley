import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon, Text, type IconName } from '@/components';
import { accents, colors, radius, type AccentName } from '@/theme';

/** Design `.ck`: 22px round check (done) or empty ring (pending). */
export const CheckMark = memo(function CheckMark({ checked, size = 22 }: { checked: boolean; size?: number }) {
  return (
    <View style={[styles.check, { width: size, height: size }, checked ? styles.checkOn : styles.checkOff]}>
      {checked ? <Icon name="check" size={Math.round(size * 0.64)} color={colors.white} /> : null}
    </View>
  );
});

/** Design `.tile`: 44px rounded-square icon well. */
export const IconTile = memo(function IconTile({ icon, accent, size = 44, children }: { icon?: IconName; accent: AccentName; size?: number; children?: ReactNode }) {
  const a = accents[accent];
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size === 44 ? 16 : 12, backgroundColor: a.bg }]}>
      {children ?? (icon ? <Icon name={icon} size={22} color={a.fg} /> : null)}
    </View>
  );
});

/** Extension tile of the file rows ("PDF"). */
export const ExtTile = memo(function ExtTile({ label, accent }: { label: string; accent: AccentName }) {
  const a = accents[accent];
  return (
    <View style={[styles.tile, { width: 38, height: 38, borderRadius: 12, backgroundColor: a.bg }]}>
      <Text variant="sm" weight="800" color={a.fg} style={styles.ext}>
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  check: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.inkViolet },
  checkOff: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.radioBorder },
  tile: { alignItems: 'center', justifyContent: 'center' },
  ext: { fontSize: 10, lineHeight: 12 },
});
