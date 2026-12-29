/**
 * Single articles that were folded into their topical hubs on 2026-12-29.
 *
 * The redirect lives in `middleware.ts`, not in `next.config.ts`: Firebase App
 * Hosting rewrites next.config.ts during its build ("Overriding Next Config to
 * add configs optimized for Firebase App Hosting"), so config redirects are not
 * a dependable place for URLs that must keep working. The build failed on
 * 2026-12-29 exactly because of that rewrite, which is why this moved here.
 *
 * Keep the hubs as the targets; they own the topic and their own canonical.
 */
export const legacyGuideRedirects: Record<string, string> = {
  '/ratgeber/typisch-deutsch/karneval-erklaerung': '/ratgeber/karneval',
  '/ratgeber/typisch-deutsch/deutsche-brot-sorten': '/ratgeber/brot',
  '/ratgeber/etikette/business-knigge': '/ratgeber/business-knigge',
};

/** Target for a removed article path, with or without a trailing slash. */
export function legacyGuideRedirect(path: string): string | undefined {
  return legacyGuideRedirects[path.replace(/\/+$/, '')];
}
