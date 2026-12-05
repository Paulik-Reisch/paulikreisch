'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PlayerStatistics } from '@/app/worthaft/player-statistics';
import { getSudokuDate, type SudokuMode } from '@/lib/daily-sudoku';
import { getWorthaftMillisecondsUntilNextDay } from '@/lib/worthaft-daily-word';
import { readLocalGamesStats, SUDOKU_STAT_MODES, type LocalGamesStats } from '@/lib/games-local-stats';

type LoadState = { status: 'loading' } | { status: 'unavailable' } | { status: 'ready'; data: LocalGamesStats };
const modes = Object.entries(SUDOKU_STAT_MODES) as [SudokuMode, string][];
const card = 'min-w-0 space-y-3 rounded-2xl border bg-card p-4 text-card-foreground sm:p-6';
const heading = 'font-headline text-xl font-bold';
const muted = 'text-sm leading-relaxed text-muted-foreground';
const link = 'inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4';

export function GamesLocalStats() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const refresh = () => {
      try {
        setState({ status: 'ready', data: readLocalGamesStats(window.localStorage, getSudokuDate()) });
      } catch {
        setState({ status: 'unavailable' });
      }
    };
    let midnight: ReturnType<typeof setTimeout>;
    const refreshAndSchedule = () => {
      clearTimeout(midnight);
      refresh();
      midnight = setTimeout(refreshAndSchedule, Math.max(0, getWorthaftMillisecondsUntilNextDay()) + 75);
    };
    const refreshWhenVisible = () => {
      if (!document.hidden) refreshAndSchedule();
    };
    refreshAndSchedule();
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refreshAndSchedule);
    window.addEventListener('focus', refreshAndSchedule);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      clearTimeout(midnight);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refreshAndSchedule);
      window.removeEventListener('focus', refreshAndSchedule);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  const data = state.status === 'ready' ? state.data : null;
  const sudokuStarted = data ? modes.some(([mode]) => data.sudoku[mode].started > 0) : false;

  return (
    <>
      <p className={muted}>Deine Statistiken in diesem Browser auf games.paulikreisch.de. Spielstände von der Hauptseite erscheinen hier nicht automatisch.</p>
      {state.status === 'loading' && <p role="status" className={muted}>Lokale Spielstände werden geladen …</p>}
      {state.status === 'unavailable' && <p role="status" className={muted}>Der Browser-Speicher ist gerade nicht lesbar.</p>}
      <section className={card} aria-labelledby="stats-worthaft">
        <h2 id="stats-worthaft" className={heading}>Worthaft</h2>
        {data && (data.worthaft.played > 0 ? <PlayerStatistics stats={data.worthaft} />
          : <p className={muted}>Hier ist noch keine abgeschlossene Worthaft-Partie gespeichert.</p>)}
        <Link href="/worthaft" className={link}>Worthaft spielen</Link>
      </section>
      <section className={card} aria-labelledby="stats-sudoku">
        <h2 id="stats-sudoku" className={heading}>Sudoku</h2>
        {data && (sudokuStarted ? (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {modes.map(([mode, label]) => {
              const { started, solved } = data.sudoku[mode];
              return <div key={mode} className="rounded-xl bg-muted px-3 py-2">
                <dt className="text-sm font-bold">{label}</dt>
                <dd className={muted}>{solved} von {started} gelöst</dd>
              </div>;
            })}
          </dl>
        ) : <p className={muted}>Hier ist noch kein begonnenes Sudoku gespeichert.</p>)}
        <Link href="/sudoku" className={link}>Sudoku spielen</Link>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <section className={card} aria-labelledby="stats-wikiland">
          <h2 id="stats-wikiland" className={heading}>Wikiland</h2>
          <p className={muted}>Kein Gesamtverlauf. Die Zahlen zur aktuellen Runde findest du in den Einstellungen im Spiel.</p>
          <Link href="/wikiland" className={link}>Zu Wikiland</Link>
        </section>
        <section className={card} aria-labelledby="stats-bits">
          <h2 id="stats-bits" className={heading}>Bits</h2>
          <p className={muted}>Kein Gesamtverlauf. Spielzeit und Hinweise zur aktuellen Runde stehen in den Einstellungen im Spiel.</p>
          <Link href="/game-labs/bits" className={link}>Zu Bits</Link>
        </section>
      </div>
    </>
  );
}
