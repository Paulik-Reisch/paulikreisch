import { headers } from 'next/headers';
import { Footer } from '@/components/landing/footer';
import { requestHost } from '@/lib/admin-host-policy';
import { GAMES_HOST } from '@/lib/games-host-policy';

export async function GameFooter() {
  return <Footer gamesSurface={requestHost(await headers()) === GAMES_HOST} />;
}
