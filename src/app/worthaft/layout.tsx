import type { Viewport } from 'next';
import { GamesHostNavigation } from '@/components/games/games-mobile-navigation';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#686868',
};

export default function WorthaftLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}<GamesHostNavigation pathname="/worthaft" /></>;
}
