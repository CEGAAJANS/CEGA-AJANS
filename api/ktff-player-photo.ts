import { fetchKtffPlayerPhoto } from './ktffPlayerScraper';

export const config = {
  runtime: 'edge',
};

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const rawPhotoUrl = (url.searchParams.get('url') || '').trim();

  if (!rawPhotoUrl) {
    return new Response('Missing url parameter', { status: 400 });
  }

  const result = await fetchKtffPlayerPhoto(rawPhotoUrl);
  if (!result) {
    return new Response('Photo unavailable', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  return new Response(result.bytes, {
    status: 200,
    headers: {
      'Content-Type': result.contentType,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
