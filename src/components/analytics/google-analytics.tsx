'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isIsolatedManagementHost } from '@/lib/management-hosts';
import { CONSENT_CHANGED, GA_MEASUREMENT_ID, googleAnalyticsAllowed } from '@/lib/analytics-consent';
import { clearGoogleAnalyticsCookies, ctaEventParams, gaDisableKey, trackGoogleEvent } from '@/lib/google-analytics';

type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } & Record<string, unknown>;

/** Loads Google Analytics 4 only after the current analytics consent, and switches it off again on withdrawal. */
export function GoogleAnalytics() {
  const pathname = usePathname();
  const [consentVersion, setConsentVersion] = useState(0);
  useEffect(() => {
    const changed = () => setConsentVersion(v => v + 1);
    window.addEventListener(CONSENT_CHANGED, changed);
    window.addEventListener('storage', changed);
    return () => { window.removeEventListener(CONSENT_CHANGED, changed); window.removeEventListener('storage', changed); };
  }, []);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_LOCAL_PREVIEW === 'true' || isIsolatedManagementHost(window.location.hostname)) return;
    const w = window as unknown as GtagWindow;
    let allowed = false;
    try { allowed = googleAnalyticsAllowed(window.localStorage); } catch { allowed = false; }
    if (!allowed) {
      w[gaDisableKey(GA_MEASUREMENT_ID)] = true;
      clearGoogleAnalyticsCookies(document, window.location.hostname, GA_MEASUREMENT_ID);
      return;
    }
    w[gaDisableKey(GA_MEASUREMENT_ID)] = false;
    if (!w.gtag) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () { w.dataLayer!.push(arguments); };
      w.gtag('js', new Date());
      w.gtag('config', GA_MEASUREMENT_ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
      document.head.appendChild(script);
    }
    // Path only: never send query strings (email links, tokens).
    w.gtag('event', 'page_view', { page_path: pathname, page_location: window.location.origin + pathname, page_title: document.title });
  }, [pathname, consentVersion]);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest('[data-ga-cta]') : null;
      const params = ctaEventParams(target?.getAttribute('data-ga-cta'), window.location.pathname);
      if (params) trackGoogleEvent(window as unknown as GtagWindow, 'guide_cta_click', params);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}
