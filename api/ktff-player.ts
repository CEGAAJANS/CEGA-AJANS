import { lookupKtffPlayerLive } from './ktffPlayerScraper';

export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const name = (url.searchParams.get('name') || '').trim();
  const club = (url.searchParams.get('club') || '').trim();

  if (!name) {
    return new Response(JSON.stringify({ found: false, player: null }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  try {
    const player = await lookupKtffPlayerLive(name, club || undefined);
    return new Response(JSON.stringify({ found: Boolean(player), player }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      },
    });
  } catch {
    return new Response(JSON.stringify({ found: false, player: null }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}
