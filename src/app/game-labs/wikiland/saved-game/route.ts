import type { NextRequest } from 'next/server';
import { readWikiGameCookies, serializeWikiGame, WIKI_COOKIE } from '@/lib/wikiland-storage';

export function GET(request: NextRequest) {
  const cookies = new Map(request.cookies.getAll().map(({ name, value }) => [name, value]));
  const game = readWikiGameCookies(cookies);
  const headers = { 'Cache-Control': 'private, no-store' };
  return game
    ? new Response(serializeWikiGame(game), { headers })
    : new Response(null, { status: cookies.has(`${WIKI_COOKIE}_0`) ? 422 : 204, headers });
}
