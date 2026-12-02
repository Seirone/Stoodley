import type { Metadata } from 'next';
import { Baloo_2, Plus_Jakarta_Sans } from 'next/font/google';

import { AuthProvider } from '@/hooks/use-auth';

import './globals.css';

const display = Baloo_2({ variable: '--font-baloo', subsets: ['latin'], weight: ['800'] });
const ui = Plus_Jakarta_Sans({ variable: '--font-jakarta', subsets: ['latin'], weight: ['500', '600', '700', '800'] });

export const metadata: Metadata = {
  title: { default: 'Stoodley', template: '%s · Stoodley' },
  description: 'Study smarter, stress less.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
