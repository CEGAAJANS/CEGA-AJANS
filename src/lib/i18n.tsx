import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Language = 'tr' | 'en';

export const LANGUAGE_STORAGE_KEY = 'cegaajans_language';

export function loadSavedLanguage(): Language {
  if (typeof window === 'undefined') return 'tr';
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return saved === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
}

export function saveLanguage(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

const translations = {
  tr: {
    // Navigation
    navHome: 'Ana Sayfa',
    navAlbums: 'Albümler',
    navAlbumsPage: 'Albümler Sayfası',
    navLeaguesStandings: 'Fikstürler & Puan Durumu',
    navLeaguesStandingsFull: 'Fikstürler & Puan Durumu',
    navNews: 'Haberler',
    navMyCart: 'Sepetim',
    navSettings: 'Ayarlar',
    navInstallApp: 'Uygulamayı Yükle',
    navInstallAppFull: 'CegaAjans Uygulamasını Yükle',
    navBackHome: 'Ana Sayfaya Dön',
    navOpenMenu: 'Menüyü aç',
    navCloseMenu: 'Menüyü kapat',
    quickAccessLabel: 'Hızlı Erişim Menüsü',
    quickAlbumsSubtitle: 'Maç fotoğraf albümlerini incele',
    quickNewsSubtitle: 'Güncel KKTC spor haberleri',
    quickKtffSubtitle: 'Canlı skor, fikstür & tablolar',

    // Settings Modal
    settingsTitle: 'Ayarlar',
    settingsSubtitle: 'Görünüm, dil ve maç bildirim tercihleriniz otomatik kaydedilir',
    settingsAppearanceTitle: 'Görünüm & Tema',
    settingsDarkMode: 'Karanlık Mod',
    settingsDarkModeDesc: 'Koyu siyah tonlar',
    settingsLightMode: 'Aydınlık Mod',
    settingsLightModeDesc: 'Temiz açık tonlar',
    settingsAccentColor: 'Vurgu Rengi',
    settingsReset: 'Sıfırla',
    settingsLanguageTitle: 'Dil Seçimi',
    settingsLanguageDesc: 'Site arayüz dili anında güncellenir',
    settingsNotificationsTitle: 'Tüm Maç Bildirimleri',
    settingsNotificationsDesc: 'Listedeki tüm canlı ve yaklaşan maçlar için anlık bildirim',
    settingsAllNotifOn: 'Tüm Maç Bildirimleri Açık',
    settingsAllNotifOff: 'Tüm Maç Bildirimlerini Aç',
    settingsAllNotifToggleOn: 'Tüm Maç Bildirimlerini Kapat',
    settingsAllNotifToggleOff: 'Tüm Maç Bildirimlerini Aç',
    settingsAllNotifActiveBadge: 'Aktif',
    settingsAllNotifPassiveBadge: 'Kapalı',
    settingsDone: 'Tamam',
    close: 'Kapat',

    // Toasts
    toastAllNotifEnabled: 'Tüm maç bildirimleri açıldı ✓',
    toastAllNotifDisabled: 'Tüm maç bildirimleri kapatıldı',
    toastMatchNotifEnabled: 'Maç bildirimleri açıldı ✓',
    toastMatchNotifDisabled: 'Maç bildirimleri kapatıldı',
    toastNotifDenied: 'Bildirim izni reddedildi. Tarayıcı ayarlarından bildirimlere izin verin.',
    toastReminderRemoved: 'Maç hatırlatıcısı kaldırıldı.',
    toastRemindersCleared: 'Tüm maç hatırlatıcıları temizlendi.',

    // Live Score Bar & Reminders
    liveScoreTracker: 'Canlı Skor Takip',
    weeklyMatchesAndResults: 'Haftanın Maçları ve Sonuçlar',
    weeklyMatchesShort: 'Haftanın Maçları',
    liveBadge: 'CANLI',
    addReminder: 'Hatırlatıcı Ekle',
    standings: 'Puan Durumu',
    standingsAndLeagues: 'Fikstürler & Puan Durumu',
    leagues: 'Ligler',
    refresh: 'Yenile',
    retry: 'Tekrar Dene',
    remind: 'Hatırlat',
    reminding: 'Hatırlatılıyor',
    reminders: 'Hatırlatıcılar',
    activeReminders: 'Aktif Hatırlatıcılar',
    clearAll: 'Tümünü Temizle',
    remove: 'Kaldır',
    liveNotifModalTitle: 'Canlı Skor & Maç Bildirimleri',
    liveNotifModalSubtitle: 'Maç başlangıcı, gol ve skor değişimlerinde sesli + görsel bildirim',
    testNotifDesc: 'Sesli ve görsel bildirim sistemini test edin',
    sendTestNotif: 'Test Bildirimi Gönder',
    allMatchesNotifBannerDesc: 'Tek dokunuşla tüm maçlara bildirim kur',
    tapForDetails: 'Detaylar için dokunun',
    matchCenter: 'Maç Merkezi',
    noMatchesListed: 'Şu an listelenecek maç bulunmuyor.',
    loadingScores: 'Canlı skor ve maç verileri yükleniyor...',
    openLeagueCenterHint: 'Güncel maç programı ve skorlar için lig merkezini açın.',
    mobileEmptyScoresHint: 'Güncel maç programı ve puan durumu için dokunun.',

    // Home Live Scores Section
    liveScoreCenter: 'Canlı Skor Merkezi',
    liveScoresAndAllMatches: 'Canlı Skorlar ve Tüm Karşılaşmalar',
    all: 'Tümü',
    todayTab: 'Bugün',
    upcomingTab: 'Yaklaşanlar',
    finishedTab: 'Tamamlananlar',
    lastWeekNote: 'Son 7 gün',
    liveNowStrip: 'Şu An Canlı',
    otherLeagues: 'Diğer Ligler',
    searchMatchPlaceholder: 'Takım veya maç ara...',
    clearFilters: 'Filtreleri Temizle',
    noSearchResults: 'Aramanızla eşleşen karşılaşma bulunamadı.',
    remindingShort: 'Aktif',
    tapToExpandLeague: 'Açmak için dokunun',
    liveMatchesSection: 'Canlı Maçlar',
    matchesAndResultsSection: 'Maçlar & Sonuçlar',
    noMatchesSubtext: 'Veritabanına yeni karşılaşma eklendiğinde burada anlık olarak görünecektir.',

    // Favorite Team
    favoriteTeam: 'Favori Takımım',
    favoriteTeamShort: 'Favorim',
    selectFavoriteTeam: 'Favori Takım Seç',
    changeFavoriteTeam: 'Takımı Değiştir',
    clearFavoriteTeam: 'Favoriyi Kaldır',
    onlyFavoriteTeamMatches: 'Sadece Favorim',
    favoriteTeamPickerTitle: 'Favori Takımını Seç',
    favoriteTeamPickerDesc: 'Üyelik veya giriş gerekmez; seçim bu cihazda saklanır, takımının yaklaşan tüm maçları otomatik takip edilir ve skor tablosunda öne çıkarılır.',
    favoriteTeamSearchPlaceholder: 'Takım adı yazarak ara...',
    favoriteTeamNoResults: 'Aramanızla eşleşen takım bulunamadı.',
    favoriteTeamActiveHint: 'Maçları otomatik hatırlatılır & tabloda vurgulanır',
    favoriteTeamNextMatch: 'Sıradaki Maç',
    favoriteTeamLastMatch: 'Son Maç',
    toastFavoriteTeamSelected: 'favori takım seçildi — maçları otomatik hatırlatılacak',
    toastFavoriteTeamVisualOnly: 'favori takım seçildi (bildirim izni kapalı olduğu için görsel takip aktif).',
    toastFavoriteTeamCleared: 'Favori takım seçimi kaldırıldı.',

    // Match Status & Match Detail Modal
    fullTime: 'Maç Sonucu',
    fullTimeShort: 'MS',
    regularTimeLabel: 'Normal Süre',
    extraTimeBadge: 'UZT',
    penaltyBadge: 'PEN',
    advancedRoundBadge: 'TUR ATLADI',
    championRoundBadge: 'ŞAMPİYON',
    halfTime: 'Devre Arası',
    halfTimeShort: 'İY',
    extraTimeBreak: 'Uzatma Devre Arası',
    extraTimeBreakShort: 'UZT İY',
    extraTimeDivider: 'Uzatmalar',
    extraTimeDividerShort: 'UZT',
    shootoutTitle: 'Seri Penaltı Atışları',
    shootoutSubtitle: 'Penaltı serisi vuruşları',
    scoredPenaltyLabel: 'Gol',
    missedPenaltyLabel: 'Kaçırdı',
    cupRoundPenaltiesTitle: 'Kupa Turu (Penaltı Atışları)',
    cupRoundExtraTimeTitle: 'Kupa Turu (Uzatma)',
    regularTimeCompact: '90 DK:',
    winnerBadgeLabel: 'Tur Atladı',
    championBadgeLabel: 'Şampiyon',
    scheduled: 'Programda',
    notStarted: 'Başlamadı',
    playing: 'Oynanıyor',
    matchEvents: 'Maç Olayları',
    lineups: 'Kadrolar',
    venueAndReferees: 'Maç Detayları',
    minuteByMinute: 'Dakika Dakika Maç Akışı',
    eventsCount: 'Olay',
    noEventsLive: 'Henüz kayıtlı gol veya kart olayı bulunmuyor.',
    noEventsPlayed: 'Kayıtlı maç olayı bulunmuyor.',
    matchNotStartedYet: 'Karşılaşma henüz başlamadı.',
    eventsLiveHint:
      'Maç sırasında goller, sarı/kırmızı kartlar ve devre bilgileri gerçek zamanlı olarak burada gösterilecektir.',
    lineupsNotAnnounced: 'Kadrolar henüz açıklanmadı.',
    lineupsHint: 'Resmi ilk 11 ve yedek listeleri yayınlandığında burada listelenir.',
    stadiumAndMatchInfo: 'Stadyum & Maç Bilgisi',
    venueDetailsSubtitle: 'Saha ve Organizasyon Detayları',
    matchDetailsHeader: 'Karşılaşma Detayları',
    stadiumLabel: 'Saha / Stadyum',
    notSpecified: 'Belirtilmedi',
    refereesAndOfficials: 'Hakemler ve Görevliler',
    officialsSubtitle: 'Resmi Görevli Ekibi',
    officialsCount: 'Görevli',
    refereeSquad: 'Hakem Kadrosu',
    peopleCount: 'Kişi',
    noRefereesYet: 'Hakem atama bilgisi henüz bulunmuyor.',
    noRefereesHint: 'Atamalar açıklandığında görevli listesi burada görünür.',
    liveMatchDataNote: 'Anlık karşılaşma verileri',
    minutesBefore30: '30 dk önce',
    minutesBefore15: '15 dk önce',
    atKickoff: 'Maç saatinde',
    goToLeagueStandings: 'Lig Puan Durumuna Git',

    // Leagues & Standings Page
    footballLeagueCenter: 'Futbol Lig Merkezi',
    seasonLabel: '2026-2027 Sezonu',
    leaguesStandingsResultsTitle: 'Fikstürler & Puan Durumu ve Maç Sonuçları',
    allLeagues: 'Tüm Ligler',
    overviewTab: 'Genel Bakış',
    selectLeagueLabel: 'Lig Seç',
    allWeeks: 'Tüm Haftalar',
    viewFullTable: 'Tam Tablo',
    searchTeamPlaceholder: 'Takım ara...',
    fixturesAndResults: 'Fikstür & Sonuçlar',
    allLeaguesStandings: 'Tüm Ligler Puan Durumu',
    teams: 'Takım',
    colTeam: 'Takım',
    colPlayed: 'O',
    colWon: 'G',
    colDrawn: 'B',
    colLost: 'M',
    colGF: 'A',
    colGA: 'Y',
    colGD: 'AV',
    colPts: 'P',
    topScorers: 'Gol Kralları',
    colPlayer: 'Oyuncu',
    colClub: 'Kulüp',
    colGoals: 'Gol',
    colPenalties: 'Pen.',
    noTopScorersYet: 'Bu lig için gol krallığı verisi henüz senkronize edilmedi.',
    noTopScorersHint: 'Canlı veri akışı güncellendiğinde gol kralları burada otomatik listelenir.',
    officialStandings: 'Resmi Puan Tablosu',
    computedStandings: 'Maçlardan Hesaplanan',
    updateData: 'Verileri Güncelle',
    liveMatchesNow: 'Şu An Canlı Oynanan Maçlar',
    scorerCountLabel: 'Oyuncu',
    matchFlowTitle: 'Maç Akışı & Olaylar',
    matchFlowSubtitle: 'Dakika bazlı goller, kartlar ve oyuncu değişiklikleri',
    filterAllEvents: 'Tümü',
    filterGoals: 'Goller',
    filterYellowCards: 'Sarı Kart',
    filterRedCards: 'Kırmızı Kart',
    filterSubstitutions: 'Değişiklik',
    yellowCardLabel: 'Sarı Kart',
    redCardLabel: 'Kırmızı Kart',
    secondYellowLabel: 'Çift Sarıdan Kırmızı',
    goalLabel: 'Gol',
    penaltyLabel: 'Penaltı',
    ownGoalLabel: 'Kendi Kalesine',
    substitutionLabel: 'Oyuncu Değişikliği',
    firstHalfLabel: '1. Yarı',
    secondHalfLabel: '2. Yarı',
    noFilteredEvents: 'Bu kategoride kayıtlı maç olayı bulunmuyor.',
    playerInLabel: 'Giren',
    playerOutLabel: 'Çıkan',

    // Hero Section
    heroTagline: 'KKTC Spor Fotoğrafçılığı',
    heroTitle: 'Sahadan Unutulmaz Kareler',
    heroDesc:
      'KKTC liglerinden en özel maç fotoğraflarını keşfedin, yüksek çözünürlüklü kareleri sepetinize ekleyin ve filigransız teslimat için bizimle iletişime geçin.',
    exploreAlbums: 'Albümleri Keşfet',
    inspectSelectedAlbum: 'Seçili Albümü İncele',
    featuredFrame: 'Vitrindeki Kare',
    openAlbum: 'Albümü Aç',
    framesLabel: 'Kare',
    publishedAlbums: 'Yayınlanan Albüm',
    activeArchive: 'Aktif Arşiv',
    totalPhotos: 'Toplam Fotoğraf',
    highResolution: 'Yüksek Çözünürlük',

    // Albums & Cart
    allPhotoAlbums: 'Tüm Fotoğraf Albümleri',
    matchAlbums: 'Maç Albümleri',
    lastMonthAlbumsNote: 'Son 1 ayda paylaşılan albümler',
    noRecentAlbumsTitle: 'Son 1 ayda paylaşılan albüm bulunmuyor',
    noRecentAlbumsHint: 'Önceki maç albümlerini görmek için Tüm Albümler sayfasına geçebilir veya arama yapabilirsiniz.',
    viewAllAlbums: 'Tüm Albümleri Gör',
    albumSearchSubtitlePrefix: 'Takım adı, lig veya global fotoğraf kodu (',
    albumSearchSubtitleSuffix: ') ile arayın.',
    albumSearchPlaceholder: 'Albüm, takım veya kod ara (#0425)',
    allAlbums: 'Tüm Albümler',
    preview: 'Önizle',
    addToCart: 'Sepete Ekle',
    addFullAlbumToCart: 'Tüm Albümü Sepete Ekle',
    addSelectedToCart: 'Seçilenleri Sepete Ekle',
    shareAlbum: 'Albümü Paylaş',
    bulkSelect: 'Toplu Seçim',
    closeSelect: 'Seçimi Kapat',
    cartEmptyTitle: 'Sepetiniz şu an boş',
    cartEmptyDescPrefix: 'Beğendiğiniz fotoğrafların altındaki',
    cartEmptyDescSuffix:
      'butonuyla kareleri seçebilir veya doğrudan bizimle iletişime geçebilirsiniz.',
    contactWhatsApp: 'WhatsApp ile İletişime Geç',
    selectedItems: 'seçili öğe',
    clearCart: 'Sepeti Temizle',
    contactForDelivery: 'Filigransız Teslimat İçin İletişime Geçin',

    // News
    newsBrandLabel: 'CegaAjans Spor Haberleri',
    newsHeroTagline: 'Spor Haberleri',
    featuredNews: 'Vitrindeki Haber',
    lastMonthNewsNote: 'Son 1 ayda yayınlanan haberler',
    allNews: 'Tüm Haberler',
    readNews: 'Haberi Oku',
    share: 'Paylaş',
    noNewsYet: 'Henüz yayınlanmış haber bulunmuyor.',
    noRecentNewsHint: 'Son 1 ayda yayınlanan haber bulunmuyor.',
    viewAllNews: 'Tüm Haberleri Gör',
    noMatchingNews: 'Eşleşen haber bulunamadı',
    noMatchingNewsHint: 'Farklı bir kategori seçebilir veya arama ifadesini temizleyebilirsiniz.',
  },
  en: {
    // Navigation
    navHome: 'Home',
    navAlbums: 'Albums',
    navAlbumsPage: 'Albums',
    navLeaguesStandings: 'Fixtures & Standings',
    navLeaguesStandingsFull: 'Fixtures & Standings',
    navNews: 'News',
    navMyCart: 'My Cart',
    navSettings: 'Settings',
    navInstallApp: 'Install App',
    navInstallAppFull: 'Install CegaAjans App',
    navBackHome: 'Back to Home',
    navOpenMenu: 'Open menu',
    navCloseMenu: 'Close menu',
    quickAccessLabel: 'Quick Navigation',
    quickAlbumsSubtitle: 'Browse match photo galleries',
    quickNewsSubtitle: 'Latest local sports headlines',
    quickKtffSubtitle: 'Live scores, fixtures & tables',

    // Settings Modal
    settingsTitle: 'Settings',
    settingsSubtitle: 'Appearance, language and match notification preferences are saved automatically',
    settingsAppearanceTitle: 'Appearance & Theme',
    settingsDarkMode: 'Dark Mode',
    settingsDarkModeDesc: 'Deep obsidian tones',
    settingsLightMode: 'Light Mode',
    settingsLightModeDesc: 'Crisp light surface',
    settingsAccentColor: 'Accent Color',
    settingsReset: 'Reset',
    settingsLanguageTitle: 'Language',
    settingsLanguageDesc: 'Interface language updates instantly',
    settingsNotificationsTitle: 'All Match Notifications',
    settingsNotificationsDesc: 'Instant alerts for all live and upcoming matches in the list',
    settingsAllNotifOn: 'All Match Notifications On',
    settingsAllNotifOff: 'Enable All Match Notifications',
    settingsAllNotifToggleOn: 'Disable All Match Notifications',
    settingsAllNotifToggleOff: 'Enable All Match Notifications',
    settingsAllNotifActiveBadge: 'Active',
    settingsAllNotifPassiveBadge: 'Off',
    settingsDone: 'Done',
    close: 'Close',

    // Toasts
    toastAllNotifEnabled: 'All match notifications enabled ✓',
    toastAllNotifDisabled: 'All match notifications disabled',
    toastMatchNotifEnabled: 'Match notifications enabled ✓',
    toastMatchNotifDisabled: 'Match notifications disabled',
    toastNotifDenied: 'Notification permission denied. Please enable notifications in browser settings.',
    toastReminderRemoved: 'Match reminder removed.',
    toastRemindersCleared: 'All match reminders cleared.',

    // Live Score Bar & Reminders
    liveScoreTracker: 'Live Score Tracker',
    weeklyMatchesAndResults: 'Weekly Matches & Results',
    weeklyMatchesShort: 'Weekly Fixtures',
    liveBadge: 'LIVE',
    addReminder: 'Add Reminder',
    standings: 'Standings',
    standingsAndLeagues: 'Fixtures & Standings',
    leagues: 'Leagues',
    refresh: 'Refresh',
    retry: 'Try Again',
    remind: 'Remind',
    reminding: 'Reminding',
    reminders: 'Reminders',
    activeReminders: 'Active Reminders',
    clearAll: 'Clear All',
    remove: 'Remove',
    liveNotifModalTitle: 'Live Score & Match Notifications',
    liveNotifModalSubtitle: 'Audio + visual alerts for kickoff, goals and score updates',
    testNotifDesc: 'Test the audio and visual notification system',
    sendTestNotif: 'Send Test Notification',
    allMatchesNotifBannerDesc: 'Enable alerts for all matches in one tap',
    tapForDetails: 'Tap for details',
    matchCenter: 'Match Center',
    noMatchesListed: 'No matches to display right now.',
    loadingScores: 'Loading live scores and fixtures...',
    openLeagueCenterHint: 'Open the league center for upcoming fixtures and scores.',
    mobileEmptyScoresHint: 'Tap to view current fixtures and standings.',

    // Home Live Scores Section
    liveScoreCenter: 'Live Score Center',
    liveScoresAndAllMatches: 'Live Scores & All Matches',
    all: 'All',
    todayTab: 'Today',
    upcomingTab: 'Upcoming',
    finishedTab: 'Finished',
    lastWeekNote: 'Last 7 days',
    liveNowStrip: 'Live Now',
    otherLeagues: 'Other Leagues',
    searchMatchPlaceholder: 'Search team or match...',
    clearFilters: 'Clear Filters',
    noSearchResults: 'No matches found for your search.',
    remindingShort: 'Active',
    tapToExpandLeague: 'Tap to expand',
    liveMatchesSection: 'Live Matches',
    matchesAndResultsSection: 'Fixtures & Results',
    noMatchesSubtext: 'New fixtures will appear here in real time once added.',

    // Favorite Team
    favoriteTeam: 'Favorite Team',
    favoriteTeamShort: 'Favorite',
    selectFavoriteTeam: 'Choose Favorite Team',
    changeFavoriteTeam: 'Change Team',
    clearFavoriteTeam: 'Clear Favorite',
    onlyFavoriteTeamMatches: 'My Team Only',
    favoriteTeamPickerTitle: 'Select Your Favorite Team',
    favoriteTeamPickerDesc: 'No account needed; saved on this device to auto-follow upcoming matches and highlight your club in standings.',
    favoriteTeamSearchPlaceholder: 'Search team name...',
    favoriteTeamNoResults: 'No matching teams found.',
    favoriteTeamActiveHint: 'Upcoming matches auto-reminded & highlighted',
    favoriteTeamNextMatch: 'Next Match',
    favoriteTeamLastMatch: 'Latest Match',
    toastFavoriteTeamSelected: 'set as favorite — matches auto-followed',
    toastFavoriteTeamVisualOnly: 'set as favorite (visual highlight active; notification permission is off).',
    toastFavoriteTeamCleared: 'Favorite team cleared.',

    // Match Status & Match Detail Modal
    fullTime: 'Full Time',
    fullTimeShort: 'FT',
    regularTimeLabel: '90 Min',
    extraTimeBadge: 'AET',
    penaltyBadge: 'PEN',
    advancedRoundBadge: 'ADVANCED',
    championRoundBadge: 'CHAMPION',
    halfTime: 'Half Time',
    halfTimeShort: 'HT',
    extraTimeBreak: 'ET Half Time',
    extraTimeBreakShort: 'ET HT',
    extraTimeDivider: 'Extra Time',
    extraTimeDividerShort: 'ET',
    shootoutTitle: 'Penalty Shootout',
    shootoutSubtitle: 'Penalty shootout kicks',
    scoredPenaltyLabel: 'Scored',
    missedPenaltyLabel: 'Missed',
    cupRoundPenaltiesTitle: 'Cup Round (Penalties)',
    cupRoundExtraTimeTitle: 'Cup Round (Extra Time)',
    regularTimeCompact: "90':",
    winnerBadgeLabel: 'Advanced',
    championBadgeLabel: 'Champion',
    scheduled: 'Scheduled',
    notStarted: 'Scheduled',
    playing: 'Live',
    matchEvents: 'Match Events',
    lineups: 'Lineups',
    venueAndReferees: 'Match Details',
    minuteByMinute: 'Minute-by-Minute Match Feed',
    eventsCount: 'Events',
    noEventsLive: 'No recorded goals or cards yet.',
    noEventsPlayed: 'No recorded match events.',
    matchNotStartedYet: 'The match has not kicked off yet.',
    eventsLiveHint:
      'Goals, yellow/red cards and half-time updates will appear here in real time.',
    lineupsNotAnnounced: 'Lineups have not been announced yet.',
    lineupsHint: 'Official starting XI and substitutes will be listed here once published.',
    stadiumAndMatchInfo: 'Venue & Match Info',
    venueDetailsSubtitle: 'Stadium & Organization Details',
    matchDetailsHeader: 'Match Details',
    stadiumLabel: 'Venue / Stadium',
    notSpecified: 'Not specified',
    refereesAndOfficials: 'Referees & Officials',
    officialsSubtitle: 'Official Match Crew',
    officialsCount: 'Officials',
    refereeSquad: 'Referee Team',
    peopleCount: 'Officials',
    noRefereesYet: 'Referee assignments are not available yet.',
    noRefereesHint: 'Match officials will appear here once announced.',
    liveMatchDataNote: 'Real-time match data',
    minutesBefore30: '30 min before',
    minutesBefore15: '15 min before',
    atKickoff: 'At kickoff',
    goToLeagueStandings: 'View League Standings',

    // Leagues & Standings Page
    footballLeagueCenter: 'Football League Center',
    seasonLabel: '2026-2027 Season',
    leaguesStandingsResultsTitle: 'Fixtures, Standings & Match Results',
    allLeagues: 'All Leagues',
    overviewTab: 'Overview',
    selectLeagueLabel: 'League',
    allWeeks: 'All Weeks',
    viewFullTable: 'Full Table',
    searchTeamPlaceholder: 'Search team...',
    fixturesAndResults: 'Fixtures & Results',
    allLeaguesStandings: 'All Leagues Standings',
    teams: 'Teams',
    colTeam: 'Team',
    colPlayed: 'P',
    colWon: 'W',
    colDrawn: 'D',
    colLost: 'L',
    colGF: 'GF',
    colGA: 'GA',
    colGD: 'GD',
    colPts: 'Pts',
    topScorers: 'Top Scorers',
    colPlayer: 'Player',
    colClub: 'Club',
    colGoals: 'Goals',
    colPenalties: 'Pen',
    noTopScorersYet: 'Top scorer rankings for this league have not synced yet.',
    noTopScorersHint: 'Top scorers will populate automatically when the live sync runs.',
    officialStandings: 'Official Standings',
    computedStandings: 'Computed from Matches',
    updateData: 'Refresh Data',
    liveMatchesNow: 'Matches Live Now',
    scorerCountLabel: 'Players',
    matchFlowTitle: 'Match Feed & Events',
    matchFlowSubtitle: 'Minute-by-minute goals, cards & substitutions',
    filterAllEvents: 'All',
    filterGoals: 'Goals',
    filterYellowCards: 'Yellow',
    filterRedCards: 'Red',
    filterSubstitutions: 'Subs',
    yellowCardLabel: 'Yellow Card',
    redCardLabel: 'Red Card',
    secondYellowLabel: '2nd Yellow (Red)',
    goalLabel: 'Goal',
    penaltyLabel: 'Penalty',
    ownGoalLabel: 'Own Goal',
    substitutionLabel: 'Substitution',
    firstHalfLabel: '1st Half',
    secondHalfLabel: '2nd Half',
    noFilteredEvents: 'No match events in this category.',
    playerInLabel: 'In',
    playerOutLabel: 'Out',

    // Hero Section
    heroTagline: 'Cyprus Sports Photography',
    heroTitle: 'Unforgettable Moments From the Pitch',
    heroDesc:
      'Discover exclusive match photography from North Cyprus leagues, add high-resolution frames to your cart and contact us for watermark-free delivery.',
    exploreAlbums: 'Explore Albums',
    inspectSelectedAlbum: 'View Featured Album',
    featuredFrame: 'Featured Frame',
    openAlbum: 'Open Album',
    framesLabel: 'Frames',
    publishedAlbums: 'Published Albums',
    activeArchive: 'Active Archive',
    totalPhotos: 'Total Photos',
    highResolution: 'High Resolution',

    // Albums & Cart
    allPhotoAlbums: 'All Photo Albums',
    matchAlbums: 'Match Albums',
    lastMonthAlbumsNote: 'Albums shared in the last 30 days',
    noRecentAlbumsTitle: 'No albums shared in the last 30 days',
    noRecentAlbumsHint: 'Open All Albums or use the search bar to browse older match albums.',
    viewAllAlbums: 'View All Albums',
    albumSearchSubtitlePrefix: 'Search by team name, league or global photo code (',
    albumSearchSubtitleSuffix: ').',
    albumSearchPlaceholder: 'Search album, team or code (#0425)',
    allAlbums: 'All Albums',
    preview: 'Preview',
    addToCart: 'Add to Cart',
    addFullAlbumToCart: 'Add Full Album to Cart',
    addSelectedToCart: 'Add Selected to Cart',
    shareAlbum: 'Share Album',
    bulkSelect: 'Multi-Select',
    closeSelect: 'Exit Select',
    cartEmptyTitle: 'Your cart is currently empty',
    cartEmptyDescPrefix: 'Select frames using the',
    cartEmptyDescSuffix:
      'button below any photo, or reach out to us directly.',
    contactWhatsApp: 'Contact via WhatsApp',
    selectedItems: 'selected items',
    clearCart: 'Clear Cart',
    contactForDelivery: 'Contact for Watermark-Free Delivery',

    // News
    newsBrandLabel: 'CegaAjans Sports News',
    newsHeroTagline: 'Sports News',
    featuredNews: 'Featured Story',
    lastMonthNewsNote: 'News published in the last 30 days',
    allNews: 'All News',
    readNews: 'Read More',
    share: 'Share',
    noNewsYet: 'No published news articles yet.',
    noRecentNewsHint: 'No news published in the last 30 days.',
    viewAllNews: 'View All News',
    noMatchingNews: 'No matching news found',
    noMatchingNewsHint: 'Try choosing a different category or clearing your search query.',
  },
} as const;

export type TranslationKey = keyof typeof translations.tr;

export function translateMatchStatus(raw: string | undefined, lang: Language): string {
  const s = (raw || '').trim();
  if (lang === 'tr') {
    return s || 'Programda';
  }
  const lower = s.toLocaleLowerCase('tr-TR');
  if (!lower || lower === 'programda' || lower === 'başlamadı' || lower === 'baslamadi') {
    return 'Scheduled';
  }
  if (lower.includes('uzatma devre') || lower === 'uzt iy') {
    return 'ET Break';
  }
  if (lower.includes('devre') || lower === 'iy' || lower === 'ht') {
    return 'Half Time';
  }
  if (lower.includes('pen.') || lower.includes('penaltılarla') || lower.includes('penaltilarla')) {
    const penScoreMatch = s.match(/pen\.\s*(\d+\s*-\s*\d+)/i);
    return penScoreMatch ? `Pens (${penScoreMatch[1]})` : 'After Penalties';
  }
  if (lower.includes('uzatma sonucu') || lower.includes('uzt.')) {
    return 'After Extra Time';
  }
  if (lower.includes('sonucu') || lower === 'ms' || lower === 'ft' || lower.includes('bitti')) {
    return 'Full Time';
  }
  if (lower.includes('canlı') || lower.includes('canli') || lower.includes('oynan')) {
    return 'LIVE';
  }
  return s;
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'tr',
  setLang: () => {},
  t: (key) => translations.tr[key],
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => loadSavedLanguage());

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    saveLanguage(next);
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey): string => translations[lang][key] ?? translations.tr[key],
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
