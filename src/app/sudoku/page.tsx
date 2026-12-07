import type { Metadata } from 'next';
import { GameFooter } from '@/components/games/game-footer';
import { getSudokuDate } from '@/lib/daily-sudoku';
import { GAMES_SOCIAL_IMAGE, gamesUrl } from '@/lib/games-host-policy';
import SudokuGame from './sudoku-game';

export const dynamic = 'force-dynamic';

const title = 'Sudoku des Tages';
const description = 'Jeden Tag ein neues Sudoku. Alle spielen das gleiche Tagesrätsel. Klassisch, Diagonal, Hyper oder Anti-Springer. Kostenlos, direkt im Browser.';
const canonical = gamesUrl('/sudoku');

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical },
  openGraph: { title: `${title} | Paulik & Reisch`, description, url: canonical, type: 'website', locale: 'de_DE', siteName: 'Paulik & Reisch', images: [GAMES_SOCIAL_IMAGE] },
  twitter: { card: 'summary_large_image', title, description, images: [GAMES_SOCIAL_IMAGE.url] },
};

export default function SudokuPage() {
  const date = getSudokuDate();
  return <><SudokuGame key={date} initialDate={date} /><GameFooter pathname="/sudoku" /></>;
}
