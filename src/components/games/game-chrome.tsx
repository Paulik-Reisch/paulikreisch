import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import Link from 'next/link';
import { Gamepad2, Settings } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { PUBLIC_ORIGIN } from '@/lib/admin-host-policy';

const action = 'inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] border bg-background text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:size-11';

export function GameHeader({ title, icon, children }: { title: string; icon: ReactNode; children?: ReactNode }) {
  return (
    <header className="relative z-20 border-b bg-background text-foreground">
      <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-1 px-2.5 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          <a href={PUBLIC_ORIGIN} aria-label="Paulik und Reisch Startseite" className="flex min-h-11 shrink-0 items-center gap-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
            <Logo className="h-5 w-auto sm:h-8" />
            <span aria-hidden="true" className="whitespace-nowrap text-[13px] font-semibold sm:hidden">P &amp; R</span>
            <span className="hidden whitespace-nowrap text-base font-semibold sm:inline">Paulik &amp; Reisch</span>
          </a>
          <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />
          <h1 className="flex min-w-0 items-center gap-1 text-[13px] font-bold leading-tight sm:gap-2 sm:text-xl">
            <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center text-primary sm:size-7 [&>svg]:size-full [&>span]:!size-full">{icon}</span>
            {title}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link href="/games" aria-label="Alle Spiele" title="Alle Spiele" className={action}>
            <Gamepad2 aria-hidden="true" className="size-[18px]" />
          </Link>
          {children}
        </div>
      </div>
    </header>
  );
}

export const GameSettingsButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'>>(function GameSettingsButton(props, ref) {
  return <button ref={ref} className={action} type="button" aria-label="Einstellungen öffnen" title="Einstellungen" aria-haspopup="dialog" {...props}><Settings aria-hidden="true" className="size-[18px]" /></button>;
});
