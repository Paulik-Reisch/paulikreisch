import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, Infinity as InfinityIcon } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import styles from './games.module.css';

const title = 'Games: Worthaft, Wikiland, Sudoku und Bits';
const description = 'Spiele tägliche Worträtsel, Wikipedia-Artikel zum Aufdecken und Sudoku. Oder löse jederzeit ein neues Bits-Logikrätsel.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: 'https://paulikreisch.de/games' },
  openGraph: {
    title,
    description,
    url: 'https://paulikreisch.de/games',
    type: 'website',
    locale: 'de_DE',
    siteName: 'Paulik & Reisch Games',
  },
  twitter: { card: 'summary', title, description },
};

type Game = {
  id: 'worthaft' | 'wikiland' | 'sudoku' | 'bits';
  title: string;
  href: string;
  kind: string;
  description: string;
};

const dailyGames: readonly Game[] = [
  {
    id: 'worthaft',
    title: 'Worthaft',
    href: '/worthaft',
    kind: 'Wortspiel',
    description: 'Fünf Buchstaben, sechs Versuche. Findest du das Wort des Tages?',
  },
  {
    id: 'wikiland',
    title: 'Wikiland',
    href: '/wikiland',
    kind: 'Wissensrätsel',
    description: 'Ein Wikipedia-Artikel ist geschwärzt. Rate Wörter, decke den Text auf und finde den Titel.',
  },
  {
    id: 'sudoku',
    title: 'Sudoku',
    href: '/sudoku',
    kind: 'Zahlenrätsel',
    description: 'Neun mal neun Felder. Wähle eine Schwierigkeit oder probiere die Diagonal-Variante.',
  },
];

const bits: Game = {
  id: 'bits',
  title: 'Bits',
  href: '/game-labs/bits',
  kind: 'Logikrätsel',
  description: 'Nur Nullen und Einsen. Drei Regeln reichen, um das Raster zu lösen. Starte so viele Runden, wie du willst.',
};

function HeroArt() {
  return (
    <svg className={styles.heroArt} viewBox="0 0 570 440" fill="none" aria-hidden="true">
      <path d="M75 328c84 87 259 94 368-5C552 224 552 76 471 44c-63-25-127 36-141 101-21 99 97 108 146 55" stroke="#a9beff" strokeOpacity=".62" strokeWidth="1.5" strokeDasharray="5 7"/>
      <circle cx="296" cy="214" r="141" fill="#ffffff" opacity=".10"/>
      <circle cx="296" cy="214" r="179" stroke="#bccbff" strokeOpacity=".26"/>
      <g transform="translate(113 100) rotate(-13 126 116)">
        <rect x="11" y="13" width="218" height="218" rx="26" fill="#102562" opacity=".5"/>
        <rect width="218" height="218" rx="26" fill="#fffdf3"/>
        <path d="M9 34a25 25 0 0 1 25-25h150a25 25 0 0 1 25 25v150a25 25 0 0 1-25 25H34a25 25 0 0 1-25-25Z" stroke="#151b36" strokeWidth="2"/>
        <path d="M31 84h156M31 136h156M84 30v157M136 30v157" stroke="#151b36" strokeWidth="2"/>
        <rect x="86" y="86" width="48" height="48" fill="#ffe04f"/>
        <g fill="#151b36" fontFamily="var(--font-inter), sans-serif" fontSize="33" fontWeight="700" textAnchor="middle">
          <text x="58" y="69">7</text><text x="110" y="69">2</text><text x="163" y="121">4</text>
          <text x="110" y="121">9</text><text x="58" y="174">3</text><text x="163" y="174">6</text>
        </g>
      </g>
      <g transform="translate(316 242) rotate(15 86 55)">
        <rect x="10" y="11" width="162" height="97" rx="23" fill="#102562" opacity=".62"/>
        <rect width="162" height="97" rx="23" fill="#ffe04f"/>
        <path d="M53 48h98" stroke="#151b36" strokeWidth="1.5" strokeOpacity=".28"/>
        <rect x="18" y="17" width="31" height="30" rx="7" fill="#151b36"/>
        <rect x="18" y="50" width="31" height="30" rx="7" fill="#151b36"/>
        <rect x="55" y="17" width="31" height="30" rx="7" fill="#fffdf3"/>
        <rect x="92" y="50" width="31" height="30" rx="7" fill="#173ba3"/>
        <rect x="92" y="17" width="31" height="30" rx="7" fill="#fffdf3"/>
        <g fill="#fffdf3" fontFamily="var(--font-inter), sans-serif" fontSize="20" fontWeight="700" textAnchor="middle">
          <text x="33.5" y="39">0</text><text x="33.5" y="72">1</text><text x="107.5" y="72">0</text>
        </g>
        <text x="71" y="39" fill="#151b36" fontFamily="var(--font-inter), sans-serif" fontSize="20" fontWeight="700" textAnchor="middle">1</text>
      </g>
      <g transform="translate(358 62) rotate(13 64 41)">
        <rect x="7" y="8" width="133" height="85" rx="21" fill="#102562" opacity=".65"/>
        <rect width="133" height="85" rx="21" fill="#c4d2ff"/>
        <path d="M23 27h50m-50 13h82M23 54h57" stroke="#112365" strokeWidth="8" strokeLinecap="round"/>
        <path d="m99 66 8 8 13-16" stroke="#112365" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
      <path d="M76 137v42m-21-21h42M510 130v38m-19-19h38M263 353v35m-17-18h34" stroke="#ffe04f" strokeWidth="5" strokeLinecap="round"/>
      <circle cx="98" cy="329" r="6" fill="#ffe04f"/><circle cx="426" cy="364" r="7" fill="#9ab6ff"/>
    </svg>
  );
}

function GameArt({ game }: { game: Game['id'] }) {
  if (game === 'worthaft') {
    const letters = [
      ['S', 'T', 'A', 'R', 'T'],
      ['S', 'P', 'I', 'E', 'L'],
    ];
    return (
      <div className={styles.wordArt}>
        {letters.map((row, i) => <div className={styles.wordRow} key={i}>
          {row.map((letter, j) => <span className={i === 1 ? j === 0 || j === 4 ? styles.wordAnswer : styles.wordHint : undefined} key={j}>{letter}</span>)}
        </div>)}
      </div>
    );
  }
  if (game === 'wikiland') {
    return (
      <div className={styles.wikiArt}>
        <div className={styles.wikiPaper}>
          <div className={styles.wikiStamp}>W</div>
          <div className={styles.wikiLines}>
            <span /><span /><span /><span /><span /><span />
            <strong>?</strong>
          </div>
        </div>
      </div>
    );
  }
  if (game === 'sudoku') {
    return (
      <div className={styles.sudokuArt}>
        {['7', '2', '', '', '9', '4', '3', '', '6'].map((digit, i) => <span className={i % 4 === 0 ? styles.sudokuAccent : undefined} key={i}>{digit}</span>)}
      </div>
    );
  }
  return (
    <div className={styles.bitsArt}>
      {['0', '1', '', '1', '1', '', '0', '0', '', '0', '1', ''].map((bit, i) => <span className={bit === '0' ? styles.bitZero : bit === '1' ? styles.bitOne : undefined} key={i}>{bit}</span>)}
    </div>
  );
}

function GameCard({ game }: { game: Game }) {
  return (
    <article className={styles.gameCard} data-game={game.id}>
      <Link className={styles.cardLink} href={game.href} aria-label={`${game.title} spielen`}>
        <div className={styles.preview} aria-hidden="true"><GameArt game={game.id} /></div>
        <div className={styles.gameBody}>
          <p className={styles.gameKind}>{game.kind}</p>
          <h3>{game.title}</h3>
          <p className={styles.gameDescription}>{game.description}</p>
          <span className={styles.gameLink} aria-hidden="true">
            Spielen <ArrowUpRight size={17} />
          </span>
        </div>
      </Link>
    </article>
  );
}

export default function GamesPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.navShell}>
          <Link className={styles.brand} href="/games" aria-label="Paulik & Reisch Games, zur Spieleübersicht">
            <Logo className={styles.logo} /><span>Games</span>
          </Link>
          <nav className={styles.navLinks} aria-label="Spieleübersicht">
            <a href="#taegliche-raetsel">Tägliche Rätsel</a>
            <a href="#freies-spiel">Freies Spiel</a>
          </nav>
          {process.env.NEXT_PUBLIC_GAMES_FIREBASE_ENABLED === '1' ? (
            <Link className={styles.mainSite} href="/konto">Games-Konto <ArrowRight size={17} aria-hidden="true" /></Link>
          ) : (
            <a className={styles.mainSite} href="https://paulikreisch.de/">
              <span>Paulik &amp; Reisch</span><ArrowUpRight size={17} aria-hidden="true" />
            </a>
          )}
        </div>
      </header>

      <main className={styles.shell} id="inhalt">
        <section className={styles.hero} aria-labelledby="games-title">
          <div className={styles.heroContent}>
            <h1 id="games-title">Zeit für eine<br className={styles.heroBreak} /> Denkpause<span>.</span></h1>
            <p>Wörter finden, Artikel aufdecken, Zahlen knacken. Such dir ein Rätsel aus und spiel in deinem Tempo.</p>
            <a className={styles.heroLink} href="#taegliche-raetsel">
              Tägliche Rätsel <ArrowDown size={18} aria-hidden="true" />
            </a>
          </div>
          <HeroArt />
        </section>

        <section className={styles.section} id="taegliche-raetsel" aria-labelledby="daily-title">
          <div className={styles.sectionHeading}>
            <div className={styles.sectionTitle}><CalendarDays size={23} aria-hidden="true" /><h2 id="daily-title">Tägliche Rätsel</h2></div>
            <p>Jeden Tag eine neue Runde.</p>
          </div>
          <div className={styles.dailyGrid}>
            {dailyGames.map(game => <GameCard key={game.id} game={game} />)}
          </div>
        </section>

        <section className={styles.section} id="freies-spiel" aria-labelledby="free-title">
          <div className={styles.sectionHeading}>
            <div className={styles.sectionTitle}><InfinityIcon size={25} aria-hidden="true" /><h2 id="free-title">Freies Spiel</h2></div>
            <p>Jederzeit eine neue Runde starten.</p>
          </div>
          <GameCard game={bits} />
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerShell}>
          <a href="https://paulikreisch.de/" className={styles.footerBrand}>Eine Spielesammlung von Paulik &amp; Reisch <ArrowRight size={16} aria-hidden="true" /></a>
          <nav aria-label="Rechtliches">
            <a href="https://paulikreisch.de/impressum">Impressum</a>
            <a href="https://paulikreisch.de/datenschutz">Datenschutz</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
