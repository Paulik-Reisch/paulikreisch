export type WorthaftGameRecord = {
  date: string;
  outcome: 'won' | 'lost';
  guesses: number;
  rowTimes: number[];
};
export type WorthaftLegacyStats = {
  games: number;
  wins: number;
  streak: number;
  maxStreak: number;
  lastWonDate?: string;
};
export type WorthaftMetricKey =
  | 'streak' | 'winRate' | 'gameTime' | 'rowTime' | 'lossRate' | 'averageGuesses' | 'cleanSolveRate';
export type WorthaftMetricSample = { date: string; value: number | null };
export type WorthaftMetric = { value: number | null; samples: WorthaftMetricSample[] };
export type WorthaftPlayerStats = {
  played: number;
  wins: number;
  losses: number;
  longestStreak: number;
  history: WorthaftGameRecord[];
  metrics: Record<WorthaftMetricKey, WorthaftMetric>;
};

const msPerDay = 86_400_000;
const maxGuesses = 6;
const cleanLimit = 3;
const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const safeDay = (date: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms : null;
};
const finiteTime = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= msPerDay;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (n: number | undefined): number => Number.isSafeInteger(n) && Number(n) >= 0 ? Number(n) : 0;
const rate = (n: number, total: number) => total ? n * 100 / total : null;
const average = (sum: number, n: number) => n ? sum / n : null;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function normalizeRecord(x: unknown): WorthaftGameRecord | null {
  if (!isRecord(x) || typeof x.date !== 'string' || safeDay(x.date) === null ||
      (x.outcome !== 'won' && x.outcome !== 'lost') || typeof x.guesses !== 'number' ||
      !Number.isInteger(x.guesses) || x.guesses < 1 || x.guesses > maxGuesses ||
      (x.outcome === 'lost' && x.guesses !== maxGuesses)) return null;
  const rowTimes = Array.isArray(x.rowTimes) && x.rowTimes.length <= x.guesses &&
    x.rowTimes.every(finiteTime) ? [...x.rowTimes] : [];
  return { date: x.date, outcome: x.outcome, guesses: x.guesses, rowTimes };
}

export function parseWorthaftHistory(raw: string | null): WorthaftGameRecord[] {
  try {
    const data: unknown = raw === null ? null : JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const byDate = new Map<string, WorthaftGameRecord>();
    for (const candidate of data) {
      const row = normalizeRecord(candidate);
      if (row && (!byDate.has(row.date) || byDate.get(row.date)!.rowTimes.length < row.rowTimes.length)) {
        byDate.set(row.date, row);
      }
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return [];
  }
}

export function upsertWorthaftRecord(history: readonly WorthaftGameRecord[], candidate: WorthaftGameRecord): WorthaftGameRecord[] {
  const valid = normalizeRecord(candidate);
  if (!valid) return [...history];
  const existing = history.find((row) => row.date === valid.date);
  if (existing && (existing.outcome !== valid.outcome || existing.guesses !== valid.guesses ||
      existing.rowTimes.length >= valid.rowTimes.length)) return [...history];
  return [...history.filter((row) => row.date !== valid.date), valid].sort((a, b) => a.date.localeCompare(b.date));
}

/** today is the game server's Europe/Berlin date, not the browser's locale. */
export function computePlayerStats(records: readonly WorthaftGameRecord[], today: string, legacy?: WorthaftLegacyStats): WorthaftPlayerStats {
  const history = records.filter((row) => row.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const metric = (): WorthaftMetric => ({ value: null, samples: [] });
  const metrics = {
    streak: metric(), winRate: metric(), gameTime: metric(), rowTime: metric(),
    lossRate: metric(), averageGuesses: metric(), cleanSolveRate: metric(),
  };
  let wins = 0, losses = 0, cleanWins = 0, winningGuessCount = 0;
  let previousWin: number | null = null, streak = 0, longestStreak = count(legacy?.maxStreak);
  let rowMs = 0, timedRows = 0, gameMs = 0, timedGames = 0;
  history.forEach((row, i) => {
    const day = safeDay(row.date);
    const won = row.outcome === 'won';
    if (won) {
      wins++;
      winningGuessCount += row.guesses;
      if (row.guesses <= cleanLimit) cleanWins++;
    } else losses++;
    streak = won ? (day !== null && previousWin === day - msPerDay ? streak + 1 : 1) : 0;
    previousWin = won ? day : null;
    longestStreak = Math.max(longestStreak, streak);
    const rowSum = sum(row.rowTimes);
    const fullTime = row.rowTimes.length === row.guesses ? rowSum : null;
    if (fullTime !== null) {
      timedGames++;
      gameMs += fullTime;
    }
    timedRows += row.rowTimes.length;
    rowMs += rowSum;
    const values: Record<WorthaftMetricKey, number | null> = {
      streak,
      winRate: rate(wins, i + 1), lossRate: rate(losses, i + 1),
      gameTime: fullTime, rowTime: average(rowSum, row.rowTimes.length),
      averageGuesses: won ? row.guesses : null,
      cleanSolveRate: rate(cleanWins, wins),
    };
    (Object.keys(values) as WorthaftMetricKey[]).forEach((key) => metrics[key].samples.push({ date: row.date, value: values[key] }));
  });
  const todayMs = safeDay(today);
  const recent = (day: number | null) => todayMs !== null && day !== null && todayMs - day >= 0 && todayMs - day <= msPerDay;
  const legacyWins = Math.min(count(legacy?.wins), count(legacy?.games));
  const lifetimeWins = Math.max(wins, legacyWins);
  const lifetimeLosses = Math.max(losses, count(legacy?.games) - legacyWins);
  const played = lifetimeWins + lifetimeLosses;
  const last = history.at(-1);
  const legacyLastWin = legacy?.lastWonDate ? safeDay(legacy.lastWonDate) : null;
  const legacyStreak = recent(legacyLastWin) && (!last || (last.outcome === 'won' && last.date === legacy?.lastWonDate))
    ? Math.min(legacyWins, count(legacy?.streak)) : 0;
  metrics.streak.value = Math.max(recent(previousWin) ? streak : 0, legacyStreak);
  metrics.winRate.value = rate(lifetimeWins, played);
  metrics.lossRate.value = rate(lifetimeLosses, played);
  metrics.gameTime.value = average(gameMs, timedGames);
  metrics.rowTime.value = average(rowMs, timedRows);
  metrics.averageGuesses.value = average(winningGuessCount, wins);
  metrics.cleanSolveRate.value = rate(cleanWins, wins);
  return { played, wins: lifetimeWins, losses: lifetimeLosses, longestStreak: Math.max(longestStreak, legacyStreak), history, metrics };
}

export function formatWorthaftMetric(key: WorthaftMetricKey, value: number | null): string {
  if (value === null) return '—';
  if (key === 'gameTime' || key === 'rowTime') {
    const seconds = Math.round(value / 1_000);
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' Min.';
  }
  if (key === 'winRate' || key === 'lossRate' || key === 'cleanSolveRate') return decimal.format(value) + ' %';
  return decimal.format(value);
}

