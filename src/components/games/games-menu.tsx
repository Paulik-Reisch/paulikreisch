'use client';

import { useRef, useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import Link from 'next/link';
import { Logo } from '@/components/ui/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { PUBLIC_ORIGIN } from '@/lib/admin-host-policy';

const button = 'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[10px] border-2 border-[#1d1a15] bg-white px-4 py-2 text-[0.9rem] font-semibold text-[#1d1a15] shadow-[0_3px_0_#1d1a15] transition-[transform,box-shadow,background-color] hover:-translate-y-px hover:bg-[#f7f2e7] hover:shadow-[0_4px_0_#1d1a15] active:translate-y-px active:shadow-[0_1px_0_#1d1a15] dark:border-[#6b6353] dark:bg-[#2a251e] dark:text-[#f2ede3] dark:shadow-[0_3px_0_#000000] dark:hover:bg-[#332d24] dark:hover:shadow-[0_4px_0_#000000] dark:active:shadow-[0_1px_0_#000000]';

/** Hamburger menu in the look of the landing page drawer. */
export function GamesMenu({ homeHref, mainHref }: { homeHref: string; mainHref: string }) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const Icon = open ? X : Menu;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={open ? 'Menü schließen' : 'Menü öffnen'}
          aria-expanded={open}
          className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#e8ddd0] bg-white text-[#1d1a15] shadow-sm transition-colors hover:bg-[#f7f2e7] dark:border-[#3a352d] dark:bg-[#2a251e] dark:text-[#f2ede3] dark:hover:bg-[#332d24]"
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#1a1815]/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={event => { event.preventDefault(); closeRef.current?.focus(); }}
          className="fixed right-3 top-3 z-50 flex h-auto max-h-[calc(100dvh-1.5rem)] w-[82vw] max-w-[340px] flex-col rounded-[24px] border border-[#e8ddd0] bg-[#fdf8ee]/95 shadow-[-12px_12px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl dark:border-[#3a352d] dark:bg-[#211d17]/95"
        >
          <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
          <div className="flex items-center justify-between border-b border-[#e8ddd0]/80 px-6 pb-4 pt-6 dark:border-[#3a352d]/80">
            <Link href={homeHref} onClick={() => setOpen(false)} className="flex items-center gap-2 text-[#1d1a15] dark:text-[#f2ede3]">
              <Logo className="h-7 w-auto" />
              <span className="font-headline text-[1.05rem] font-semibold">Games</span>
            </Link>
            <button
              ref={closeRef}
              type="button"
              aria-label="Menü schließen"
              onClick={() => setOpen(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#e8ddd0] bg-white text-[#1d1a15] shadow-sm dark:border-[#3a352d] dark:bg-[#2a251e] dark:text-[#f2ede3]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Hauptnavigation" className="flex flex-col gap-4 overflow-y-auto px-6 py-6">
            <a href={`${PUBLIC_ORIGIN}/`} className={button}>Startseite</a>
            <a href={mainHref} className={button}>Über Paulik &amp; Reisch <ArrowUpRight size={17} aria-hidden="true" /></a>
          </nav>
          <div className="flex items-center justify-between gap-3 border-t border-[#e8ddd0]/80 px-6 py-4 dark:border-[#3a352d]/80">
            <span className="text-[0.9rem] font-semibold text-[#1d1a15] dark:text-[#f2ede3]">Dunkelmodus</span>
            <ThemeToggle />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
