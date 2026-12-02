import { getCourse, listMessages, StoodleyError, type TutorCitation, type TutorMessage } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { Card, Chip, ErrorState, Icon, IconButton, LoadingState, Mascot, Screen, Text, TextField } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/supabase';
import { colors, radius, spacing, type } from '@/theme';

import { removeChat, renameChat, streamTutorReply } from '../api';
import { demoCourseById, demoMessages } from '../demo';
import { RichLine } from '../rich';
import { confirmAction, InlineNote } from '../ui';

type ChatMsg = Pick<TutorMessage, 'id' | 'role' | 'content' | 'citations' | 'status'>;

const SUGGESTIONS = ['Quiz me on this', 'Explain simpler', 'Make flashcards'] as const;
const SIMPLE_PREFIX = "Explain like I'm 12: ";

const Markdown = memo(function Markdown({ text, color }: { text: string; color: string }) {
  const paragraphs = text.split(/\n+/).filter((p) => p.trim().length > 0);
  return (
    <>
      {paragraphs.map((p, i) => (
        <RichLine key={i} text={p} color={color} />
      ))}
    </>
  );
});

interface BubbleProps {
  message: ChatMsg;
  onCitation: (c: TutorCitation) => void;
}

const MessageBubble = memo(function MessageBubble({ message, onCitation }: BubbleProps) {
  // Design caps bubbles at 78% / 86% of the phone width, not of the padded list.
  const { width } = useWindowDimensions();
  if (message.role === 'user') {
    return (
      <View style={[styles.bubble, styles.user, { maxWidth: width * 0.78 }]}>
        <Text variant="p" color={colors.white}>
          {message.content}
        </Text>
      </View>
    );
  }
  const waiting = (message.status === 'pending' || message.status === 'streaming') && message.content.length === 0;
  return (
    <View style={[styles.bubble, styles.assistant, { maxWidth: width * 0.86 }]}>
      {waiting ? <Text variant="p" color={colors.muted}>Thinking…</Text> : <Markdown text={message.content} color={colors.text} />}
      {message.status === 'failed' ? (
        <Text variant="sm" weight="600" color={colors.danger}>
          This reply did not finish. Send your message again.
        </Text>
      ) : null}
      {message.citations.map((c) => (
        <Pressable key={`${c.chunk_id}-${c.material_id}`} accessibilityRole="link" accessibilityLabel={`Open source ${c.label}`} onPress={() => onCitation(c)} style={styles.source}>
          <Icon name="file-text" size={13} color={colors.inkViolet} />
          <Text variant="sm" weight="700" color={colors.inkViolet} style={styles.sourceText}>
            {c.page ? `${c.label} · p. ${c.page}` : c.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
});

const keyOf = (m: ChatMsg) => m.id;

/** 32 · Tutor chat: free-form chat with the course tutor, with cited sources and quick prompts. */
export function TutorChatScreen() {
  const { courseId, threadId, prompt } = useLocalSearchParams<{ courseId: string; threadId: string; prompt?: string }>();
  const router = useRouter();
  const existing = !!threadId && threadId !== 'new';
  const course = useQuery(['course', courseId], (c) => getCourse(c, courseId), { demo: () => demoCourseById(courseId), enabled: !!courseId });
  const history = useQuery(['messages', threadId], (c) => listMessages(c, threadId), { demo: demoMessages, enabled: existing });

  const [live, setLive] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState(prompt ?? '');
  const [simple, setSimple] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState<'closed' | 'open' | 'rename'>('closed');
  const [title, setTitle] = useState('');
  const activeThread = useRef<string | undefined>(existing ? threadId : undefined);
  const seq = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const listRef = useRef<FlatList<ChatMsg>>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const messages = useMemo<ChatMsg[]>(() => [...(history.data ?? []), ...live], [history.data, live]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || sending || !courseId) return;
      const content = simple && !text.startsWith(SIMPLE_PREFIX) ? `${SIMPLE_PREFIX}${text}` : text;
      const n = ++seq.current;
      const botId = `local-a-${n}`;
      setError(null);
      setDraft('');
      setSending(true);
      setLive((l) => [
        ...l,
        { id: `local-u-${n}`, role: 'user', content, citations: [], status: 'complete' },
        { id: botId, role: 'assistant', content: '', citations: [], status: 'pending' },
      ]);
      const patch = (fn: (m: ChatMsg) => ChatMsg) => setLive((l) => l.map((m) => (m.id === botId ? fn(m) : m)));
      abort.current = new AbortController();
      let pending = '';
      let flushTimer: ReturnType<typeof setTimeout> | null = null;
      const flush = () => {
        if (flushTimer !== null) clearTimeout(flushTimer);
        flushTimer = null;
        if (!pending) return;
        const chunk = pending;
        pending = '';
        patch((m) => ({ ...m, content: m.content + chunk, status: 'streaming' }));
      };
      try {
        await streamTutorReply(
          { courseId, threadId: activeThread.current, content },
          {
            onMeta: (meta) => {
              activeThread.current = meta.thread_id;
            },
            onDelta: (t) => {
              pending += t;
              if (flushTimer === null) {
                flushTimer = setTimeout(flush, 50);
              }
            },
            onCitation: (c) => patch((m) => ({ ...m, citations: [...m.citations, c] })),
          },
          abort.current.signal,
        );
        flush();
        patch((m) => ({ ...m, content: m.content.trim(), status: 'complete' }));
      } catch (e) {
        flush();
        if (e instanceof StoodleyError && e.code === 'quota_exceeded') {
          setLive((l) => l.filter((m) => m.id !== botId && m.id !== `local-u-${n}`));
          router.push('/paywall?reason=tutor');
        } else {
          patch((m) => ({ ...m, status: 'failed' }));
          setError(friendlyError(e));
        }
      } finally {
        setSending(false);
      }
    },
    [courseId, sending, simple, router],
  );

  const openSource = useCallback((c: TutorCitation) => router.push(`/material/${c.material_id}`), [router]);

  const doRename = useCallback(async () => {
    const id = activeThread.current;
    if (!id) return;
    try {
      await renameChat(id, title);
      setMenu('closed');
      setNote('Chat renamed.');
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [title]);

  const doDelete = useCallback(() => {
    const id = activeThread.current;
    setMenu('closed');
    if (!id) return;
    confirmAction('Delete this chat?', 'The conversation will be removed from all your devices.', 'Delete', async () => {
      try {
        await removeChat(id);
        router.back();
      } catch (e) {
        setError(friendlyError(e));
      }
    }, true);
  }, [router]);

  const renderItem = useCallback(({ item }: { item: ChatMsg }) => <MessageBubble message={item} onCitation={openSource} />, [openSource]);

  const courseName = course.data?.name ?? 'Your course';

  return (
    <Screen keyboard gap={12}>
      <View style={styles.header}>
        <IconButton icon="chevron-left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        <View style={styles.headerCenter}>
          <Mascot size={36} />
          <View style={styles.headerText}>
            <Text variant="p" weight="700" color={colors.text} numberOfLines={1}>
              Stoodley Tutor
            </Text>
            <Text variant="sm" numberOfLines={1}>
              {courseName}
            </Text>
          </View>
        </View>
        <IconButton icon="more-vertical" label="Chat options" onPress={() => setMenu((m) => (m === 'closed' ? 'open' : 'closed'))} />
      </View>

      {menu === 'open' ? (
        <Card flat padding={6} style={styles.menu}>
          <Pressable accessibilityRole="button" onPress={() => { setTitle(''); setMenu('rename'); }} style={styles.menuRow}>
            <Icon name="edit-2" size={18} color={colors.heading} />
            <Text variant="p" weight="700" color={colors.text}>Rename chat</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={doDelete} style={styles.menuRow}>
            <Icon name="trash-2" size={18} color={colors.danger} />
            <Text variant="p" weight="700" color={colors.danger}>Delete chat</Text>
          </Pressable>
        </Card>
      ) : null}
      {menu === 'rename' ? (
        <Card flat padding={12} style={styles.menu}>
          <TextField label="Chat name" value={title} onChangeText={setTitle} maxLength={120} autoFocus returnKeyType="done" onSubmitEditing={doRename} />
        </Card>
      ) : null}
      {note ? <InlineNote>{note}</InlineNote> : null}

      <View style={styles.list}>
        {existing && history.loading ? (
          <LoadingState label="Loading chat" />
        ) : existing && history.error && messages.length === 0 ? (
          <ErrorState message={history.error} onRetry={history.reload} />
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={keyOf}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Mascot size={96} />
                <Text variant="h2Heavy" align="center">
                  Ask your tutor anything
                </Text>
                <Text variant="p" align="center">
                  {`Answers come from your ${courseName} materials, with sources.`}
                </Text>
              </View>
            }
          />
        )}
      </View>

      {error ? <InlineNote tone="error">{error}</InlineNote> : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.suggestions} contentContainerStyle={styles.suggestionsContent} keyboardShouldPersistTaps="handled">
        {SUGGESTIONS.map((s) => (
          <Chip key={s} label={s} onPress={() => void send(s)} />
        ))}
      </ScrollView>

      <Card padding={10} radius={26} style={styles.composer}>
        <TextInput
          accessibilityLabel="Message the tutor"
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask anything about this course…"
          placeholderTextColor={colors.muted}
          multiline
          maxLength={4000}
          style={styles.input}
        />
        <View style={styles.composerRow}>
          <View style={styles.composerLeft}>
            <IconButton icon="plus" label="Attach" size={36} onPress={() => setNote('Attachments are coming soon.')} />
            <Chip label="Explain like I'm 12" selected={simple} onPress={() => setSimple((v) => !v)} />
          </View>
          <View style={styles.composerLeft}>
            <IconButton icon="mic" label="Voice input" variant="plain" size={36} onPress={() => setNote('Voice input is coming soon.')} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              accessibilityState={{ disabled: sending || draft.trim().length === 0 }}
              disabled={sending || draft.trim().length === 0}
              onPress={() => void send(draft)}
              style={[styles.send, sending || draft.trim().length === 0 ? styles.sendOff : null]}>
              <Icon name="send" size={18} color={colors.white} />
            </Pressable>
          </View>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  headerCenter: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  headerText: { flexShrink: 1 },
  menu: { gap: spacing.xxs },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10, paddingVertical: spacing.s10, paddingHorizontal: spacing.s10 },
  list: { flex: 1 },
  listContent: { gap: spacing.s10, paddingBottom: spacing.sm, flexGrow: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.s10, paddingHorizontal: spacing.xl },
  bubble: { paddingVertical: spacing.md, paddingHorizontal: spacing.s14, gap: spacing.sm },
  user: { alignSelf: 'flex-end', backgroundColor: colors.inkViolet, borderRadius: 22, borderBottomRightRadius: 6 },
  assistant: { alignSelf: 'flex-start', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 22, borderBottomLeftRadius: 6 },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6, alignSelf: 'flex-start', backgroundColor: colors.tile, borderRadius: radius.pill, paddingVertical: spacing.xs, paddingHorizontal: spacing.s10 },
  sourceText: { fontSize: 11, lineHeight: 14 },
  suggestions: { flexGrow: 0, marginHorizontal: -spacing.gutter },
  suggestionsContent: { gap: spacing.sm, paddingHorizontal: spacing.gutter },
  composer: { gap: spacing.s10, paddingLeft: spacing.lg },
  input: { ...type.p, color: colors.text, maxHeight: 110, padding: 0, minHeight: 22 },
  composerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  composerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.45 },
});
