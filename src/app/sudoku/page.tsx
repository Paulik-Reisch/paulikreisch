import type { Metadata } from 'next';
import { GameFooter } from '@/components/games/game-footer';
import { getSudokuDate } from '@/lib/daily-sudoku';
import SudokuGame from './sudoku-game';

export const dynamic = 'force-dynamic';

const title = 'Sudoku des Tages';
const description = 'Jeden Tag ein neues Sudoku. Alle spielen das gleiche Tagesrätsel. Klassisch, Diagonal, Hyper oder Anti-Springer. Kostenlos, direkt im Browser.';
const canonical = 'https://paulikreisch.de/sudoku';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical },
  openGraph: { title: `${title} | Paulik & Reisch`, description, url: canonical, type: 'website', locale: 'de_DE', siteName: 'Paulik & Reisch' },
  twitter: { card: 'summary', title, description },
};

export default function SudokuPage() {
  const date = getSudokuDate();
  return <><SudokuGame key={date} initialDate={date} /><GameFooter pathname="/sudoku" /></>;
}
