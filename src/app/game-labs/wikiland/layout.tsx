import type { Metadata } from 'next';
import { GameFooter } from '@/components/games/game-footer';

export const metadata: Metadata = {
  title: 'Wikiland – entdecke den verborgenen Artikel',
  description: 'Errate Wörter, decke den verborgenen Wikipedia-Artikel auf und finde seinen Titel. Für alle derselbe Wikipedia-Artikel. Jeden Tag ein neues Rätsel.',
  alternates: { canonical: 'https://paulikreisch.de/wikiland' },
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Wikiland – Paulik & Reisch Games',
    description: 'Wort für Wort zum Wissen: Welcher Artikel steckt hinter den schwarzen Balken?',
    url: 'https://paulikreisch.de/wikiland',
    type: 'website',
  },
};

export default function WikilandLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<GameFooter pathname="/wikiland" /></>;
}
