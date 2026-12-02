import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { AppProvider } from '@/store/app-store';
import { Colors, Fonts } from '@/theme';

const modal = (title: string) => ({
  presentation: 'modal' as const,
  headerShown: true,
  title,
  headerStyle: { backgroundColor: Colors.background },
  headerTintColor: Colors.primary,
  headerTitleStyle: { color: Colors.text, fontWeight: '800' as const, fontFamily: Fonts.rounded },
  headerShadowVisible: false,
});

export default function RootLayout() {
  return (
    <AppProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="student" />
        <Stack.Screen name="new-task" options={modal('New task')} />
        <Stack.Screen name="flashcards/[deckId]" options={modal('Flashcards')} />
        <Stack.Screen name="quiz/[deckId]" options={modal('Quiz')} />
      </Stack>
    </AppProvider>
  );
}
