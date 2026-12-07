import type { Metadata } from 'next';
import { GameFooter } from '@/components/games/game-footer';
import { GAMES_SOCIAL_IMAGE, gamesUrl } from '@/lib/games-host-policy';

export const metadata: Metadata = {
  title: 'Wikiland – entdecke den verborgenen Artikel',
  description: 'Errate Wörter, decke den verborgenen Wikipedia-Artikel auf und finde seinen Titel. Für alle derselbe Wikipedia-Artikel. Jeden Tag ein neues Rätsel.',
  alternates: { canonical: gamesUrl('/wikiland') },
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Wikiland – Paulik & Reisch Games',
    description: 'Wort für Wort zum Wissen: Welcher Artikel steckt hinter den schwarzen Balken?',
    url: gamesUrl('/wikiland'),
    type: 'website',
    images: [GAMES_SOCIAL_IMAGE],
  },
};

export default function WikilandLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<GameFooter pathname="/wikiland" /></>;
}
