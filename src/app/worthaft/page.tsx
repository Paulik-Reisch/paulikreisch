import type { Metadata } from 'next';
import { after } from 'next/server';
import { headers } from 'next/headers';
import { requestHost } from '@/lib/admin-host-policy';
import { GAMES_HOST, GAMES_ORIGIN, WORTHAFT_CANONICAL } from '@/lib/games-host-policy';
import { getAdminDb } from '@/lib/firebase-admin';
import { maybeCleanupOldDailyWords } from '@/lib/worthaft-daily-cleanup';
import { getWorthaftDailyData } from '@/lib/worthaft-daily-data';
import { getWorthaftDateString } from '@/lib/worthaft-daily-word';
import WorthaftGame from './game';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Worthaft',
  description: 'Das tägliche Worträtsel',
  applicationName: 'Worthaft | Paulik & Reisch',
  alternates: { canonical: WORTHAFT_CANONICAL },
  openGraph: {
    title: 'Worthaft',
    description: 'Das tägliche Worträtsel',
    url: WORTHAFT_CANONICAL,
    images: [
      {
        url: `${GAMES_ORIGIN}/worthaft-og-256.png`,
        width: 256,
        height: 256,
        alt: 'Worthaft-Logo: 3x3-Raster aus gelben, grauen und blauen Kacheln',
      },
    ],
  },
  twitter: {
    title: 'Worthaft',
    description: 'Das tägliche Worträtsel',
  },
  icons: {
    icon: '/worthaft_favicon.ico',
  },
};

export default async function WorthaftPage() {
  const date = getWorthaftDateString();
  const [dailyData, requestHeaders] = await Promise.all([getWorthaftDailyData(date), headers()]);
  // Opt-in only, after a successful daily answer and outside response latency.
  if (process.env.WORTHAFT_DAILY_CLEANUP_RELEASE === 'calendar-two-days-accepted') {
    after(async () => { await maybeCleanupOldDailyWords(getAdminDb(), date); });
  }

  return (
    <WorthaftGame
      key={date}
      dailyDate={date}
      dailyWord={dailyData.word}
      words={dailyData.words}
      antiWords={dailyData.antiWords}
      usedBundledFallback={dailyData.usedBundledFallback}
      gamesSurface={requestHost(requestHeaders) === GAMES_HOST}
    />
  );
}
