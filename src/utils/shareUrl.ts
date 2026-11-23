export const CANONICAL_PUBLIC_ORIGIN = 'https://cegaajansphoto.com';

export function getPublicShareOrigin(): string {
  if (typeof window === 'undefined') return CANONICAL_PUBLIC_ORIGIN;
  const host = window.location.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.startsWith('ais-') ||
    host === 'cegaajansphoto.com' ||
    host === 'www.cegaajansphoto.com'
  ) {
    return CANONICAL_PUBLIC_ORIGIN;
  }
  return window.location.origin;
}
