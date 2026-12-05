import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { requestHost } from '@/lib/admin-host-policy';
import { MANAGER_HOST } from '@/lib/management-hosts';
import { getWorthaftManagementSession } from '@/lib/worthaft-management-session';
import { worthaftManagementPhase } from '@/lib/worthaft-management-policy';
import { Logo } from '@/components/ui/logo';
import { WorthaftEditorPage } from '@/app/admin/worthaft/editor-page';
import '../admin/admin.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Worthaft verwalten',
  robots: { index: false, follow: false, noarchive: true },
  alternates: { canonical: null },
};

export default async function WorthaftManagementPage() {
  if (requestHost(await headers()) !== MANAGER_HOST || worthaftManagementPhase() === 'legacy') notFound();
  const session = await getWorthaftManagementSession();
  return <div className="admin-shell min-h-screen">
    <header className="border-b px-5 py-4">
      <Link href="/" prefetch={false} className="flex items-center gap-3 font-semibold"><Logo className="h-7 w-auto" /> Zur Verwaltung</Link>
    </header>
    <main className="admin-main">
      {session ? <WorthaftEditorPage /> : <section className="mx-auto max-w-xl space-y-4 rounded-xl border p-6">
        <h1 className="font-headline text-3xl font-bold">Worthaft verwalten</h1>
        <p>Bitte melde dich mit deinem freigegebenen Konto im Marketingstudio an.</p>
        <Link href="/" prefetch={false} className="inline-block underline">Zum Marketingstudio</Link>
      </section>}
    </main>
  </div>;
}
