import { GAMES_ORIGIN } from '@/lib/games-host-policy';
import { administerGamesAccount, GamesReleaseError, type AccountAction } from '@/lib/games-account/release-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'cache-control': 'no-store, private', 'x-robots-tag': 'noindex, nofollow' };

async function handle(request: Request, action: AccountAction): Promise<Response> {
  const reply = (code: string, status: number) => Response.json({ code }, { status, headers });
  if (process.env.GAMES_ACCOUNT_RELEASE !== '1') return reply('disabled', 404);
  if (request.headers.get('origin') !== GAMES_ORIGIN) return reply('unauthorized', 403);
  const authorization = request.headers.get('authorization') ?? '';
  if (authorization.length > 8192 || !/^Bearer [\w.-]+$/.test(authorization)) return reply('unauthorized', 401);
  try {
    await administerGamesAccount(action, authorization.slice(7));
    return new Response(null, { status: 204, headers });
  } catch (error) {
    const code = error instanceof GamesReleaseError ? error.code : 'unavailable';
    return reply(code, { unauthorized: 401, 'recent-login': 403, deleting: 409, disabled: 404, unavailable: 503 }[code]);
  }
}

export function POST(request: Request) { return handle(request, 'activate'); }
export function DELETE(request: Request) { return handle(request, 'erase'); }
