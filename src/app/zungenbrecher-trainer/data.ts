export type Twister = { text: string; focus: string; level: 1 | 2 | 3 };
export const twisters: Twister[] = [
  { text: 'Fischers Fritz fischt frische Fische.', focus: 'f und sch', level: 1 },
  { text: 'Blaukraut bleibt Blaukraut und Brautkleid bleibt Brautkleid.', focus: 'bl, br und kr', level: 1 },
  { text: 'Der Cottbuser Postkutscher putzt den Cottbuser Postkutschkasten.', focus: 'k, p und t', level: 2 },
  { text: 'Zwischen zwei Zwetschgenzweigen zwitschern zwei zwitschernde Schwalben.', focus: 'z und zw', level: 2 },
  { text: 'Esel essen Nesseln nie, Nesseln essen Esel nie.', focus: 'n, s und e', level: 1 },
  { text: 'Hinter Hermann Hannes Haus hängen hundert Hemden raus.', focus: 'h', level: 1 },
  { text: 'Kleine Kinder können keine kleinen Kirschkerne knacken.', focus: 'k und kn', level: 1 },
  { text: 'Wenn Fliegen hinter Fliegen fliegen, fliegen Fliegen Fliegen nach.', focus: 'fl und f', level: 2 },
  { text: 'Acht alte Ameisen aßen am Abend Ananas.', focus: 'a-Vokale', level: 1 },
  { text: 'Der dicke Dachdecker deckte das dicke Dach.', focus: 'd', level: 1 },
  { text: 'Brautkleid bleibt Brautkleid, Blaukraut bleibt Blaukraut, und Bürsten mit weißen Borsten bürsten besser.', focus: 'b, br und bl', level: 3 },
  { text: 'Ein schneeweißer Schwan schwimmt schweigend, während sechsundsechzig Schwäne schwatzen.', focus: 'sch, schw und s', level: 3 },
];
export function nextTwister(levelMax: 1 | 2 | 3, current: number): number {
  const pool = twisters.map((t, i) => ({ t, i })).filter(({ t, i }) => t.level <= levelMax && i !== current);
  return pool[Math.floor(Math.random() * pool.length)].i;
}
