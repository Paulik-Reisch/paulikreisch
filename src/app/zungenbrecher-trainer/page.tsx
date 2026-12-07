import Link from 'next/link';
import { Header } from '@/components/landing/header';
import { Footer } from '@/components/landing/footer';
import { pageMetadata } from '@/lib/page-metadata';
import { Trainer } from './trainer';
import styles from './trainer.module.css';

export const metadata = pageMetadata({
  title: 'Zungenbrecher-Trainer: deutlich sprechen üben',
  description: 'Kostenloser Zungenbrecher-Trainer: Schwierigkeit wählen, langsam starten, Tempo steigern und die Aussprache spielerisch verbessern.',
  path: '/zungenbrecher-trainer',
});

export default function Page() {
  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.main}>
        <p className={styles.eyebrow}>Kostenlos und ohne Anmeldung</p>
        <h1>Zungenbrecher-Trainer</h1>
        <p className={styles.lead}>Sprechen Sie den Satz zuerst langsam, dann schneller. Der Taktgeber hilft beim Tempo. Es wird nichts aufgenommen oder gespeichert.</p>
        <Trainer />
        <section className={styles.next} aria-labelledby="next">
          <h2 id="next">Mehr zum Thema</h2>
          <p>Wie Sie im Alltag deutlicher sprechen, steht im Ratgeber. Wer Neues zu Sprache und Alltag lesen möchte, bekommt es im Newsletter.</p>
          <p><Link href="/ratgeber/deutlich-sprechen">Zum Ratgeber „Deutlich sprechen“</Link> · <Link href="/nl">Newsletter abonnieren</Link></p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
