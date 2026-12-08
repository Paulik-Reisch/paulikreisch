/** Four small tiles like the Worthaft board: the tiles hop one after another, a light sweep runs across (see globals.css). */
export function GamesIcon({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`games-icon worthaft-icon-shimmer shrink-0 ${className ?? ''}`}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none">
        <rect className="games-icon-tile" x="2.5" y="2.5" width="8.5" height="8.5" rx="2" fill="currentColor" />
        <rect className="games-icon-tile" x="13" y="2.5" width="8.5" height="8.5" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <rect className="games-icon-tile" x="2.5" y="13" width="8.5" height="8.5" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <rect className="games-icon-tile" x="13" y="13" width="8.5" height="8.5" rx="2" fill="#ffe14d" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    </span>
  );
}
