export const FAVORITE_TEAM_STORAGE_KEY = 'cegaajans_favorite_team_v1';

export interface FavoriteTeamOption {
  name: string;
  logoUrl?: string;
  leagueName?: string;
  leagueSlug?: string;
}

export function normalizeFavoriteTeamName(raw?: string): string {
  return (raw || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isFavoriteTeamMatchName(
  teamName?: string,
  favoriteTeam?: string | null
): boolean {
  if (!teamName || !favoriteTeam) return false;
  return normalizeFavoriteTeamName(teamName) === normalizeFavoriteTeamName(favoriteTeam);
}

export function loadFavoriteTeam(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FAVORITE_TEAM_STORAGE_KEY);
    const trimmed = raw ? raw.trim() : '';
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function saveFavoriteTeam(teamName: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = teamName ? teamName.trim() : '';
    if (trimmed) {
      window.localStorage.setItem(FAVORITE_TEAM_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(FAVORITE_TEAM_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
