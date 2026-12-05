import 'server-only';

import { cache } from 'react';
import { headers } from 'next/headers';
import { MarketingAuth } from '@/marketing/auth.mjs';
import { isAdminEmail } from './admin-allowlist';
import { ADMIN_HOST, isLocalHost, requestHost } from './admin-host-policy';
import { getAdminAuth } from './firebase-admin';
import { MANAGER_HOST } from './management-hosts';
import { getSession } from './session';
import { acceptsWorthaftMutation, worthaftManagementPhase } from './worthaft-management-policy';

export async function assertWorthaftMutationOrigin(): Promise<void> {
  if (!acceptsWorthaftMutation(await headers())) {
    throw new Error('Worthaft-Aktion nur auf der Verwaltungsadresse erlaubt.');
  }
}

/** Reuse the Studio cookie verifier and revocation/allowlist checks, never its
 * password path or the legacy admin cookie on the new host. Cache a successful
 * or denied lookup only in this request, not across editor actions.
 */
export const getWorthaftManagementSession = cache(async () => {
  const requestHeaders = await headers();
  const host = requestHost(requestHeaders);
  const phase = worthaftManagementPhase();
  if ((host === ADMIN_HOST && phase !== 'live') || (process.env.NODE_ENV !== 'production' && isLocalHost(host))) {
    return getSession();
  }
  if (host !== MANAGER_HOST || phase === 'legacy') return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  const auth = new MarketingAuth({
    secret,
    allowedEmail: isAdminEmail,
    currentUser: (email: string) => getAdminAuth().getUserByEmail(email),
    verifyPassword: () => { throw new Error('Studio-Anmeldung nur im Studio.'); },
    limit: () => false,
  });
  const session = await auth.session({ headers: requestHeaders }, MANAGER_HOST);
  if (!session || typeof session.uid !== 'string' || !session.uid) return null;
  return { user: { id: session.uid } };
});
