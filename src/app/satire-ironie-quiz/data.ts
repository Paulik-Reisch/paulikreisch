export type Kind = 'Ironie' | 'Satire' | 'Parodie';
export type QuizItem = { text: string; answer: Kind; why: string };
export const kinds: Kind[] = ['Ironie', 'Satire', 'Parodie'];
export const items: QuizItem[] = [
  { text: 'Es regnet seit Stunden, das Picknick fällt ins Wasser. Jemand sagt: „Na, wunderbares Wetter heute!“', answer: 'Ironie', why: 'Gesagt wird das Gegenteil des Gemeinten. Der Tonfall verrät, wie es wirklich gemeint ist.' },
  { text: 'Eine Meldung im ernsten Nachrichtenton: Die Stadt schützt ein Schlagloch als Naturdenkmal, weil die Reparatur zu teuer wäre.', answer: 'Satire', why: 'Ein echter Missstand wird übertrieben dargestellt, um Kritik daran sichtbar zu machen.' },
  { text: 'Ein Gedicht im Stil eines klassischen Balladen-Tons, nur geht es um das Warten an der Supermarktkasse.', answer: 'Parodie', why: 'Eine Parodie ahmt einen bekannten Stil oder ein bestimmtes Werk nach und verfremdet es komisch.' },
  { text: 'Die Kollegin verschüttet zum dritten Mal den Kaffee. Der Kollege sagt: „Du bist wirklich die Ruhe selbst.“', answer: 'Ironie', why: 'Die Aussage meint das Gegenteil. Es gibt keinen größeren gesellschaftlichen Zusammenhang, der kritisiert wird.' },
  { text: 'Ein erfundenes Handbuch erklärt in fünf Schritten, wie man jedes Formular so lange weiterreicht, bis niemand mehr zuständig ist.', answer: 'Satire', why: 'Das Handbuch überzeichnet ein bekanntes Verwaltungsproblem und kritisiert es dadurch.' },
  { text: 'Eine Sprecherin liest im Tonfall einer Abendnachrichtensendung ernst vor, dass ein einzelner Socken verschwunden ist, samt Sondersendung und Experten im Studio.', answer: 'Parodie', why: 'Hier wird vor allem ein Format nachgeahmt, die Nachrichtensendung, und seine Gesten werden komisch übertrieben.' },
  { text: 'Ein Sketch zeigt eine Ministerin, die auf jede Frage nur Floskeln antwortet, bis niemand mehr weiß, was sie beschlossen hat.', answer: 'Satire', why: 'Der Sketch überspitzt ein bekanntes Verhalten in der Politik und macht es dadurch angreifbar.' },
  { text: 'Der Kuchen ist schwarz verbrannt. Jemand sagt: „Das hast du ja super hingekriegt.“', answer: 'Ironie', why: 'Die Worte loben, gemeint ist Kritik. Der Gegensatz zur Lage macht die Ironie aus.' },
];
export function scoreOf(answers: (Kind | null)[]): number {
  return items.reduce((sum, item, i) => sum + (answers[i] === item.answer ? 1 : 0), 0);
}
