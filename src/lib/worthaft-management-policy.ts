import { ADMIN_HOST, isLocalHost, isSameOrigin, type RequestHeaders, requestHost } from './admin-host-policy';
import { MANAGER_HOST } from './management-hosts';

export const WORTHAFT_MANAGEMENT_PATH = '/worthaft';
export const WORTHAFT_MANAGEMENT_INTERNAL_PATH = '/worthaft-management-private';
const managerOrigin = `https://${MANAGER_HOST}`;

/** Stage the new route before emitting any durable, client-cached redirects. */
export function worthaftManagementPhase(): 'legacy' | 'staged' | 'live' {
  if (process.env.MARKETING_STUDIO_RELEASE !== 'structured-v1-accepted') return 'legacy';
  switch (process.env.WORTHAFT_MANAGEMENT_RELEASE) {
    case 'studio-v1-staged': return 'staged';
    case 'studio-v1-live': return 'live';
    default: return 'legacy';
  }
}

export function acceptsWorthaftMutation(headers: RequestHeaders, phase = worthaftManagementPhase()): boolean {
  const host = requestHost(headers);
  const local = process.env.NODE_ENV !== 'production' && isLocalHost(host);
  if (!host) return false;
  const allowed = local || (host === ADMIN_HOST && phase !== 'live') || (host === MANAGER_HOST && phase !== 'legacy');
  return allowed && isSameOrigin(headers.get('origin'), host, !local);
}

/**
 * Only Worthaft and the old admin homepage are in the verified cutover. Other
 * tools keep their legacy routes until a separate reviewed retirement decision.
 */
export function oldAdminWorthaftBookmark(pathname: string): URL | null {
  const path = (pathname.replace(/^\/admin(?=\/|$)/, '').replace(/\/$/, '') || '/');
  return path === '/' || path === '/worthaft' ? new URL(WORTHAFT_MANAGEMENT_PATH, managerOrigin) : null;
}
