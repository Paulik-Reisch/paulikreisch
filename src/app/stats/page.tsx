import type { Metadata } from 'next';
import { ChartNoAxesColumn } from 'lucide-react';
import { GamesPlayerPage } from '@/components/games/games-player-page';
import { GamesLocalStats } from '@/components/games/games-local-stats';

export const metadata: Metadata = {
  title: 'Stats · Games',
  robots: { index: false, follow: true },
};

export default function GamesStatsPage() {
  return (
    <GamesPlayerPage pathname="/stats" title="Stats" icon={<ChartNoAxesColumn />}>
      <GamesLocalStats />
    </GamesPlayerPage>
  );
}
