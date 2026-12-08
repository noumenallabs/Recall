import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RecallProvider } from '../components/recall/RecallProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Recall — NEET PG & INI-CET',
  description:
    'Turn every mistake from Marrow, PrepLadder, Cerebellum, or Anki into durable clinical recall.',
  manifest: '/manifest.json',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="system"
      data-text-scale="md"
      suppressHydrationWarning
    >
      <body>
        <RecallProvider>{children}</RecallProvider>
      </body>
    </html>
  );
}
