/** The documented switch that stops Google Analytics from collecting for one measurement ID. */
export const gaDisableKey = (measurementId: string) => `ga-disable-${measurementId}`;

/** Cookie names Google Analytics 4 sets for one measurement ID. */
export function googleAnalyticsCookieNames(measurementId: string): string[] {
  return ['_ga', `_ga_${measurementId.replace(/^G-/, '')}`];
}

/** Domains a first-party _ga cookie may sit on: the host and each parent domain. */
export function cookieDomains(hostname: string): string[] {
  const parts = hostname.split('.');
  const out: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(parts.slice(i).join('.'));
  return out;
}

export function clearGoogleAnalyticsCookies(doc: { cookie: string }, hostname: string, measurementId: string): void {
  for (const name of googleAnalyticsCookieNames(measurementId)) {
    doc.cookie = `${name}=; Max-Age=0; path=/`;
    for (const domain of cookieDomains(hostname)) doc.cookie = `${name}=; Max-Age=0; path=/; domain=${domain}`;
  }
}
