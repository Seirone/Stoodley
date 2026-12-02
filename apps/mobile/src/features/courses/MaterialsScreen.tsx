import type { Material } from '@stoodley/core';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip, EmptyState, ErrorState, IconButton, LoadingState, Screen, ScreenHeader, Text } from '@/components';
import { colors, radius, spacing } from '@/theme';

import { useCourse, useCourseMaterials } from './data';
import { MaterialRow } from './parts';

type Filter = 'all' | 'pdf' | 'slides' | 'audio' | 'video';

const filterKinds: Record<Filter, readonly Material['kind'][] | null> = {
  all: null,
  pdf: ['pdf', 'doc'],
  slides: ['slides'],
  audio: ['audio', 'recording'],
  video: ['video'],
};
const filterLabels: Record<Filter, string> = { all: 'All', pdf: 'PDFs', slides: 'Slides', audio: 'Audio', video: 'Video' };
const filterOrder: Filter[] = ['all', 'pdf', 'slides', 'audio', 'video'];

interface Item {
  material: Material;
  first: boolean;
  last: boolean;
}

const keyExtractor = (i: Item) => i.material.id;

const ItemRow = memo(function ItemRow({ item, onPress }: { item: Item; onPress: (m: Material) => void }) {
  return (
    <View style={[styles.cell, item.first ? styles.cellFirst : null, item.last ? styles.cellLast : null]}>
      <MaterialRow material={item.material} onPress={onPress} divider={!item.last} />
    </View>
  );
});

/** Materials list (#19): filter chips and one row per material, with status. */
export function MaterialsScreen() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const router = useRouter();
  const course = useCourse(courseId);
  const { data, loading, error, refreshing, refresh, reload } = useCourseMaterials(courseId);
  const [filter, setFilter] = useState<Filter>('all');

  const counts = useMemo(() => {
    const out: Record<Filter, number> = { all: 0, pdf: 0, slides: 0, audio: 0, video: 0 };
    for (const m of data ?? []) {
      out.all++;
      for (const f of filterOrder) if (f !== 'all' && filterKinds[f]?.includes(m.kind)) out[f]++;
    }
    return out;
  }, [data]);

  const items = useMemo<Item[]>(() => {
    const kinds = filterKinds[filter];
    const list = (data ?? []).filter((m) => !kinds || kinds.includes(m.kind));
    return list.map((material, i) => ({ material, first: i === 0, last: i === list.length - 1 }));
  }, [data, filter]);

  const openMaterial = useCallback(
    (m: Material) => {
      if (m.kind === 'recording' || m.kind === 'audio') router.push(`/lectures/${m.id}`);
      else if (m.kind === 'video') router.push(`/videos/${m.id}`);
      else router.push(`/material/${m.id}`);
    },
    [router],
  );
  const add = useCallback(() => router.push(`/upload?courseId=${courseId}`), [router, courseId]);
  const renderItem: ListRenderItem<Item> = useCallback(({ item }) => <ItemRow item={item} onPress={openMaterial} />, [openMaterial]);

  return (
    <Screen tabs>
      <ScreenHeader
        back
        center={
          <View style={styles.center}>
            <Text variant="h2Heavy" numberOfLines={1}>
              Materials
            </Text>
            {course.data ? (
              <Text variant="sm" numberOfLines={1}>
                {course.data.name}
              </Text>
            ) : null}
          </View>
        }
        right={<IconButton icon="plus" label="Add material" variant="solid" onPress={add} />}
      />
      {loading ? (
        <LoadingState label="Loading materials" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <View style={styles.bleed}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {filterOrder.map((f) => (
                <FilterChip key={f} id={f} label={`${filterLabels[f]} ${counts[f]}`} selected={filter === f} onSelect={setFilter} />
              ))}
            </ScrollView>
          </View>
          <FlashList
            data={items}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            refreshing={refreshing}
            onRefresh={refresh}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<EmptyState mascotSize={72} title="No materials here" message="Add a PDF, slides, audio or a video to this course." actionLabel="Add material" onAction={add} />}
          />
        </>
      )}
    </Screen>
  );
}

const FilterChip = memo(function FilterChip({ id, label, selected, onSelect }: { id: Filter; label: string; selected: boolean; onSelect: (f: Filter) => void }) {
  const press = useCallback(() => onSelect(id), [onSelect, id]);
  return <Chip label={label} selected={selected} onPress={press} />;
});

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  bleed: { marginRight: -spacing.gutter },
  chips: { gap: spacing.sm, paddingRight: spacing.gutter },
  list: { paddingBottom: spacing.lg },
  cell: { backgroundColor: colors.white, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.cardBorder, paddingHorizontal: spacing.lg },
  cellFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  cellLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
});
