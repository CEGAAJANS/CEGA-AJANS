export type WatermarkPattern = 'cegaajans' | 'diagonal' | 'center' | 'corner';
export type WatermarkColor = 'yellow' | 'white';

export interface WatermarkConfig {
  text: string;
  pattern: WatermarkPattern;
  opacity: number; // 0.15 - 0.75
  fontSize: number; // relative scale 18 - 54
  color: WatermarkColor;
  angle: number; // -45 to 45 deg
}

export interface PhotoExif {
  camera: string;
  lens: string;
  iso: string;
  aperture: string;
  shutter: string;
}

export interface PhotoItem {
  id: string;
  albumId: string;
  seqNum?: number;
  code?: string;
  photoNumber?: string;
  title: string;
  filename: string;
  thumbnailUrl?: string;
  previewUrl: string;
  originalUrl: string;
  isSeedAsset?: boolean;
  isSupabase?: boolean;
  width: number;
  height: number;
  fileSizeLabel: string;
  exif: PhotoExif;
  price: number; // Web / Sosyal Medya lisansı (₺)
  commercialPrice: number; // Ticari Baskı & Reklam lisansı (₺)
  createdAt: string;
}

export type ContentStatus = 'published' | 'draft';

export interface Album {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  shootDate: string;
  location: string;
  coverUrl: string;
  homeTeam?: string;
  awayTeam?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore?: string;
  awayScore?: string;
  photoCount?: number;
  pricePerPhoto?: number;
  bundlePrice: number;
  defaultPhotoPrice: number;
  visibility: 'public' | 'pin';
  status?: ContentStatus;
  viewCount?: number;
  accessPin?: string;
  watermarkConfig: WatermarkConfig;
  shareCount: number;
  createdAt: string;
  isSupabase?: boolean;
}

export type LicenseType = 'web' | 'commercial' | 'album_bundle';

export interface CartItem {
  id: string;
  type: 'photo' | 'album';
  photoId?: string;
  albumId: string;
  albumTitle?: string;
  league?: string;
  matchDate?: string;
  photoLabel?: string;
  title: string;
  subtitle: string;
  thumbnailUrl: string;
  licenseType: LicenseType;
  price: number;
}

export interface Order {
  id: string;
  customerName: string;
  customerEmail: string;
  company?: string;
  items: CartItem[];
  total: number;
  status: 'completed';
  downloadToken: string;
  createdAt: string;
}

export interface ContactSettings {
  whatsappPhone: string;
  instagramHandle: string;
  contactNote: string;
}

export interface AdSlot {
  id: string;
  name: string;
  sizeLabel: string;
  width: number;
  height: number;
  imageUrl?: string;
  linkUrl?: string;
  sponsorTitle?: string;
  backgroundColor?: string;
  objectFit?: 'cover' | 'contain';
}

export interface NewsArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  coverUrl: string;
  author: string;
  publishedAt: string;
  status?: ContentStatus;
  viewCount?: number;
  shareCount: number;
  albumId?: string;
  isSeedAsset?: boolean;
  isSupabase?: boolean;
}

export interface KtffLeagueOption {
  slug: string;
  name: string;
  shortName: string;
}

export interface KtffStandingRow {
  rank: number;
  team: string;
  logoUrl?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: string;
  points: number;
  zoneColor?: string;
}

export interface KtffTopScorerRow {
  id: string;
  leagueSlug: string;
  leagueName: string;
  rank: number;
  playerName: string;
  teamName: string;
  teamLogo?: string;
  goals: number;
  penalties?: number;
  matchesPlayed?: number;
}

export interface KtffMatchItem {
  id: string;
  leagueName?: string;
  leagueSlug?: string;
  dateLabel?: string;
  shortDate?: string;
  time: string;
  minute?: string;
  status?: string;
  isHalfTime?: boolean;
  halfTimeScore?: string;
  homeTeam: string;
  homeLogo?: string;
  awayTeam: string;
  awayLogo?: string;
  homeScore: string;
  awayScore: string;
  scoreText: string;
  regularScoreText?: string;
  penaltyScoreText?: string;
  isLive: boolean;
  isPlayed: boolean;
  matchUrl?: string;
  week?: number;
  stadium?: string;
  city?: string;
  events?: KtffMatchTimelineEvent[];
  referees?: KtffMatchOfficial[];
  officials?: KtffMatchOfficial[];
  lineups?: {
    home: KtffTeamLineup;
    away: KtffTeamLineup;
  };
  homeForm?: string[];
  awayForm?: string[];
  kickoffIso?: string;
  updatedAt?: string;
  manualOverride?: boolean;
}

export interface KtffLivePayload {
  source: 'supabase';
  publishedAt: string;
  liveMatches: KtffMatchItem[];
  todayMatches: KtffMatchItem[];
  recentResults: KtffMatchItem[];
  fetchedAt: string;
}

export interface KtffLeagueData {
  league: KtffLeagueOption;
  season: string;
  currentWeek: number;
  weeks: number[];
  byeTeam?: string;
  standings: KtffStandingRow[];
  fixtures: KtffMatchItem[];
  fetchedAt: string;
}

export interface KtffMatchTimelineEvent {
  minute: string;
  side: 'home' | 'away' | 'neutral';
  type: 'goal' | 'yellow-card' | 'red-card' | 'yellow-red-card' | 'substitution' | 'status';
  player?: string;
  playerOut?: string;
  playerIn?: string;
  detail?: string;
  scoreSnapshot?: string;
}

export interface KtffLineupPlayer {
  number: string;
  name: string;
  badges: string[];
}

export interface KtffTeamLineup {
  teamName: string;
  logoUrl?: string;
  starting: KtffLineupPlayer[];
  substitutes: KtffLineupPlayer[];
  staff: KtffLineupPlayer[];
}

export interface KtffMatchOfficial {
  role: string;
  name: string;
}

export interface KtffMatchDetail {
  id: string;
  matchNo: string;
  leagueLabel: string;
  dateTimeLabel: string;
  statusLabel: string;
  isLive: boolean;
  isPlayed: boolean;
  homeTeam: string;
  homeLogo?: string;
  awayTeam: string;
  awayLogo?: string;
  homeScore: string;
  awayScore: string;
  scoreText: string;
  regularScoreText?: string;
  penaltyScoreText?: string;
  homeForm: string[];
  awayForm: string[];
  events: KtffMatchTimelineEvent[];
  lineups: {
    home: KtffTeamLineup;
    away: KtffTeamLineup;
  };
  officials: KtffMatchOfficial[];
  venue?: {
    stadium: string;
    city?: string;
  };
  fetchedAt: string;
}

export interface MatchReminder {
  matchId: string;
  leagueName?: string;
  leagueSlug?: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  dateLabel?: string;
  time: string;
  kickoffAt?: number;
  notifyBeforeMinutes: number;
  notified: boolean;
  kickoffNotified?: boolean;
  halfTimeNotified?: boolean;
  secondHalfNotified?: boolean;
  extraTimeNotified?: boolean;
  extraTimeHtNotified?: boolean;
  extraTime2hNotified?: boolean;
  penaltiesNotified?: boolean;
  finishedNotified?: boolean;
  lastScore?: string;
  source?: 'manual' | 'favorite' | 'all';
  createdAt: string;
}

export interface MatchAlertNotification {
  id: string;
  matchId: string;
  type:
    | 'reminder'
    | 'kickoff'
    | 'goal'
    | 'halftime'
    | 'secondhalf'
    | 'extratime'
    | 'extratimeht'
    | 'extratime2h'
    | 'penalties'
    | 'fulltime'
    | 'test';
  title: string;
  body: string;
  leagueName?: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  scoreText?: string;
  createdAt: number;
}

export interface StudioState {
  albums: Album[];
  photos: PhotoItem[];
  orders: Order[];
  news: NewsArticle[];
  globalWatermark: WatermarkConfig;
  contactSettings: ContactSettings;
  adSlots: AdSlot[];
}
