import type { Metadata } from 'next';
import { GameFooter } from '@/components/games/game-footer';

export const metadata: Metadata = {
  title: 'Bits – das Logikspiel mit 0 und 1',
  description: 'Zwei Zeichen, drei Regeln: Löse jeden Tag das gleiche 6×6-Logikrätsel wie alle anderen. Dein Spielstand bleibt im Browser.',
  alternates: { canonical: 'https://paulikreisch.de/game-labs/bits' },
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Bits – Paulik & Reisch Game Labs',
    description: 'Eine kleine Denkpause mit Nullen und Einsen. Drei Regeln. Ein eindeutiges Rätsel.',
    url: 'https://paulikreisch.de/game-labs/bits',
    type: 'website',
  },
};

export default function BitsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<GameFooter pathname="/game-labs/bits" /></>;
}
