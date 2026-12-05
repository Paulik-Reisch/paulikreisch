import type { Metadata } from 'next';
import { Header } from '@/components/landing/header';
import { Footer } from '@/components/landing/footer';
import { WORTHAFT_CANONICAL } from '@/lib/games-host-policy';
import { LegacyWorthaftExport } from './legacy-worthaft-export';

export const metadata: Metadata = {
  title: 'Worthaft-Spielstand übertragen',
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: null,
  twitter: null,
};

export default function WorthaftTransferPage() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
        <h1 className="font-headline text-3xl font-bold sm:text-4xl">Worthaft-Spielstand mitnehmen</h1>
        <p>Öffne diese Seite in dem Browser, in dem du bisher auf paulikreisch.de gespielt hast. Lade dort deine Sicherung herunter. Dein alter Spielstand bleibt unverändert.</p>
        <LegacyWorthaftExport />
        <p>Öffne danach <a href={WORTHAFT_CANONICAL} className="font-semibold underline underline-offset-4">Worthaft auf Games</a> und wähle unter <strong>Einstellungen → Spiel → Spielstand sichern</strong> die Datei aus. Die Vorschau zeigt dir, was übernommen wird.</p>
      </main>
      <Footer />
    </>
  );
}
