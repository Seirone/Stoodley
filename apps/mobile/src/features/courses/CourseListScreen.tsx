import type { CourseOverview } from '@stoodley/core';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, EmptyState, ErrorState, IconButton, LoadingState, Screen, ScreenHeader, TextField } from '@/components';
import { spacing } from '@/theme';

import { useCourses } from './data';
import { CourseCard } from './parts';

const keyExtractor = (c: CourseOverview) => c.id;

/** Courses tab (#16): search, Active / Archived filter, one card per course. */
export function CourseListScreen() {
  const router = useRouter();
  const { data, loading, error, refreshing, refresh, reload } = useCourses();
  const [archived, setArchived] = useState(false);
  const [query, setQuery] = useState('');

  const { active, archivedList } = useMemo(() => {
    const all = data ?? [];
    return { active: all.filter((c) => !c.is_archived), archivedList: all.filter((c) => c.is_archived) };
  }, [data]);

  const activeLabel = useMemo(() => {
    const terms = new Set(active.map((c) => c.term).filter(Boolean));
    return terms.size === 1 ? [...terms][0]! : 'Active';
  }, [active]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const source = archived ? archivedList : active;
    if (!q) return source;
    return source.filter((c) => `${c.name} ${c.code ?? ''} ${c.instructor ?? ''}`.toLowerCase().includes(q));
  }, [archived, archivedList, active, query]);

  const openCourse = useCallback((id: string) => router.push(`/courses/${id}`), [router]);
  const addCourse = useCallback(() => router.push('/course/new'), [router]);
  const showActive = useCallback(() => setArchived(false), []);
  const showArchived = useCallback(() => setArchived(true), []);

  const renderItem: ListRenderItem<CourseOverview> = useCallback(({ item }) => <CourseCard course={item} onPress={openCourse} />, [openCourse]);

  return (
    <Screen tabs>
      <ScreenHeader large title="Courses" right={<IconButton icon="plus" label="Add course" variant="solid" onPress={addCourse} />} />
      {loading ? (
        <LoadingState label="Loading courses" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <TextField pill icon="search" placeholder="Search courses" value={query} onChangeText={setQuery} returnKeyType="search" autoCorrect={false} />
          <View style={styles.chips}>
            <Chip label={`${activeLabel} · ${active.length}`} selected={!archived} onPress={showActive} />
            <Chip label={`Archived · ${archivedList.length}`} selected={archived} onPress={showArchived} />
          </View>
          <FlashList
            data={visible}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            refreshing={refreshing}
            onRefresh={refresh}
            showsVerticalScrollIndicator={false}
            ItemSeparatorComponent={Separator}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              query.trim() ? (
                <EmptyState mascotSize={72} title="No matches" message="Try a different name or code." />
              ) : archived ? (
                <EmptyState mascotSize={72} title="Nothing archived" message="Courses you archive will show up here." />
              ) : (
                <EmptyState title="Add your first course" message="Create a course, then add materials to build study sets." actionLabel="Add course" onAction={addCourse} />
              )
            }
          />
        </>
      )}
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: spacing.sm },
  list: { paddingBottom: spacing.lg },
  separator: { height: spacing.screenGap },
});
