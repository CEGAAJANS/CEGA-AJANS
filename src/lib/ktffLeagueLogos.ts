export const KTFF_FEDERATION_LOGO_URL = '/assets/leagues/ktff-crest.png';

const LEAGUE_LOGO_BY_SLUG: Record<string, string> = {
  'aksa-super-lig-163': '/assets/leagues/aksa-super-lig.webp',
  'aksa-1lig-164': '/assets/leagues/aksa-1-lig.webp',
  'aksa-a2-super-lig-165': '/assets/leagues/aksa-a2-super-lig.webp',
  'aksa-a2-1lig-166': '/assets/leagues/aksa-a2-1-lig.webp',
  'digiturk-kibris-btm-1lig-kirmizi-grup': '/assets/leagues/btm-1-lig.webp',
  'digiturk-kibris-btm-1lig-beyaz-grup': '/assets/leagues/btm-1-lig.webp',
  'u17-elit-lig-245': '/assets/leagues/u17-elit-lig.webp',
  'u17-bolgesel-lig-246': '/assets/leagues/u17-bolgesel-lig.webp',
  'u17-bolgesel-lig-1grup': '/assets/leagues/u17-bolgesel-lig.webp',
  'u17-bolgesel-lig-2grup': '/assets/leagues/u17-bolgesel-lig.webp',
  'u17-bolgesel-lig-3grup': '/assets/leagues/u17-bolgesel-lig.webp',
  'u17-bolgesel-lig-4grup': '/assets/leagues/u17-bolgesel-lig.webp',
  'digiturk-kibris-u17-bolgesel-lig-5grup': '/assets/leagues/u17-bolgesel-lig.webp',
  'kibris-kupasi': '/assets/leagues/kibris-kupasi.webp',
  'kibris-kupasi-10': '/assets/leagues/kibris-kupasi.webp',
  'ktff-super-kupa': '/assets/leagues/ktff-super-kupa.webp',
  'ahmed-sami-topcan-kupasi': '/assets/leagues/ahmed-sami-topcan-kupasi.webp',
  'kadinlar-super-kupa': '/assets/leagues/kadinlar-super-kupa.webp',
};

export function getKtffLeagueLogoUrl(slug?: string, name?: string): string {
  const s = (slug || '').trim().toLowerCase();
  const lowerName = (name || '').trim().toLocaleLowerCase('tr-TR');
  if (
    s === 'all' ||
    (!s &&
      (!lowerName ||
        lowerName === 'tümü' ||
        lowerName === 'tüm ligler' ||
        lowerName === 'all'))
  ) {
    return KTFF_FEDERATION_LOGO_URL;
  }
  if (s && LEAGUE_LOGO_BY_SLUG[s]) return LEAGUE_LOGO_BY_SLUG[s];

  const combined = `${s} ${lowerName}`.trim();

  if (combined.includes('a2') && combined.includes('süper')) {
    return LEAGUE_LOGO_BY_SLUG['aksa-a2-super-lig-165'];
  }
  if (combined.includes('a2') && (combined.includes('1. lig') || combined.includes('1lig'))) {
    return LEAGUE_LOGO_BY_SLUG['aksa-a2-1lig-166'];
  }
  if (combined.includes('süper lig') || combined.includes('super-lig')) {
    return LEAGUE_LOGO_BY_SLUG['aksa-super-lig-163'];
  }
  if (combined.includes('aksa') && (combined.includes('1. lig') || combined.includes('1lig'))) {
    return LEAGUE_LOGO_BY_SLUG['aksa-1lig-164'];
  }
  if (combined.includes('btm')) {
    return LEAGUE_LOGO_BY_SLUG['digiturk-kibris-btm-1lig-kirmizi-grup'];
  }
  if (combined.includes('u17') && combined.includes('elit')) {
    return LEAGUE_LOGO_BY_SLUG['u17-elit-lig-245'];
  }
  if (combined.includes('u17')) {
    return LEAGUE_LOGO_BY_SLUG['u17-bolgesel-lig-246'];
  }
  if (combined.includes('süper kupa') || combined.includes('super-kupa')) {
    return combined.includes('kadın') || combined.includes('kadin')
      ? LEAGUE_LOGO_BY_SLUG['kadinlar-super-kupa']
      : LEAGUE_LOGO_BY_SLUG['ktff-super-kupa'];
  }
  if (combined.includes('kıbrıs kupas') || combined.includes('kibris-kupas')) {
    return LEAGUE_LOGO_BY_SLUG['kibris-kupasi'];
  }
  if (combined.includes('topcan')) {
    return LEAGUE_LOGO_BY_SLUG['ahmed-sami-topcan-kupasi'];
  }

  return KTFF_FEDERATION_LOGO_URL;
}
