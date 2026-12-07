import type { Metadata } from 'next';
import { GameFooter } from '@/components/games/game-footer';
import { GAMES_SOCIAL_IMAGE, gamesUrl } from '@/lib/games-host-policy';

export const metadata: Metadata = {
  title: 'Bits – das Logikspiel mit 0 und 1',
  description: 'Zwei Zeichen, drei Regeln: Löse jeden Tag das gleiche 6×6-Logikrätsel wie alle anderen. Dein Spielstand bleibt im Browser.',
  alternates: { canonical: gamesUrl('/game-labs/bits') },
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Bits – Paulik & Reisch Game Labs',
    description: 'Eine kleine Denkpause mit Nullen und Einsen. Drei Regeln. Ein eindeutiges Rätsel.',
    url: gamesUrl('/game-labs/bits'),
    type: 'website',
    images: [GAMES_SOCIAL_IMAGE],
  },
};

export default function BitsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<GameFooter pathname="/game-labs/bits" /></>;
}
