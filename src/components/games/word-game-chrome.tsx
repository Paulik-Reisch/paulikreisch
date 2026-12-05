import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PUBLIC_ORIGIN } from '@/lib/admin-host-policy';
import { WorthaftIcon } from '@/components/ui/icons/worthaft-icon';

export function WordGameHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 px-4 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <WorthaftIcon aria-hidden="true" className="h-6 w-6" /> Worthaft
        </h1>
        <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Alle Spiele
        </Link>
      </div>
    </header>
  );
}

export function WordGameFooter() {
  return (
    <footer className="border-t bg-background px-4 py-6 text-sm text-muted-foreground">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <a href={PUBLIC_ORIGIN}>Paulik &amp; Reisch</a>
        <nav className="flex flex-wrap gap-4" aria-label="Worthaft und Rechtliches">
          <Link href="/worthaft/ueber">Spielregeln</Link>
          <a href={`${PUBLIC_ORIGIN}/impressum`}>Impressum</a>
          <a href={`${PUBLIC_ORIGIN}/datenschutz`}>Datenschutz</a>
        </nav>
      </div>
    </footer>
  );
}
