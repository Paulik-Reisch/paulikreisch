import type { MouseEventHandler } from 'react';
import { GAMES_ORIGIN } from '@/lib/games-host-policy';
import { GamesIcon } from './games-icon';

export function GamesLink({ className, onClick }: { className: string; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <a href={`${GAMES_ORIGIN}/`} className={className} onClick={onClick}>
      <GamesIcon />
      Games
    </a>
  );
}
