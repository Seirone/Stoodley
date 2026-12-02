import { AuthGate } from '@/components/AuthGate';

/** Focus mode (flashcard study, quiz): no sidebar, full-width page. Screens draw their own top bar with an exit button. */
export default function FocusLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="bg-main flex min-h-screen flex-col">
      <AuthGate>{children}</AuthGate>
    </main>
  );
}
