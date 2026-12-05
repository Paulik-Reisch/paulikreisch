'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowDownRight, ArrowUpRight, Crosshair, Flame, Gauge, ListChecks, Trophy } from 'lucide-react';
import type { WorthaftPlayerStats } from '@/lib/worthaft-player-stats';
import styles from './player-statistics.module.css';

type Metric = keyof WorthaftPlayerStats['metrics'];
type CardKey = Exclude<Metric, 'rowTime'>;
type Sample = { date: string; value: number | null };
type Mode = 'line' | 'bars';
type Range = 7 | 30 | 'all';
type History = WorthaftPlayerStats['history'][number];

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'UTC' });
const formatDate = (date: string, formatter: Intl.DateTimeFormat) => formatter.format(new Date(date + 'T12:00:00Z'));

const cards = [
  { key: 'streak', label: 'Streak', icon: Flame, tone: 'amber', description: 'Datierte Siege am Stück. Ein Verlust oder ein ausgelassener Tag unterbricht die Serie.' },
  { key: 'winRate', label: 'Gewinnrate', icon: Trophy, tone: 'blue', description: 'Gewonnene Spiele in Prozent. Die Kurve zeigt, wie sich deine Quote nach jedem Spiel verändert.' },
  { key: 'gameTime', label: 'Geschwindigkeit', icon: Gauge, tone: 'violet', description: 'Aktive Spielzeit pro Partie und im Mittel pro abgegebener Zeile. Spiele ohne vollständige Zeitmessung haben keinen Spielzeit-Wert.' },
  { key: 'lossRate', label: 'Fehlerrate', icon: ArrowDownRight, tone: 'rose', description: 'Anteil der abgeschlossenen Spiele, bei denen du das Wort nach sechs Versuchen nicht gefunden hast.' },
  { key: 'averageGuesses', label: 'Ø Versuche', icon: ListChecks, tone: 'slate', description: 'Wie viele Versuche du für einen Sieg brauchst. Verluste fließen nicht in diesen Durchschnitt ein.' },
  { key: 'cleanSolveRate', label: 'Blitzlösungen', icon: Crosshair, tone: 'mint', description: 'Anteil deiner Siege, die du mit höchstens drei Versuchen holst.' },
] as const satisfies readonly { key: CardKey; label: string; icon: typeof Flame; tone: string; description: string }[];

function isPercent(key: Metric) {
  return key === 'winRate' || key === 'lossRate' || key === 'cleanSolveRate';
}

function duration(value: number) {
  const seconds = Math.round(value / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatMetric(value: number | null, key: Metric) {
  if (value === null) return '–';
  if (key === 'gameTime' || key === 'rowTime') return duration(value);
  return number.format(value) + (isPercent(key) ? ' %' : '');
}

function formatTime(value: number | null) {
  return value === null ? '–' : duration(value) + ' Min.';
}

function tileNote(key: CardKey, stats: WorthaftPlayerStats) {
  switch (key) {
    case 'streak': return `Beste Serie: ${stats.longestStreak} ${stats.longestStreak === 1 ? 'Tag' : 'Tage'}`;
    case 'winRate': return `${stats.wins} von ${stats.played} gewonnen`;
    case 'gameTime': return `Pro Zeile: ${formatTime(stats.metrics.rowTime.value)}`;
    case 'lossRate': return `${stats.losses} von ${stats.played} verloren`;
    case 'averageGuesses': return 'Im Schnitt pro Sieg';
    case 'cleanSolveRate': return 'Siege in höchstens 3 Versuchen';
  }
}

function Glyph({ name }: { name: 'close' | 'left' | 'right' | 'line' | 'bars' | 'expand' }) {
  // Tabler Icons, MIT (Iconify collection: tabler).
  const paths = {
    close: 'M18 6l-12 12M6 6l12 12',
    left: 'M15 6l-6 6l6 6',
    right: 'M9 6l6 6l-6 6',
    line: 'M4 19h16M4 15l4 -4l4 4l8 -8',
    bars: 'M4 19h16M6 16v-5M10 16v-9M14 16v-6M18 16v-11',
    expand: 'M13 11l7 -7M14 4h6v6M11 13l-7 7M10 20H4v-6',
  };
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

const height = 220;
const left = 54;
const top = 16;
const bottom = 184;

function splitLine(values: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  const result: string[] = [];
  let previous = false;
  values.forEach((value, i) => {
    if (value === null) {
      previous = false;
    } else {
      result.push(`${previous ? 'L' : 'M'}${x(i)},${y(value)}`);
      previous = true;
    }
  });
  return result.join(' ');
}

function axis(maxValue: number, metric: CardKey) {
  if (isPercent(metric)) return [0, 25, 50, 75, 100];
  if (metric === 'averageGuesses') return [0, 2, 4, 6];
  if (metric === 'streak') {
    const step = Math.max(1, Math.ceil(maxValue / 4));
    return [0, step, 2 * step, 3 * step, 4 * step];
  }
  const step = Math.max(5_000, Math.ceil(maxValue / 20_000) * 5_000);
  return [0, step, 2 * step, 3 * step, 4 * step];
}

function Chart({ metric, samples, rowTimes, mode, selected, onSelect }: {
  metric: CardKey;
  samples: readonly Sample[];
  rowTimes?: readonly (number | null)[];
  mode: Mode;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const gradientId = useId();
  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(780);
  useEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(200, Math.round(node.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const right = width - 18;
  const values = samples.map(point => point.value);
  const series = rowTimes ? [values, rowTimes] : [values];
  const ticks = axis(Math.max(0, ...series.flatMap(items => items.map(v => v ?? 0))), metric);
  const max = ticks[ticks.length - 1];
  const step = (right - left) / Math.max(1, samples.length);
  const x = (i: number) => left + step * (i + 0.5);
  const y = (value: number) => bottom - (value / max) * (bottom - top);
  const barWidth = Math.min(rowTimes ? 24 : 38, step * (rowTimes ? 0.36 : 0.65));
  const active = samples[selected];
  const showData = series.some(items => items.some(v => v !== null));
  if (!showData) {
    return <p className={styles.chartEmpty}>{metric === 'gameTime' ? 'Für diesen Zeitraum liegen noch keine gemessenen Zeiten vor.' : 'Für diesen Zeitraum gibt es noch keine Messwerte.'}</p>;
  }

  return (
    <div className={styles.chartWrap} ref={chartRef}>
      <svg viewBox={`0 0 ${width} ${height}`} className={styles.chartSvg} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id={gradientId} x1={0} x2={0} y1={0} y2={1} gradientUnits="objectBoundingBox">
            <stop offset="0" stopColor="var(--stat-ink)" stopOpacity=".29" />
            <stop offset="1" stopColor="var(--stat-ink)" stopOpacity=".08" />
          </linearGradient>
        </defs>
        {ticks.map(tick => (
          <g key={tick}>
            <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={styles.chartGrid} />
            <text x={left - 10} y={y(tick) + 4} textAnchor="end" className={styles.chartLabel}>{formatMetric(tick, metric)}</text>
          </g>
        ))}
        {active && <rect x={x(selected) - step / 2} width={step} y={top} height={bottom - top} rx="6" className={styles.chartHighlight} />}
        {series.map((line, seriesIndex) => {
          const color = seriesIndex ? 'var(--stat-secondary)' : 'var(--stat-ink)';
          const hasContinuity = line.length > 1 && line.every(v => v !== null);
          return <g key={seriesIndex} style={{ color }}>
            {mode === 'line' && <>
              {hasContinuity && !seriesIndex && <path d={`M${x(0)},${bottom} L${line.map((v, i) => `${x(i)},${y(v!)}`).join(' L')} L${x(line.length - 1)},${bottom} Z`} fill={`url(#${gradientId})`} />}
              <path d={splitLine(line, x, y)} className={styles.chartLine} strokeDasharray={seriesIndex ? '6 4' : undefined} />
            </>}
            {line.map((value, i) => value === null ? null : mode === 'line'
              ? <circle key={i} cx={x(i)} cy={y(value)} r={i === selected ? 6 : 3.2} className={styles.chartPoint} data-selected={i === selected} />
              : <rect key={i} x={x(i) - (rowTimes ? (seriesIndex ? 0 : barWidth) : barWidth / 2) + (seriesIndex ? 1 : 0)} y={Math.min(y(value), bottom - 2)} width={barWidth} height={Math.max(2, bottom - y(value))} rx="4" fill="currentColor" opacity={i === selected ? 1 : .72} />)}
          </g>;
        })}
        {samples.map((sample, index) => {
          const labelCapacity = Math.max(3, Math.floor((right - left) / 54));
          const interval = Math.max(1, Math.ceil(samples.length / labelCapacity));
          const showLabel = index === 0 || index === samples.length - 1 || (index % interval === 0 && index < samples.length - (step < 48 ? 2 : 1));
          return <g key={sample.date}>
            {showLabel && <text x={x(index)} y={bottom + 24} textAnchor="middle" className={styles.chartLabel}>{formatDate(sample.date, shortDate)}</text>}
            <rect x={x(index) - step / 2} y={top} width={step} height={bottom - top + 8} fill="transparent"
              className={styles.chartHit} onClick={() => onSelect(index)}>
              <title>{formatDate(sample.date, longDate)}: {formatMetric(sample.value, metric)}</title>
            </rect>
          </g>;
        })}
      </svg>
      {rowTimes && <div className={styles.chartLegend}><span>Pro Partie</span><span>Ø pro Zeile</span></div>}
    </div>
  );
}

function GameDetail({ game, date, label, value, metric }: {
  game?: History; date: string; label: string; value: number | null; metric: CardKey;
}) {
  const timings = game?.rowTimes ?? [];
  const sum = timings.reduce((total, ms) => total + ms, 0);
  const average = timings.length > 0 ? sum / timings.length : null;
  const total = game && timings.length > 0 && timings.length === game.guesses ? sum : null;
  return (
    <div className={styles.gameDetail}>
      <div className={styles.dayHeading}>
        <h4>{formatDate(date, longDate)}</h4>
        <span className={styles.resultPill} data-outcome={game?.outcome}>{game ? game.outcome === 'won' ? 'Gewonnen' : 'Verloren' : 'Nicht gespielt'}</span>
      </div>
      <dl>
        <div><dt>{label}{metric === 'gameTime' ? ' · Partie' : ''}</dt><dd>{metric === 'gameTime' ? formatTime(value) : formatMetric(value, metric)}</dd></div>
        {game && <><div><dt>Versuche</dt><dd>{game.guesses} / 6</dd></div>
          <div><dt>{metric === 'gameTime' ? 'Ø Zeit pro Zeile' : 'Spielzeit'}</dt><dd>{formatTime(metric === 'gameTime' ? average : total)}</dd></div></>}
      </dl>
      {timings.length > 0 && <>
        <p>Aktive Zeit je Zeile{game && timings.length < game.guesses ? ' · Messung unvollständig' : ''}</p>
        <ol className={styles.rowTimes} aria-label="Gemessene Zeilenzeiten">
          {timings.map((item, index) => <li key={index}><span>{index + 1}.</span> {duration(item)} Min.</li>)}
        </ol>
      </>}
    </div>
  );
}

function Drilldown({ card, stats, id, close, panelRef }: {
  card: typeof cards[number]; stats: WorthaftPlayerStats; id: string; close: () => void;
  panelRef: React.RefObject<HTMLElement>;
}) {
  const [mode, setMode] = useState<Mode>('line');
  const [range, setRange] = useState<Range>(30);
  const [page, setPage] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  const titleId = useId();
  const selectId = useId();
  const samples = stats.metrics[card.key].samples;
  const pageSize = range === 'all' ? 30 : range;
  const currentPage = range === 'all' ? Math.min(page, Math.max(0, Math.ceil(samples.length / 30) - 1)) : 0;
  const end = samples.length - currentPage * pageSize;
  const points = samples.slice(Math.max(0, end - pageSize), end);
  const selected = Math.min(index ?? points.length - 1, points.length - 1);
  const point = points[selected];
  const gameByDate = new Map(stats.history.map(game => [game.date, game]));
  const rowTimesByDate = new Map(stats.metrics.rowTime.samples.map(sample => [sample.date, sample.value]));
  const changePage = (next: number) => { setPage(next); setIndex(null); };
  const pageCount = Math.max(1, Math.ceil(samples.length / pageSize));

  return (
    <section id={id} ref={panelRef} tabIndex={-1} aria-labelledby={titleId} className={styles.drilldown} data-tone={card.tone}>
      <div className={styles.drillHeader}>
        <div>
          <h3 id={titleId}>{card.label} im Verlauf</h3>
          <p>{card.description}</p>
        </div>
        <button type="button" className={styles.iconButton} onClick={close} aria-label="Diagramm schließen">
          <Glyph name="close" />
        </button>
      </div>
      {samples.length > 0 ? <>
        <div className={styles.controls}>
          <div className={styles.switch} role="group" aria-label="Zeitraum in Spielen">
            {([7, 30, 'all'] as const).map(item => (
              <button type="button" key={item} aria-pressed={range === item} onClick={() => { setRange(item); changePage(0); }}>
                {item === 'all' ? 'Alle Spiele' : `Letzte ${item}`}
              </button>
            ))}
          </div>
          <div className={styles.switch} role="group" aria-label="Diagrammtyp">
            <button type="button" title="Linien" aria-label="Liniendiagramm" aria-pressed={mode === 'line'} onClick={() => setMode('line')}><Glyph name="line" /></button>
            <button type="button" title="Balken" aria-label="Balkendiagramm" aria-pressed={mode === 'bars'} onClick={() => setMode('bars')}><Glyph name="bars" /></button>
          </div>
        </div>
        <Chart metric={card.key} samples={points} rowTimes={card.key === 'gameTime' ? points.map(point => rowTimesByDate.get(point.date) ?? null) : undefined}
          selected={selected} mode={mode} onSelect={setIndex} />
        {range === 'all' && pageCount > 1 && <div className={styles.pager}>
          <button type="button" className={styles.iconButton} disabled={currentPage + 1 >= pageCount} onClick={() => changePage(currentPage + 1)} aria-label="Ältere Spiele"><Glyph name="left" /></button>
          <span>Seite {currentPage + 1} von {pageCount}</span>
          <button type="button" className={styles.iconButton} disabled={currentPage === 0} onClick={() => changePage(currentPage - 1)} aria-label="Neuere Spiele"><Glyph name="right" /></button>
        </div>}
        {point && <>
          <div className={styles.dateSelect}><label htmlFor={selectId}>Spiel im Detail</label>
            <select id={selectId} value={selected} onChange={event => setIndex(Number(event.target.value))}>
              {[...points].reverse().map((entry, pos) => (
                <option key={entry.date} value={points.length - 1 - pos}>{formatDate(entry.date, longDate)}</option>
              ))}
            </select>
          </div>
          <GameDetail game={gameByDate.get(point.date)} date={point.date} label={card.label} value={point.value} metric={card.key} />
        </>}
        <details className={styles.dataTable}>
          <summary>Rohdaten für diesen Abschnitt</summary>
          <table>
            <caption className={styles.srOnly}>{card.label} je Datum</caption>
            <thead><tr><th scope="col">Datum</th><th scope="col">Wert</th>{card.key === 'gameTime' && <th scope="col">Ø pro Zeile</th>}<th scope="col">Versuche</th></tr></thead>
            <tbody>{[...points].reverse().map(entry => <tr key={entry.date}>
              <th scope="row">{formatDate(entry.date, shortDate)}</th><td>{card.key === 'gameTime' ? formatTime(entry.value) : formatMetric(entry.value, card.key)}</td>
              {card.key === 'gameTime' && <td>{formatTime(rowTimesByDate.get(entry.date) ?? null)}</td>}
              <td>{gameByDate.get(entry.date)?.guesses ?? '–'}</td>
            </tr>)}</tbody>
          </table>
        </details>
      </> : <p className={styles.chartEmpty}>Noch kein Verlauf für diese Kachel. Ab deinem nächsten abgeschlossenen Spiel erscheinen hier die Werte.</p>}
    </section>
  );
}

export function PlayerStatistics({ stats }: { stats: WorthaftPlayerStats }) {
  const [active, setActive] = useState<CardKey | null>(null);
  const groupId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const tileRef = useRef<HTMLButtonElement | null>(null);
  const card = cards.find(entry => entry.key === active);

  function close() {
    setActive(null);
    tileRef.current?.focus();
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && active && panelRef.current?.contains(event.target as Node)) {
      event.stopPropagation();
      close();
    }
  }

  return (
    <div className={styles.root} onKeyDown={handleKey}>
      <div className={styles.tiles}>
        {cards.map(({ key, label, icon: Icon, tone }) => {
          const expanded = active === key;
          const value = stats.metrics[key].value;
          return (
            <button type="button" className={styles.tile} key={key} data-tone={tone} aria-expanded={expanded}
              aria-controls={expanded ? groupId : undefined}
              onClick={event => {
                if (expanded) { close(); return; }
                tileRef.current = event.currentTarget;
                setActive(key);
                requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: false }));
              }}>
              <span className={styles.tileHeader}><span className={styles.tileIcon}><Icon size={20} aria-hidden="true" /></span><span className={styles.tileLabel}>{label}</span>
                <span className={styles.tileArrow}><Glyph name="expand" /></span></span>
              <span className={styles.tileValue}>{formatMetric(value, key)}
                {value !== null && key === 'streak' && <small>{value === 1 ? 'Tag' : 'Tage'}</small>}
                {value !== null && key === 'gameTime' && <small>Min. / Spiel</small>}</span>
              <span className={styles.tileNote}>{tileNote(key, stats)}</span>
            </button>
          );
        })}
      </div>
      {card && <Drilldown key={card.key} id={groupId} card={card} stats={stats} panelRef={panelRef} close={close} />}
      <p className={styles.localNote}><ArrowUpRight size={14} aria-hidden="true" />
        <span>Dein Verlauf bleibt auf diesem Gerät. Zeiten stehen nur für Spiele mit Messwerten zur Verfügung.
          {stats.played > stats.history.length && ' Frühere Spiele zählen zur Gesamtquote; für die aktuelle Serie zählen nur datierte Siege.'}</span>
      </p>
    </div>
  );
}
