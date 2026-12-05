import type { Metadata } from 'next';
import Link from 'next/link';
import { UserRound } from 'lucide-react';
import { GamesPlayerPage } from '@/components/games/games-player-page';
import GamesAccountClient from './games-account-client';

export const metadata: Metadata = {
  title: 'Konto · Games',
  robots: { index: false, follow: true },
};

export default function GamesAccountPage() {
  return (
    <GamesPlayerPage pathname="/konto" title="Konto" icon={<UserRound />}>
      {process.env.NEXT_PUBLIC_GAMES_FIREBASE_ENABLED === '1' ? <GamesAccountClient /> : (
        <section className="rounded-2xl border bg-card p-5 text-card-foreground sm:p-8" aria-labelledby="games-account-status">
          <h2 id="games-account-status" className="font-headline text-2xl font-bold">Du spielst als Gast</h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            Games-Konten und die Synchronisierung zwischen Geräten sind noch nicht verfügbar.
            Deine Spielstände bleiben in diesem Browser, auf der Adresse, auf der du gespielt hast.
          </p>
          <Link href="/" prefetch={false} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 font-bold text-primary-foreground">
            Zur Spieleübersicht
          </Link>
        </section>
      )}
    </GamesPlayerPage>
  );
}
