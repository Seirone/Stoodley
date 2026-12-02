import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';

import { Button, Card, ErrorState, IconButton, LoadingState, Mascot, Screen, ScreenHeader, SegmentedControl, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { colors, radius, spacing } from '@/theme';

import { loadNotes } from './actions';
import { demoNotes, type NotesData } from './demo';

type Tab = 'summary' | 'terms' | 'sections';
const TABS = [
  { value: 'summary', label: 'Summary' },
  { value: 'terms', label: 'Key terms' },
  { value: 'sections', label: 'Sections' },
] as const;

const Bullet = memo(function Bullet({ text }: { text: string }) {
  return (
    <View style={styles.bul}>
      <View style={styles.dot} />
      <Text variant="p" color={colors.textSoft} style={styles.bulText}>
        {text}
      </Text>
    </View>
  );
});

const TermCard = memo(function TermCard({ term, definition, wide = false }: { term: string; definition: string; wide?: boolean }) {
  return (
    <View style={[styles.kt, wide ? styles.ktWide : null]}>
      <Text variant="title" color={colors.text} style={styles.ktTerm}>
        {term}
      </Text>
      <Text variant="sm">{definition}</Text>
    </View>
  );
});

function SummaryTab({ data, onAllTerms }: { data: NotesData; onAllTerms: () => void }) {
  const { content } = data;
  const terms = content.key_terms;
  return (
    <>
      <Card background={colors.surfaceSoft} borderColor={colors.lavenderBorder} flat style={styles.summary}>
        <View style={styles.summaryHead}>
          <Mascot size={30} />
          <Text variant="title" color={colors.text} style={styles.small14}>
            In short
          </Text>
        </View>
        <Text variant="p">{content.summary}</Text>
      </Card>
      {content.key_points.length > 0 ? (
        <View style={styles.block}>
          <Text variant="lbl">Key points</Text>
          {content.key_points.map((p) => (
            <Bullet key={p} text={p} />
          ))}
        </View>
      ) : null}
      {terms.length > 0 ? (
        <View style={styles.block}>
          <View style={styles.sectionRow}>
            <Text variant="lbl">Key terms</Text>
            <Text variant="field" weight="700" color={colors.link} onPress={onAllTerms} accessibilityRole="link">
              {`All ${terms.length}`}
            </Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hBleed} contentContainerStyle={styles.hRow}>
            {terms.slice(0, 6).map((t) => (
              <TermCard key={t.term} term={t.term} definition={t.definition} />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </>
  );
}

function TermsTab({ data }: { data: NotesData }) {
  if (data.content.key_terms.length === 0) return <Text variant="p">No key terms yet.</Text>;
  return (
    <View style={styles.termList}>
      {data.content.key_terms.map((t) => (
        <TermCard key={t.term} term={t.term} definition={t.definition} wide />
      ))}
    </View>
  );
}

function SectionsTab({ data }: { data: NotesData }) {
  if (data.content.sections.length === 0) return <Text variant="p">No sections yet.</Text>;
  return (
    <View style={styles.termList}>
      {data.content.sections.map((s) => (
        <Card key={s.title} flat style={styles.section}>
          <Text variant="title" color={colors.text}>
            {s.title}
          </Text>
          <Text variant="p">{s.body}</Text>
          {s.page != null ? (
            <Text variant="sm" weight="700" color={colors.link}>
              {`Page ${s.page}`}
            </Text>
          ) : null}
          {s.exam_hint ? (
            <Text variant="sm" weight="700" color={colors.muted}>
              {`Exam tip: ${s.exam_hint}`}
            </Text>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

export function NotesScreen() {
  const { studySetId } = useLocalSearchParams<{ studySetId: string }>();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('summary');
  const { data, loading, error, reload } = useQuery(['notes', studySetId], (c) => loadNotes(c, studySetId), { demo: demoNotes, enabled: !!studySetId });

  const share = useCallback(() => {
    if (!data) return;
    void Share.share({ title: data.set.title, message: `${data.set.title}\n\n${data.content.summary}` }).catch(() => undefined);
  }, [data]);
  const showTerms = useCallback(() => setTab('terms'), []);

  const header = (
    <ScreenHeader
      back
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
      right={
        <View style={styles.topRight}>
          <IconButton icon="headphones" label="Listen as podcast" onPress={() => router.push(`/podcasts/new?studySetId=${studySetId}` as never)} />
          <IconButton icon="share" label="Share" onPress={share} />
        </View>
      }
    />
  );

  if (loading || !data) {
    return (
      <Screen>
        {header}
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState label="Loading notes" />}
      </Screen>
    );
  }

  const source = [data.courseName, data.sourceTitle ? `from ${data.sourceTitle}` : null].filter(Boolean).join(' · ');
  const footer = (
    <View style={styles.actions}>
      <Button size="md" variant="secondary" label="Make flashcards" style={styles.action} fullWidth={false} onPress={() => router.push(`/generate?courseId=${data.set.course_id}&studySetId=${data.set.id}&output=flashcards` as never)} />
      <Button size="md" label="Quiz me" style={styles.action} fullWidth={false} onPress={() => router.push(`/quiz/new?studySetId=${data.set.id}` as never)} />
    </View>
  );

  return (
    <Screen scroll gap={14} footer={footer}>
      {header}
      <View>
        <Text variant="sm" weight="700">
          {source}
        </Text>
        <Text variant="h1" style={styles.title}>
          {data.set.title}
        </Text>
      </View>
      <SegmentedControl variant="tabs" options={TABS} value={tab} onChange={setTab} />
      {tab === 'summary' ? <SummaryTab data={data} onAllTerms={showTerms} /> : tab === 'terms' ? <TermsTab data={data} /> : <SectionsTab data={data} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRight: { flexDirection: 'row', gap: spacing.sm },
  title: { fontSize: 26, lineHeight: 31, marginTop: spacing.xs },
  summary: { gap: spacing.s10 },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  small14: { fontSize: 14 },
  block: { gap: spacing.s10 },
  bul: { flexDirection: 'row', gap: spacing.s10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.focus, marginTop: 7 },
  bulText: { flex: 1, lineHeight: 21 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hBleed: { marginHorizontal: -spacing.gutter },
  hRow: { gap: spacing.s10, paddingHorizontal: spacing.gutter, alignItems: 'stretch' },
  kt: { width: 150, backgroundColor: colors.surfaceSoft, borderRadius: 18, padding: spacing.md, gap: spacing.xs },
  ktWide: { width: '100%' },
  ktTerm: { fontSize: 14, color: colors.text },
  termList: { gap: spacing.s10 },
  section: { gap: spacing.s6, borderRadius: radius.md },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1, height: 48 },
});
