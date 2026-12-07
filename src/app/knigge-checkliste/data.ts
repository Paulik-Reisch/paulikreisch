export type Group = { title: string; items: string[] };
export const groups: Group[] = [
  { title: 'Begrüßung und Vorstellung', items: ['Zur Begrüßung Blickkontakt halten und freundlich lächeln.', 'Den eigenen Namen deutlich nennen, wenn man sich vorstellt.', 'Im Zweifel beim „Sie“ bleiben, bis das „Du“ angeboten wird.', 'Visitenkarten oder Kontaktdaten höflich und ohne Eile austauschen.'] },
  { title: 'Pünktlichkeit und Meeting', items: ['Fünf Minuten vor Beginn bereit sein.', 'Bei Verspätung kurz vorher Bescheid geben.', 'Das Handy lautlos stellen und wegstecken.', 'Andere ausreden lassen und beim Thema bleiben.', 'Nach dem Termin die Ergebnisse kurz schriftlich festhalten.'] },
  { title: 'E-Mail und Telefon', items: ['Mit einer passenden Anrede beginnen und mit einem Gruß enden.', 'Einen klaren Betreff wählen.', 'Auf Mails in der Regel innerhalb von ein bis zwei Arbeitstagen antworten.', 'Am Telefon zuerst Namen und Firma nennen.'] },
  { title: 'Essen mit Geschäftspartnern', items: ['Erst anfangen zu essen, wenn alle bedient sind oder der Gastgeber beginnt.', 'Das Handy bleibt in der Tasche.', 'Bei der Bestellung auf einen mittleren Preisrahmen achten.', 'Wer eingeladen hat, bezahlt in der Regel. Das vorher klären, wenn unklar.'] },
  { title: 'Small Talk', items: ['Unverfängliche Themen wählen, etwa Anreise, Wetter, Branche oder Hobbys.', 'Offene Fragen stellen und wirklich zuhören.', 'Politik, Religion und Gehalt eher vermeiden.', 'Ein Gespräch freundlich beenden und für den Austausch danken.'] },
];
export const total = groups.reduce((n, g) => n + g.items.length, 0);
