import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Icon, PageDots, Screen, Text, Wordmark } from '@/components';
import { Headline } from '@/features/signup/parts';
import { SlideCountdown, SlideModes, SlideSources } from '@/features/signup/WelcomeSlides';
import { markWelcomeSeen } from '@/features/signup/welcome-seen';
import { colors, radius, spacing } from '@/theme';

const slides = [
  {
    headline: <Headline before="Drop in your notes," lead="get a " highlight="study kit" />,
    body: 'Upload slides, PDFs, recordings or YouTube links. Stoodley turns them into flashcards, quizzes, notes and more.',
    art: <SlideSources />,
  },
  {
    headline: <Headline before="Every way to study," highlight="built for you" />,
    body: 'Flashcards, quizzes, written tests, podcasts and a tutor that knows your course material.',
    art: <SlideModes />,
  },
  {
    headline: <Headline before="Count down to exams," highlight="never cram" />,
    body: 'Set your exam dates and get a daily plan that keeps you on track, plus streaks to keep you going.',
    art: <SlideCountdown />,
  },
];

/** Welcome 1 to 3 (Main spec screens 02 to 04), one route with a page index. */
export default function Welcome() {
  const router = useRouter();
  const [page, setPage] = useState(0);
  const slide = slides[page];
  const last = page === slides.length - 1;

  useEffect(() => {
    markWelcomeSeen();
  }, []);

  const finish = () => router.push('/sign-up');

  return (
    <Screen
      scroll
      footer={
        <View style={styles.buttons}>
          {last ? null : <Button label="Skip" variant="secondary" fullWidth={false} onPress={finish} style={styles.skip} />}
          <Pressable accessibilityRole="button" accessibilityLabel={last ? 'Get started' : 'Next'} onPress={last ? finish : () => setPage(page + 1)} style={({ pressed }) => [styles.next, pressed ? styles.pressed : null]}>
            <View style={styles.arrow}>
              <Icon name="chevron-right" size={20} color={colors.white} />
            </View>
            <Text variant="button" color={colors.white} style={styles.nextLabel}>
              {last ? 'Get started' : 'Next'}
            </Text>
            <View style={styles.spacer} />
          </Pressable>
        </View>
      }>
      <View style={styles.logo}>
        <Wordmark size={30} />
      </View>
      {slide.art}
      <PageDots count={slides.length} active={page} />
      <View style={styles.copy}>
        {slide.headline}
        <Text variant="pLarge">{slide.body}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { alignItems: 'center' },
  copy: { gap: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.md },
  skip: { width: 108 },
  next: { flex: 1, height: 54, borderRadius: radius.pill, backgroundColor: colors.inkViolet, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.s6 },
  pressed: { opacity: 0.88 },
  nextLabel: { flex: 1, textAlign: 'center' },
  spacer: { width: 42, height: 42 },
  arrow: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.arrow },
});
