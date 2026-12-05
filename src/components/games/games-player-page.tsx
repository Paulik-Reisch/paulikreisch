import type { ReactNode } from 'react';
import { GameHeader } from './game-chrome';
import { GameFooter } from './game-footer';

export function GamesPlayerPage({ title, icon, pathname, children }: { title: string; icon: ReactNode; pathname: string; children: ReactNode }) {
  return (
    <>
      <GameHeader title={title} icon={icon} />
      <main className="mx-auto min-h-[50svh] max-w-3xl space-y-5 px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
      <GameFooter pathname={pathname} />
    </>
  );
}
