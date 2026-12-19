export const KTFF_FEDERATION_LOGO_URL =
  'https://ktff.org/storage/settings/branding/site-logo.png';

const LEAGUE_LOGO_BY_SLUG: Record<string, string> = {
  'aksa-super-lig-163':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/d0/82e98f64-202b-4054-bb2c-27f3f8df4e37-canonical.webp',
  'aksa-1lig-164':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/a2/2b171359-4d7f-426e-ab5f-8a10029ab19d-canonical.webp',
  'aksa-a2-super-lig-165':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/d0/508f52e6-2198-4bea-862d-3989d7eaaeb6-canonical.webp',
  'aksa-a2-1lig-166':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/8c/7de7df65-1929-4099-a23b-4953a90f1a9c-canonical.webp',
  'digiturk-kibris-btm-1lig-kirmizi-grup':
    'https://ktff.org/storage/uploads/media/2026/10/2b65e9c4-4e7e-49fe-8a21-f47da2cb4dff.webp',
  'digiturk-kibris-btm-1lig-beyaz-grup':
    'https://ktff.org/storage/uploads/media/2026/10/2b65e9c4-4e7e-49fe-8a21-f47da2cb4dff.webp',
  'u17-elit-lig-245':
    'https://ktff.org/storage/uploads/media/2026/10/f849e1e3-25ee-452b-b512-0dede163ad5f.webp',
  'u17-bolgesel-lig-246':
    'https://ktff.org/storage/uploads/media/2026/10/857de789-01e2-45c3-9a48-955d014d61db.webp',
  'u17-bolgesel-lig-1grup':
    'https://ktff.org/storage/uploads/media/2026/10/857de789-01e2-45c3-9a48-955d014d61db.webp',
  'u17-bolgesel-lig-2grup':
    'https://ktff.org/storage/uploads/media/2026/10/857de789-01e2-45c3-9a48-955d014d61db.webp',
  'u17-bolgesel-lig-3grup':
    'https://ktff.org/storage/uploads/media/2026/10/857de789-01e2-45c3-9a48-955d014d61db.webp',
  'u17-bolgesel-lig-4grup':
    'https://ktff.org/storage/uploads/media/2026/10/857de789-01e2-45c3-9a48-955d014d61db.webp',
  'digiturk-kibris-u17-bolgesel-lig-5grup':
    'https://ktff.org/storage/uploads/media/2026/10/857de789-01e2-45c3-9a48-955d014d61db.webp',
  'kibris-kupasi':
    'https://ktff.org/storage/uploads/media/2026/11/dbd9db30-d4bb-462a-a21a-1b3b56957558.webp',
  'kibris-kupasi-10':
    'https://ktff.org/storage/uploads/media/2026/11/dbd9db30-d4bb-462a-a21a-1b3b56957558.webp',
  'ktff-super-kupa':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/d0/9f1ff0cb-23e3-497a-9a12-24810f675dfb-canonical.webp',
  'ahmed-sami-topcan-kupasi':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/3e/726159da-7e99-4087-8655-60192be7a95b-canonical.webp',
  'kadinlar-super-kupa':
    'https://ktff.org/storage/uploads/competitions/legacy-mssql/15/072b4b30-ac84-4c32-9563-7a3bc9e08fef-canonical.webp',
};

export function getKtffLeagueLogoUrl(slug?: string, name?: string): string {
  const s = (slug || '').trim().toLowerCase();
  if (!s || s === 'all') return KTFF_FEDERATION_LOGO_URL;
  if (LEAGUE_LOGO_BY_SLUG[s]) return LEAGUE_LOGO_BY_SLUG[s];

  const lowerName = (name || '').toLocaleLowerCase('tr-TR');
  const combined = `${s} ${lowerName}`;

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
