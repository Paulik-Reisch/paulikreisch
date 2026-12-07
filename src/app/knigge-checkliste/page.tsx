import Link from 'next/link';
import { Header } from '@/components/landing/header';
import { Footer } from '@/components/landing/footer';
import { pageMetadata } from '@/lib/page-metadata';
import { Checkliste } from './checkliste';
import styles from './checkliste.module.css';

export const metadata = pageMetadata({
  title: 'Business-Knigge Checkliste für den Alltag',
  description: 'Kostenlose Business-Knigge-Checkliste: Begrüßung, Meeting, E-Mail, Essen und Small Talk zum Abhaken und Drucken. Ohne Anmeldung.',
  path: '/knigge-checkliste',
});

export default function Page() {
  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.main}>
        <p className={styles.eyebrow}>Kostenlos und ohne Anmeldung</p>
        <h1>Business-Knigge Checkliste</h1>
        <p className={styles.lead}>Die wichtigsten Punkte für Begrüßung, Meeting, E-Mail, Essen und Small Talk zum Abhaken. Die Hinweise sind Faustregeln, in Ihrer Branche oder Firma kann es Abweichungen geben. Es wird nichts gespeichert.</p>
        <Checkliste />
        <section className={styles.next} aria-labelledby="next">
          <h2 id="next">Mehr zum Thema</h2>
          <p>Hintergründe und Beispiele zu jedem Punkt stehen im Ratgeber. Neues von Paulik und Reisch gibt es im Newsletter.</p>
          <p><Link href="/ratgeber/business-knigge">Zum Ratgeber „Business-Knigge“</Link> · <Link href="/nl">Newsletter abonnieren</Link></p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
