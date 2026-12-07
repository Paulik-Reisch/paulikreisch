import Link from 'next/link';
import { Header } from '@/components/landing/header';
import { Footer } from '@/components/landing/footer';
import { pageMetadata } from '@/lib/page-metadata';
import { Quiz } from './quiz';
import styles from './quiz.module.css';

export const metadata = pageMetadata({
  title: 'Satire oder Ironie? Das Quiz',
  description: 'Kostenloses Quiz: Erkennen Sie, ob ein Beispiel Ironie, Satire oder Parodie ist. Mit kurzer Erklärung zu jeder Antwort, ohne Anmeldung.',
  path: '/satire-ironie-quiz',
});

export default function Page() {
  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.main}>
        <p className={styles.eyebrow}>Kostenlos und ohne Anmeldung</p>
        <h1>Satire oder Ironie? Das Quiz</h1>
        <p className={styles.lead}>Sieben kurze Beispiele. Entscheiden Sie, ob es Ironie, Satire oder Parodie ist. Nach jeder Antwort steht eine kurze Erklärung. Es wird nichts gespeichert.</p>
        <Quiz />
        <section className={styles.next} aria-labelledby="next">
          <h2 id="next">Mehr zum Thema</h2>
          <p>Die Unterschiede ausführlicher erklärt, mit Beispielen und Merkhilfen, stehen im Ratgeber. Neues von Paulik und Reisch gibt es im Newsletter.</p>
          <p><Link href="/ratgeber/satire-ironie">Zum Ratgeber „Satire und Ironie“</Link> · <Link href="/nl">Newsletter abonnieren</Link></p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
