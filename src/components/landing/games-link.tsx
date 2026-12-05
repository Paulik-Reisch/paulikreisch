import type { MouseEventHandler } from 'react';
import { GAMES_ORIGIN } from '@/lib/games-host-policy';
import { Logo } from '@/components/ui/logo';

export function GamesLink({ className, onClick }: { className: string; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <a href={`${GAMES_ORIGIN}/`} className={className} onClick={onClick}>
      <span aria-hidden="true" className="shrink-0"><Logo className="h-4 w-auto" /></span>
      Games
    </a>
  );
}
