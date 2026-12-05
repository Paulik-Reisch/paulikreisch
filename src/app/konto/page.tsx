import type { Metadata } from 'next';
import GamesAccountClient from './games-account-client';

export const metadata: Metadata = {
  title: 'Games-Konto',
  description: 'Verwalte deine Spielstände von Worthaft, Wikiland, Sudoku und Bits.',
  robots: { index: false, follow: false },
};

export default function GamesAccountPage() {
  return <GamesAccountClient />;
}
