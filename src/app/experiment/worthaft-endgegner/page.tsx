import type { Metadata, Viewport } from 'next';
import EndgegnerGame from './endgegner-game';

const title = 'Worthaft [Endgegner]';
const description = 'Zwölf Versuche. Sechs Minuten. Ein verdammt schweres Wort.';
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  alternates: { canonical: null },
  openGraph: { title, description, type: 'website' },
  twitter: { title, description, card: 'summary' },
};
export const viewport: Viewport = { themeColor: '#110607', colorScheme: 'dark' };

export default function EndgegnerPage() {
  return <EndgegnerGame />;
}
