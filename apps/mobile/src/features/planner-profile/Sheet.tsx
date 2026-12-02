import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, OptionCard, Text } from '@/components';
import { colors, radius, spacing } from '@/theme';

export interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom sheet over a scrim, used for pickers and the add-session form. */
export function Sheet({ visible, title, onClose, children }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        <View style={styles.head}>
          <Text variant="h2Heavy">{title}</Text>
          <IconButton icon="x" label="Close" variant="plain" onPress={onClose} />
        </View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

export interface PickerSheetProps<T extends string | number> {
  visible: boolean;
  title: string;
  options: readonly { value: T; label: string }[];
  value: T | null | undefined;
  onSelect: (value: T) => void;
  onClose: () => void;
}

/** Single-choice picker built from OptionCard rows. */
export function PickerSheet<T extends string | number>({ visible, title, options, value, onSelect, onClose }: PickerSheetProps<T>) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {options.map((o) => (
        <OptionCard
          key={String(o.value)}
          label={o.label}
          selected={o.value === value}
          onPress={() => {
            onSelect(o.value);
            onClose();
          }}
        />
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { maxHeight: '85%', backgroundColor: colors.white, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: spacing.gutter, paddingTop: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  body: { gap: spacing.s10, paddingBottom: spacing.md },
});
