import type { MouseEventHandler } from 'react';
import { GAMES_ORIGIN } from '@/lib/games-host-policy';
import { Gamepad2 } from 'lucide-react';

export function GamesLink({ className, onClick }: { className: string; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <a href={`${GAMES_ORIGIN}/`} className={className} onClick={onClick}>
      <span aria-hidden="true" className="shrink-0"><Gamepad2 className="h-4 w-4" /></span>
      Games
    </a>
  );
}
