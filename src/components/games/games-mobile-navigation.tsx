import { headers } from 'next/headers';
import { requestHost } from '@/lib/admin-host-policy';
import { ChartNoAxesColumn, House, UserRound } from 'lucide-react';
import { GAMES_HOST, GAMES_PLAYER_PATHS, isGamesCatalogAlias } from '@/lib/games-host-policy';
import { GamesNavScroll } from './games-nav-scroll';
import styles from './games-mobile-navigation.module.css';

const items = [
  { href: '/', label: 'Startseite', Icon: House },
  { href: GAMES_PLAYER_PATHS.account, label: 'Konto', Icon: UserRound },
  { href: GAMES_PLAYER_PATHS.stats, label: 'Stats', Icon: ChartNoAxesColumn },
] as const;

export async function GamesHostNavigation({ pathname }: { pathname: string }) {
  if (requestHost(await headers()) !== GAMES_HOST) return null;
  return <GamesMobileNavigation pathname={pathname} />;
}

export function GamesMobileNavigation({ pathname }: { pathname: string }) {
  // The host root is internally rewritten to /games. Both identify the same tab.
  const current = pathname === '/games' || isGamesCatalogAlias(pathname) ? '/' : pathname;

  return (
    <>
      <GamesNavScroll />
      <div className={styles.clearance} aria-hidden="true" />
      <nav className={styles.nav} aria-label="Games-Navigation">
        {items.map(({ href, label, Icon }) => (
          <a key={href} href={href}
            aria-current={current === href ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </>
  );
}
