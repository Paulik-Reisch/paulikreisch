export type GuideNextStep = { kind: 'leseprobe' | 'buch' | 'newsletter' | 'tool'; href: string; label: string; text: string; button: string };

const leseprobe: GuideNextStep = { kind: 'leseprobe', href: '/leseprobe', label: 'Aus unserem Verlag', text: 'Gefällt dir der Ton? In der Leseprobe von „Hallo Welt“ geht es ein paar Seiten lang genau so weiter.', button: 'Zur Leseprobe' };
const buch: GuideNextStep = { kind: 'buch', href: '/shop', label: 'Aus unserem Verlag', text: 'Noch ein Geschenk mit Augenzwinkern? „Hallo Welt“ von Paulik & Reisch nimmt den Schulalltag satirisch auseinander.', button: 'Zum Buch' };
const newsletter: GuideNextStep = { kind: 'newsletter', href: '#newsletter', label: 'Nichts verpassen', text: 'Neue Ratgeber und Satire von Paulik & Reisch bekommst du auch per E-Mail. Kostenlos, jederzeit abbestellbar.', button: 'Zum Newsletter' };

const trainer: GuideNextStep = { kind: 'tool', href: '/zungenbrecher-trainer', label: 'Gleich ausprobieren', text: 'Üben Sie direkt weiter: Der kostenlose Zungenbrecher-Trainer hat drei Stufen und einen Taktgeber.', button: 'Zum Zungenbrecher-Trainer' };

const quiz: GuideNextStep = { kind: 'tool', href: '/satire-ironie-quiz', label: 'Gleich ausprobieren', text: 'Testen Sie, ob Sie Ironie, Satire und Parodie sicher auseinanderhalten: sieben kurze Beispiele mit Erklärung.', button: 'Zum Quiz' };
const checkliste: GuideNextStep = { kind: 'tool', href: '/knigge-checkliste', label: 'Gleich ausprobieren', text: 'Die wichtigsten Punkte zum Abhaken und Drucken: die kostenlose Business-Knigge-Checkliste.', button: 'Zur Checkliste' };

/** One next step per guide, chosen by topic: sample for language and school pillars, book for gifts, newsletter for the rest. */
export function guideNextStep(pillarSlug: string): GuideNextStep {
  if (pillarSlug === 'deutlich-sprechen') return trainer;
  if (pillarSlug === 'satire-ironie') return quiz;
  if (pillarSlug === 'business-knigge') return checkliste;
  if (['satire-schreiben', 'schulwitze', 'deutsche-sprache', 'schulalltag', 'typisch-deutsch'].includes(pillarSlug)) return leseprobe;
  if (['geschenk-lehrer', 'abiturgeschenk'].includes(pillarSlug)) return buch;
  return newsletter;
}
