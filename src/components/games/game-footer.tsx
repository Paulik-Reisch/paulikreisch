import { headers } from 'next/headers';
import { Footer } from '@/components/landing/footer';
import { requestHost } from '@/lib/admin-host-policy';
import { GAMES_HOST } from '@/lib/games-host-policy';
import { GamesMobileNavigation } from './games-mobile-navigation';

export async function GameFooter({ pathname }: { pathname: string }) {
  const gamesSurface = requestHost(await headers()) === GAMES_HOST;
  return <><Footer gamesSurface={gamesSurface} />{gamesSurface && <GamesMobileNavigation pathname={pathname} />}</>;
}
