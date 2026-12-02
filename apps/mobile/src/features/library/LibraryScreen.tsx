import { listStudySets, type DbStudySetKind, type StudySetOverview } from '@stoodley/core';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, EmptyState, ErrorState, Icon, IconButton, LoadingState, Pill, ScreenHeader, Screen, Text, TextField } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { accents, colors, radius, spacing } from '@/theme';

import { demoLibrary } from './demo';
import { itemRoute, itemSubtitle, KIND_META } from './format';

type Filter = 'all' | DbStudySetKind;
const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'notes', label: 'Notes' },
  { key: 'flashcards', label: 'Flashcards' },
  { key: 'quiz', label: 'Quizzes' },
  { key: 'written_test', label: 'Tests' },
  { key: 'podcast', label: 'Podcasts' },
];

type Sort = 'recent' | 'title';

const LibraryRow = memo(function LibraryRow({ item, onOpen }: { item: StudySetOverview; onOpen: (item: StudySetOverview) => void }) {
  const meta = KIND_META[item.kind];
  const a = accents[meta.accent];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${meta.label}`}
      onPress={() => onOpen(item)}
      style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}>
      <View style={[styles.tile, { backgroundColor: a.bg }]}>
        <Icon name={meta.icon} size={22} color={a.fg} />
      </View>
      <View style={styles.rowText}>
        <Text variant="title" color={colors.text} numberOfLines={2} style={styles.rowTitle}>
          {item.title}
        </Text>
        <Text variant="sm" numberOfLines={1}>
          {itemSubtitle(item)}
        </Text>
      </View>
      <View style={styles.pillWrap}>
        <Pill label={meta.label} tone={meta.accent} />
      </View>
    </Pressable>
  );
});

const Separator = () => <View style={styles.separator} />;

export function LibraryScreen() {
  const router = useRouter();
  const { data, loading, error, reload, refresh, refreshing } = useQuery(['library'], (c) => listStudySets(c), { demo: demoLibrary });
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('recent');
  const [search, setSearch] = useState('');

  const items = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const list = data.filter((s) => (filter === 'all' || s.kind === filter) && (!q || s.title.toLowerCase().includes(q) || s.course_name.toLowerCase().includes(q)));
    if (sort === 'title') return list.slice().sort((x, y) => x.title.localeCompare(y.title));
    return list;
  }, [data, filter, search, sort]);

  const open = useCallback((item: StudySetOverview) => router.push(itemRoute(item) as never), [router]);
  const toggleSort = useCallback(() => setSort((s) => (s === 'recent' ? 'title' : 'recent')), []);
  const renderItem = useCallback(({ item }: { item: StudySetOverview }) => <LibraryRow item={item} onOpen={open} />, [open]);

  let body;
  if (loading) body = <LoadingState label="Loading your library" />;
  else if (error && !data) body = <ErrorState message={error} onRetry={reload} />;
  else if (data && data.length === 0)
    body = <EmptyState title="Your library is empty" message="Upload notes or a lecture and Stoodley will make study sets for you." actionLabel="Create something" onAction={() => router.push('/create')} />;
  else if (items.length === 0) body = <EmptyState mascotSize={0} title="No matches" message="Try a different search or filter." />;
  else
    body = (
      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={(s) => s.id}
        ItemSeparatorComponent={Separator}
        showsVerticalScrollIndicator={false}
        onRefresh={refresh}
        refreshing={refreshing}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
      />
    );

  return (
    <Screen tabs>
      <ScreenHeader large title="Library" right={<IconButton icon="sliders" label="Sort and filter" onPress={toggleSort} />} />
      <TextField pill icon="search" value={search} onChangeText={setSearch} placeholder={`Search ${data?.length ?? 0} study items`} returnKeyType="search" autoCorrect={false} accessibilityLabel="Search study items" />
      <View style={styles.chipsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => (
            <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </ScrollView>
      </View>
      <View style={styles.sectionRow}>
        <Text variant="lbl">{sort === 'recent' ? 'Recent' : 'A to Z'}</Text>
        <Text variant="sm" weight="700" onPress={() => router.push('/courses')} accessibilityRole="link">
          All courses
        </Text>
      </View>
      <View style={styles.list}>{body}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipsWrap: { marginHorizontal: -spacing.gutter },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.gutter },
  pillWrap: { alignSelf: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { flex: 1, marginHorizontal: -spacing.gutter },
  listContent: { paddingHorizontal: spacing.gutter, paddingBottom: spacing.lg },
  separator: { height: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20 },
  pressed: { opacity: 0.9 },
  tile: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: spacing.xxs },
  rowTitle: { fontSize: 14 },
});
