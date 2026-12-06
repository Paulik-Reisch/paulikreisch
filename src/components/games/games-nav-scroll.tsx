'use client';

import { useEffect } from 'react';

/** Hides the bottom games bar while scrolling down and shows it again on scroll up. */
export function GamesNavScroll() {
  useEffect(() => {
    const root = document.documentElement;
    let last = window.scrollY;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY);
      const delta = y - last;
      if (y < 24 || delta < -6) root.removeAttribute('data-games-nav');
      else if (delta > 6) root.setAttribute('data-games-nav', 'hidden');
      if (Math.abs(delta) > 6 || y < 24) last = y;
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); root.removeAttribute('data-games-nav'); };
  }, []);
  return null;
}
