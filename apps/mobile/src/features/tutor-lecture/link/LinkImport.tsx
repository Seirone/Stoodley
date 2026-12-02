import { classifyLink, type LinkClassification } from '@stoodley/core';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Icon, TextField } from '@/components';
import { colors, spacing } from '@/theme';

import { addLink, linkErrorMessage } from '../api';
import { InlineNote, SectionLabel } from '../ui';

interface Props {
  courseId: string;
  courseName: string;
}

function describe(link: Extract<LinkClassification, { ok: true }>): string {
  if (link.type === 'youtube') return 'YouTube video detected. Stoodley reads its captions to make notes.';
  return link.kind === 'audio' ? 'Audio file link detected.' : 'Video file link detected.';
}

/**
 * "Or paste a link": classifies the URL on every keystroke (classifyLink) and adds it to the chosen course with
 * addLinkMaterial. On success it opens the material, whose screen shows the processing and failure states.
 */
export function LinkImport({ courseId, courseName }: Props) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = url.trim();
  const link = useMemo(() => (trimmed ? classifyLink(trimmed) : null), [trimmed]);

  const onChange = useCallback((v: string) => {
    setUrl(v);
    setError(null);
  }, []);

  const submit = useCallback(async () => {
    if (!link?.ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const added = await addLink({ courseId, url: trimmed });
      router.replace(added.kind === 'audio' ? `/lectures/${added.materialId}` : `/videos/${added.materialId}`);
    } catch (e) {
      const quota = (e as { quota?: { metric?: string } }).quota;
      if (quota?.metric) router.push(`/paywall?reason=${quota.metric}`);
      setError(linkErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [link, busy, courseId, trimmed, router]);

  return (
    <View style={styles.wrap}>
      <SectionLabel>Or paste a link</SectionLabel>
      <TextField
        icon="link"
        value={url}
        onChangeText={onChange}
        placeholder="youtube.com/watch?v=… or a link to an .mp3 / .mp4"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        inputMode="url"
        returnKeyType="go"
        onSubmitEditing={submit}
        maxLength={2048}
        accessibilityLabel="Video or audio link"
        error={link && !link.ok ? link.message : null}
      />
      {link?.ok ? (
        <View style={styles.detected}>
          <Icon name="check-circle" size={16} color={colors.success} />
          <View style={styles.detectedText}>
            <InlineNote>{describe(link)}</InlineNote>
          </View>
        </View>
      ) : null}
      {error ? <InlineNote tone="error">{error}</InlineNote> : null}
      <Button label={`Add link · ${courseName}`} variant="secondary" icon="link" onPress={submit} loading={busy} disabled={!link?.ok} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  detected: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detectedText: { flex: 1 },
});
