import { MAX_UPLOAD_BYTES } from '@stoodley/core';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Icon, Mascot, Screen, ScreenHeader, Text, TextField, type IconName } from '@/components';
import { colors, spacing } from '@/theme';

const SUPPORT_URL = process.env.EXPO_PUBLIC_SUPPORT_URL ?? 'mailto:support@stoodley.app';
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? 'https://stoodley.app/privacy';
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL ?? 'https://stoodley.app/terms';

const MB = Math.round(MAX_UPLOAD_BYTES / (1024 * 1024));

const FAQS = [
  {
    id: 'files',
    q: 'What files can I upload?',
    a: `PDFs, PowerPoint, Word docs, photos, audio (m4a, mp3, wav), video (mp4, mov) and YouTube links, up to ${MB} MB each.`,
  },
  {
    id: 'private',
    q: 'Is my material private?',
    a: 'Yes. Your uploads and the study sets made from them are only visible to you. We do not share your material with other students.',
  },
  {
    id: 'graded',
    q: 'How is my written test graded?',
    a: 'Stoodley compares each answer with your course material and marks it against a rubric, then explains what you got right and what to review.',
  },
  {
    id: 'offline',
    q: 'Can I record lectures offline?',
    a: 'Yes. Recording works without a connection. Your lecture is saved on your device and uploaded when you are back online.',
  },
] as const;

const FaqRow = memo(function FaqRow({ id, q, a, open, first, onToggle }: { id: string; q: string; a: string; open: boolean; first: boolean; onToggle: (id: string) => void }) {
  return (
    <View style={[styles.faq, first ? null : styles.border]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => onToggle(id)} style={styles.faqHead}>
        <Text variant="p" weight="700" color={colors.text} style={styles.flex}>
          {q}
        </Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />
      </Pressable>
      {open ? (
        <Text variant="sm" style={styles.answer}>
          {a}
        </Text>
      ) : null}
    </View>
  );
});

const LinkRow = memo(function LinkRow({ icon, label, first, onPress }: { icon: IconName; label: string; first?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={[styles.linkRow, first ? null : styles.border]}>
      <View style={styles.linkIcon}>
        <Icon name={icon} size={19} color={colors.inkViolet} />
      </View>
      <Text variant="pLarge" weight="700" color={colors.text} style={styles.flex}>
        {label}
      </Text>
      <Icon name="chevron-right" size={18} color={colors.placeholder} />
    </Pressable>
  );
});

export function HelpScreen() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(FAQS[0].id);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? FAQS.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)) : FAQS;
  }, [query]);

  const toggle = useCallback((id: string) => setOpen((cur) => (cur === id ? null : id)), []);
  const openPage = useCallback((url: string) => void WebBrowser.openBrowserAsync(url), []);

  return (
    <Screen scroll keyboard gap={14}>
      <ScreenHeader back title="Help & legal" />

      <View style={styles.greeting}>
        <Mascot size={70} />
        <View style={styles.bubble}>
          <Text variant="p" weight="700" color={colors.text}>
            How can I help you today?
          </Text>
        </View>
      </View>

      <TextField pill icon="search" placeholder="Search help articles" value={query} onChangeText={setQuery} returnKeyType="search" autoCorrect={false} />

      {results.length === 0 ? (
        <EmptyState title="No matching articles" message="Try different words, or contact support." mascotSize={0} />
      ) : (
        <Card padding={0} style={styles.faqCard}>
          {results.map((f, i) => (
            <FaqRow key={f.id} id={f.id} q={f.q} a={f.a} open={open === f.id} first={i === 0} onToggle={toggle} />
          ))}
        </Card>
      )}

      <Button label="Contact support" icon="message-circle" onPress={() => void Linking.openURL(SUPPORT_URL)} />

      <Card padding={0} style={styles.faqCard}>
        <LinkRow first icon="shield" label="Privacy policy" onPress={() => openPage(PRIVACY_URL)} />
        <LinkRow icon="file" label="Terms of service" onPress={() => openPage(TERMS_URL)} />
      </Card>

      <Text variant="sm" align="center">{`Stoodley ${Constants.expoConfig?.version ?? '1.0.0'}`}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  greeting: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  bubble: { flex: 1, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomRightRadius: 18, borderBottomLeftRadius: 4, paddingVertical: spacing.md, paddingHorizontal: spacing.s14 },
  faqCard: { paddingLeft: spacing.lg, paddingRight: spacing.lg },
  faq: { paddingVertical: spacing.s14, gap: spacing.s6 },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  answer: { lineHeight: 19 },
  border: { borderTopWidth: 1, borderTopColor: colors.divider },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14, paddingVertical: 13 },
  linkIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.tile, alignItems: 'center', justifyContent: 'center' },
});
