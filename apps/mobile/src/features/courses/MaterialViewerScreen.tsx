import { materialSignedUrl } from '@stoodley/core';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { openBrowserAsync } from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, EmptyState, ErrorState, Icon, IconButton, LoadingState, Screen, ScreenHeader, Text, type IconName } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';
import { accents, colors, radius, shadow, type, spacing } from '@/theme';

import { useCourse, useMaterial } from './data';
import { formatDuration } from './format';

const serif = Platform.select({ ios: 'Georgia', default: 'serif' });

/** Renders **bold** and ==highlight== inline markup. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*|==.+?==)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <Text key={i} variant="sm" style={styles.bold}>{part.slice(2, -2)}</Text>;
    if (part.startsWith('==') && part.endsWith('==') && part.length > 4) return <Text key={i} variant="sm" style={styles.highlight}>{part.slice(2, -2)}</Text>;
    return part;
  });
}

const Paragraph = memo(function Paragraph({ text }: { text: string }) {
  return (
    <Text variant="sm" color={colors.text} style={styles.paragraph}>
      {renderInline(text)}
    </Text>
  );
});

const keyExtractor = (p: string, i: number) => `${i}-${p.length}`;
const renderParagraph: ListRenderItem<string> = ({ item }) => <Paragraph text={item} />;

async function fileUrl(id: string): Promise<string> {
  if (isDemo) return demoResolve('https://example.com/demo.pdf');
  return materialSignedUrl(client, id);
}

const ActionButton = memo(function ActionButton({ icon, label, primary = false, onPress }: { icon: IconName; label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.action, primary ? styles.actionPrimary : null]}>
      <Icon name={icon} size={20} color={primary ? colors.white : colors.heading} />
      <Text variant="sm" weight="700" color={primary ? colors.white : colors.heading} style={styles.actionLabel}>
        {label}
      </Text>
    </Pressable>
  );
});

/** Material viewer (#20): the extracted text as a page, with Summarize / Flashcards / Quiz / Ask Tutor. */
export function MaterialViewerScreen() {
  const { materialId } = useLocalSearchParams<{ materialId: string }>();
  const router = useRouter();
  const material = useMaterial(materialId);
  const m = material.data;
  const course = useCourse(m?.course_id ?? '', Boolean(m));
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const openFile = useMutation(async () => {
    await openBrowserAsync(await fileUrl(materialId));
  });

  const paragraphs = useMemo(() => {
    if (!m) return [];
    const base = m.text_content?.trim() ? m.text_content.split(/\n{2,}/) : (m.transcript ?? []).map((s) => s.text);
    const q = query.trim().toLowerCase();
    return q ? base.filter((p) => p.toLowerCase().includes(q)) : base;
  }, [m, query]);

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/courses')), [router]);
  const toggleSearch = useCallback(() => {
    setSearching((s) => !s);
    setQuery('');
  }, []);
  const go = useCallback(
    (path: string) => {
      if (m) router.push(`${path}${path.includes('?') ? '&' : '?'}courseId=${m.course_id}&materialId=${m.id}`);
    },
    [router, m],
  );
  const summarize = useCallback(() => go('/generate?kind=notes'), [go]);
  const flashcards = useCallback(() => go('/generate?kind=flashcards'), [go]);
  const quiz = useCallback(() => go('/quiz/new'), [go]);
  const tutor = useCallback(() => {
    if (m) router.push(`/tutor/${m.course_id}/chat/new?materialId=${m.id}`);
  }, [router, m]);
  const open = useCallback(() => void openFile.run(), [openFile]);

  const header = (
    <ScreenHeader
      back
      onBack={goBack}
      center={
        <View style={styles.titleBlock}>
          <Text variant="h2Heavy" numberOfLines={1} align="center" style={styles.viewerTitle}>
            {m?.title ?? 'Material'}
          </Text>
          {m ? (
            <Text variant="sm" numberOfLines={1} align="center">
              {m.page_count ? `${m.page_count} pages` : m.duration_seconds ? formatDuration(m.duration_seconds) : m.kind}
            </Text>
          ) : null}
        </View>
      }
      right={<IconButton icon="search" label="Search in document" onPress={toggleSearch} />}
    />
  );

  if (material.loading) {
    return (
      <Screen background="none" contentStyle={styles.screen}>
        {header}
        <LoadingState label="Loading material" />
      </Screen>
    );
  }
  if (!m) {
    return (
      <Screen background="none" contentStyle={styles.screen}>
        {header}
        <ErrorState message={material.error ?? 'Material not found.'} onRetry={material.reload} />
      </Screen>
    );
  }

  const kicker = [course.data?.code ?? course.data?.name, m.kind].filter(Boolean).join(' · ').toUpperCase();
  const pending = m.status !== 'ready';

  return (
    <Screen background="none" gap={12} contentStyle={styles.screen}>
      {header}
      {searching ? (
        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="Search in document" placeholderTextColor={colors.muted} style={styles.searchInput} accessibilityLabel="Search in document" />
        </View>
      ) : null}
      <View style={styles.page}>
        <FlashList
          data={paragraphs}
          renderItem={renderParagraph}
          keyExtractor={keyExtractor}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.pageContent}
          ListHeaderComponent={
            <View style={styles.pageHead}>
              <Text variant="sm" weight="700" color={colors.muted} style={styles.kicker}>
                {kicker}
              </Text>
              <Text variant="h2" color={colors.text} style={styles.sectionTitle}>
                {m.title}
              </Text>
            </View>
          }
          ListEmptyComponent={
            query.trim() ? (
              <Text variant="sm">No matches for that search.</Text>
            ) : (
              <EmptyState
                mascotSize={0}
                title={pending ? 'Still processing' : 'No text to show'}
                message={pending ? `We are reading this file (${Math.round(m.progress)}%). Check back in a moment.` : 'Open the original file to read it.'}
                actionLabel={m.storage_path || isDemo ? 'Open original file' : undefined}
                onAction={open}
              />
            )
          }
        />
      </View>
      {openFile.error ? (
        <Text variant="sm" weight="600" color={colors.danger}>
          {openFile.error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <ActionButton icon="list" label="Summarize" onPress={summarize} />
        <ActionButton icon="cards" label="Flashcards" onPress={flashcards} />
        <ActionButton icon="help-circle" label="Quiz" onPress={quiz} />
        <ActionButton icon="message-square" label="Ask Tutor" primary onPress={tutor} />
      </View>
      {m.storage_path && paragraphs.length > 0 ? <Button label="Open original file" variant="ghost" size="sm" onPress={open} loading={openFile.loading} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.segmentBg },
  titleBlock: { alignItems: 'center', minWidth: 0 },
  viewerTitle: { fontSize: 15, lineHeight: 20 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 44, paddingHorizontal: spacing.s14, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.border },
  searchInput: { ...type.input, flex: 1, color: colors.text, padding: 0, height: '100%' },
  page: { flex: 1, backgroundColor: colors.white, borderRadius: 10, overflow: 'hidden', ...shadow.card },
  pageContent: { paddingVertical: 22, paddingHorizontal: spacing.gutter },
  pageHead: { gap: spacing.s10, paddingBottom: spacing.s10 },
  kicker: { fontSize: 11, lineHeight: 14 },
  sectionTitle: { fontFamily: serif, fontWeight: '700', fontSize: 20, lineHeight: 26 },
  paragraph: { fontFamily: serif, fontSize: 12, lineHeight: 19, paddingBottom: spacing.s10 },
  bold: { fontFamily: serif, fontWeight: '700', fontSize: 12, lineHeight: 19, color: colors.text },
  highlight: { fontFamily: serif, fontSize: 12, lineHeight: 19, color: colors.text, backgroundColor: accents.amber.bg },
  actions: { flexDirection: 'row', gap: spacing.xs, padding: spacing.s10, borderRadius: 26, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, ...shadow.card },
  action: { flex: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.s6, borderRadius: 18 },
  actionPrimary: { backgroundColor: colors.inkViolet },
  actionLabel: { fontSize: 11, lineHeight: 14 },
});
