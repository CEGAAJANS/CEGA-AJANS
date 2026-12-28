import type {
  AdSlot,
  Album,
  ContactSettings,
  NewsArticle,
  PhotoExif,
  PhotoItem,
  StudioState,
  WatermarkConfig,
} from '../types';

const STORAGE_KEY = 'cegaajans_studio_state_v1';
const HERO_TOP_AD_MIGRATION_KEY = 'cegaajans_seed_ad_china_bazaar_v1';
const HERO_TOP_AD_LINK_MIGRATION_KEY = 'cegaajans_seed_ad_china_bazaar_link_v2';
const HERO_TOP_AD_OPT_MIGRATION_KEY = 'cegaajans_seed_ad_china_bazaar_opt_v3';
const HERO_BOTTOM_AD_MIGRATION_KEY = 'cegaajans_seed_ad_emel_shipping_v1';
const HERO_BOTTOM_AD_FIT_MIGRATION_KEY = 'cegaajans_seed_ad_emel_shipping_fit_v2';
const HERO_BOTTOM_AD_SLIM_MIGRATION_KEY = 'cegaajans_seed_ad_emel_shipping_slim_v3';
const HERO_BOTTOM_AD_LINK_MIGRATION_KEY = 'cegaajans_seed_ad_emel_shipping_link_v4';
const HERO_BOTTOM_AD_OPT_MIGRATION_KEY = 'cegaajans_seed_ad_emel_shipping_opt_v5';
const AD_RESTORE_ORIGINAL_ORDER_MIGRATION_KEY = 'cegaajans_seed_ad_restore_original_v7';
const RADYO_FUTBOL_AD_MIGRATION_KEY = 'cegaajans_seed_ad_radyo_futbol_v1';
const RADYO_FUTBOL_HD_MIGRATION_KEY = 'cegaajans_seed_ad_radyo_futbol_hd_v2';
const TOP_LEADERBOARD_ADA_MIGRATION_KEY = 'cegaajans_seed_ad_top_leaderboard_ada_v1';
const TOP_LEADERBOARD_ADA_V2_MIGRATION_KEY = 'cegaajans_seed_ad_top_leaderboard_ada_v2';
const TOP_LEADERBOARD_ADA_V3_MIGRATION_KEY = 'cegaajans_seed_ad_top_leaderboard_ada_v3';
const NEW_ADS_LINKS_MIGRATION_KEY = 'cegaajans_seed_ad_radyo_ada_links_v1';
const WATERMARK_6X6_SPEC_MIGRATION_KEY = 'cegaajans_wm_model4_80_v4';
const ADMIN_SESSION_TOKEN = 'cegaajans-static-admin-session';
const DEFAULT_ADMIN_PASS = 'Oldtricks010203';

export const INITIAL_WATERMARK: WatermarkConfig = {
  text: 'CEGAAJANS',
  pattern: 'cegaajans',
  opacity: 0.72,
  fontSize: 30,
  color: 'yellow',
  angle: 0,
};

export const INITIAL_CONTACT: ContactSettings = {
  whatsappPhone: '905338889018',
  instagramHandle: 'cegaajans',
  contactNote:
    'Filigransız fotoğraflarınız için, istediğiniz fotoğrafı sepete ekleyip istediğiniz platform üzerinden bizimle iletişime geçebilirsiniz.',
};

export const INITIAL_AD_SLOTS: AdSlot[] = [
  {
    id: 'ad-hero-top',
    name: 'Sayfa Başı Üst Banner',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
    imageUrl: '/assets/aistudio/China_Bazaar_Reklam_opt.webp',
    sponsorTitle: 'China Bazaar — Alışveriş keyfini, bizimle çıkartın!',
    linkUrl: 'https://www.chinabazaarcyprus.com/',
    backgroundColor: '#FAF005',
    objectFit: 'contain',
  },
  {
    id: 'ad-hero-bottom',
    name: 'Albüm ve Haber Arası Banner',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
    imageUrl: '/assets/aistudio/EMEL_REKLAM_INCE_OPT.webp',
    sponsorTitle: 'EMEL Shipping Limited — Taşımacılıkta Çözüm Ortağınız',
    linkUrl: 'https://emelshipping.com/',
    backgroundColor: '#003263',
    objectFit: 'contain',
  },
  {
    id: 'ad-radyo-futbol',
    name: 'EMEL Altı Banner (Radyo Futbol)',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
    imageUrl: '/assets/aistudio/ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER__8bbdc8d0.png',
    sponsorTitle: 'Radyo Futbol',
    linkUrl: 'https://radyofutbol.net/',
    backgroundColor: '#12080A',
    objectFit: 'contain',
  },
  {
    id: 'ad-top-leaderboard',
    name: 'Üst Leaderboard Banner',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
    imageUrl: '/assets/aistudio/CEGAAJANS_REKLAM_d70f8e86.png',
    sponsorTitle: 'ADA North Cyprus — Kuzey Kıbrıs Asistanı',
    linkUrl: 'https://getadaapp.com/tr',
    backgroundColor: '#009FE3',
    objectFit: 'cover',
  },
  {
    id: 'ad-mid-rect-1',
    name: 'Orta Dikdörtgen (Sol)',
    sizeLabel: '300 × 250',
    width: 300,
    height: 250,
  },
  {
    id: 'ad-mid-rect-2',
    name: 'Orta Dikdörtgen (Sağ)',
    sizeLabel: '300 × 250',
    width: 300,
    height: 250,
  },
  {
    id: 'ad-billboard',
    name: 'Geniş Billboard Banner',
    sizeLabel: '970 × 250',
    width: 970,
    height: 250,
  },
  {
    id: 'ad-bottom-leaderboard',
    name: 'Alt Leaderboard Banner',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
  },
];

export function createInitialNews(now = '2026-11-16T10:18:30.000Z'): NewsArticle[] {
  return [
    {
      id: 'news-lapta-5-1-gecitkale',
      slug: 'lapta-gecitkale-karsisinda-5-1-galip-geldi',
      title: 'Lapta, Geçitkale Karşısında Sahadan 5-1 Galip Ayrıldı',
      category: 'Maç Haberi',
      summary:
        'Karşılaşma boyunca üstün bir oyun sergileyen Lapta, Geçitkale karşısında 5-1’lik net bir skorla sahadan galip ayrıldı. Mücadelenin en özel saha içi kareleri albümde yayında.',
      content:
        'Lapta ile Geçitkale arasında oynanan ve 5-1 sonuçlanan karşılaşmada tempo doksan dakika boyunca yüksek kaldı. Hücum hattındaki etkili oyunuyla skoru 5-1’e taşıyan Lapta ekibinin gol sevinçleri, ikili mücadeleleri ve saha içi kırılma anları Cemil Garip ve Tandoğan Garip objektifinden adım adım kayıt altına alındı.\n\nMücadeleye ait tüm yüksek çözünürlüklü fotoğrafları albüm içerisinden inceleyebilir, filigransız orijinal kareler için seçtiğiniz fotoğrafları sepete ekleyerek WhatsApp, Instagram veya Facebook Messenger üzerinden bizimle iletişime geçebilirsiniz.',
      coverUrl: '/assets/aistudio/TAN_3847_85834d6f.JPG',
      author: 'Cemil Garip & Tandoğan Garip',
      publishedAt: now,
      shareCount: 0,
      albumId: 'alb-futbol-mac-1',
      isSeedAsset: true,
    },
  ];
}

export function createSeedState(): StudioState {
  const now = '2026-11-16T09:13:19.037Z';
  const albums: Album[] = [
    {
      id: 'alb-futbol-mac-1',
      slug: 'futbol-karsilasmasi',
      title: 'Futbol Karşılaşması',
      category: 'AKSA 1. Lig',
      description: 'CegaAjans Photography tarafından çekilen karşılaşma kareleri.',
      shootDate: 'Kasım 2026',
      location: 'Stadyum',
      coverUrl: '/assets/aistudio/TAN_3847_85834d6f.JPG',
      homeTeam: 'LAPTA',
      awayTeam: 'GEÇİTKALE',
      homeScore: '5',
      awayScore: '1',
      bundlePrice: 1600,
      defaultPhotoPrice: 350,
      visibility: 'public',
      watermarkConfig: { ...INITIAL_WATERMARK },
      shareCount: 0,
      createdAt: now,
    },
  ];

  const photos: PhotoItem[] = [
    {
      id: 'ph-tan-3847',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '001',
      title: 'TAN 3847',
      filename: 'TAN_3847.JPG',
      previewUrl: '/assets/aistudio/TAN_3847_85834d6f.JPG',
      originalUrl: '/assets/aistudio/TAN_3847_85834d6f.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '8.4 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 400',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
    {
      id: 'ph-tan-3319',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '002',
      title: 'TAN 3319',
      filename: 'TAN_3319.JPG',
      previewUrl: '/assets/aistudio/TAN_3319_49dc2081.JPG',
      originalUrl: '/assets/aistudio/TAN_3319_49dc2081.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '8.2 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 640',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
    {
      id: 'ph-tan-3852',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '003',
      title: 'TAN 3852',
      filename: 'TAN_3852.JPG',
      previewUrl: '/assets/aistudio/TAN_3852_4f0e8161.JPG',
      originalUrl: '/assets/aistudio/TAN_3852_4f0e8161.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '8.1 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 400',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
    {
      id: 'ph-tan-3523',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '004',
      title: 'TAN 3523',
      filename: 'TAN_3523.JPG',
      previewUrl: '/assets/aistudio/TAN_3523_000e7731.JPG',
      originalUrl: '/assets/aistudio/TAN_3523_000e7731.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '8.6 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 250',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
    {
      id: 'ph-tan-3475',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '005',
      title: 'TAN 3475',
      filename: 'TAN_3475.JPG',
      previewUrl: '/assets/aistudio/TAN_3475_52c02d44.JPG',
      originalUrl: '/assets/aistudio/TAN_3475_52c02d44.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '8.6 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 400',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
    {
      id: 'ph-tan-3537',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '006',
      title: 'TAN 3537',
      filename: 'TAN_3537.JPG',
      previewUrl: '/assets/aistudio/TAN_3537_def34e60.JPG',
      originalUrl: '/assets/aistudio/TAN_3537_def34e60.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '9.1 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 250',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
    {
      id: 'ph-tan-3397',
      albumId: 'alb-futbol-mac-1',
      photoNumber: '007',
      title: 'TAN 3397',
      filename: 'TAN_3397.JPG',
      previewUrl: '/assets/aistudio/TAN_3397_8c1a6129.JPG',
      originalUrl: '/assets/aistudio/TAN_3397_8c1a6129.JPG',
      isSeedAsset: true,
      width: 6000,
      height: 4000,
      fileSizeLabel: '9.0 MB',
      exif: {
        camera: 'Canon EOS R3',
        lens: 'EF 300mm f/2.8L USM + 1.4x',
        iso: 'ISO 640',
        aperture: 'f/4.0',
        shutter: '1/1600s',
      },
      price: 350,
      commercialPrice: 875,
      createdAt: now,
    },
  ];

  return {
    albums,
    photos,
    orders: [],
    news: createInitialNews(),
    globalWatermark: { ...INITIAL_WATERMARK },
    contactSettings: { ...INITIAL_CONTACT },
    adSlots: INITIAL_AD_SLOTS.map((slot) => ({ ...slot })),
  };
}

let inMemoryFallbackState: StudioState | null = null;

function normalizeStudioState(parsed: Partial<StudioState>): StudioState {
  const seed = createSeedState();
  const albums =
    Array.isArray(parsed.albums) && parsed.albums.length > 0
      ? parsed.albums.map((alb) =>
          alb.id === 'alb-futbol-mac-1' && alb.category === 'Futbol'
            ? { ...alb, category: 'AKSA 1. Lig' }
            : alb
        )
      : seed.albums;

  let adSlots =
    Array.isArray(parsed.adSlots) && parsed.adSlots.length > 0 ? parsed.adSlots : seed.adSlots;
  let migratedHeroAd = false;

  // One-time hydration for returning visitors whose saved localStorage had an empty ad-hero-top slot
  if (typeof window !== 'undefined' && Array.isArray(parsed.adSlots) && parsed.adSlots.length > 0) {
    try {
      const alreadyMigrated = localStorage.getItem(HERO_TOP_AD_MIGRATION_KEY) === '1';
      if (!alreadyMigrated) {
        const defaultHeroAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-hero-top');
        if (defaultHeroAd) {
          adSlots = adSlots.map((slot) => {
            if (slot.id === 'ad-hero-top' && !slot.imageUrl) {
              migratedHeroAd = true;
              return { ...slot, ...defaultHeroAd };
            }
            return slot;
          });
        }
        localStorage.setItem(HERO_TOP_AD_MIGRATION_KEY, '1');
      }

      const alreadyMigratedHeroTopLink =
        localStorage.getItem(HERO_TOP_AD_LINK_MIGRATION_KEY) === '1';
      if (!alreadyMigratedHeroTopLink) {
        const defaultHeroAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-hero-top');
        if (defaultHeroAd?.linkUrl) {
          adSlots = adSlots.map((slot) => {
            if (slot.id === 'ad-hero-top' && !slot.linkUrl?.trim()) {
              migratedHeroAd = true;
              return { ...slot, linkUrl: defaultHeroAd.linkUrl };
            }
            return slot;
          });
        }
        localStorage.setItem(HERO_TOP_AD_LINK_MIGRATION_KEY, '1');
      }

      const alreadyMigratedHeroTopOpt =
        localStorage.getItem(HERO_TOP_AD_OPT_MIGRATION_KEY) === '1';
      if (!alreadyMigratedHeroTopOpt) {
        const defaultHeroAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-hero-top');
        if (defaultHeroAd?.imageUrl) {
          adSlots = adSlots.map((slot) => {
            if (
              slot.id === 'ad-hero-top' &&
              slot.imageUrl === '/assets/aistudio/China_Bazaar_Reklam_ccbede62.png'
            ) {
              migratedHeroAd = true;
              return { ...slot, imageUrl: defaultHeroAd.imageUrl };
            }
            return slot;
          });
        }
        localStorage.setItem(HERO_TOP_AD_OPT_MIGRATION_KEY, '1');
      }

      const alreadyMigratedHeroBottom = localStorage.getItem(HERO_BOTTOM_AD_MIGRATION_KEY) === '1';
      const defaultHeroBottomAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-hero-bottom');
      if (defaultHeroBottomAd) {
        const hasHeroBottomSlot = adSlots.some((slot) => slot.id === 'ad-hero-bottom');
        if (!hasHeroBottomSlot) {
          const heroTopIdx = adSlots.findIndex((slot) => slot.id === 'ad-hero-top');
          const nextSlots = [...adSlots];
          nextSlots.splice(heroTopIdx >= 0 ? heroTopIdx + 1 : 0, 0, { ...defaultHeroBottomAd });
          adSlots = nextSlots;
          migratedHeroAd = true;
          localStorage.setItem(HERO_BOTTOM_AD_MIGRATION_KEY, '1');
        } else if (!alreadyMigratedHeroBottom) {
          adSlots = adSlots.map((slot) => {
            if (slot.id === 'ad-hero-bottom' && !slot.imageUrl) {
              migratedHeroAd = true;
              return { ...slot, ...defaultHeroBottomAd };
            }
            return slot;
          });
          localStorage.setItem(HERO_BOTTOM_AD_MIGRATION_KEY, '1');
        }

        const alreadyMigratedHeroBottomFit =
          localStorage.getItem(HERO_BOTTOM_AD_FIT_MIGRATION_KEY) === '1';
        if (!alreadyMigratedHeroBottomFit) {
          adSlots = adSlots.map((slot) => {
            if (
              slot.id === 'ad-hero-bottom' &&
              (slot.imageUrl === '/assets/aistudio/Reklam_EMEL_c09e52f8.webp' ||
                slot.imageUrl === defaultHeroBottomAd.imageUrl) &&
              slot.objectFit !== 'contain'
            ) {
              migratedHeroAd = true;
              return { ...slot, objectFit: 'contain' as const };
            }
            return slot;
          });
          localStorage.setItem(HERO_BOTTOM_AD_FIT_MIGRATION_KEY, '1');
        }

        const alreadyMigratedHeroBottomSlim =
          localStorage.getItem(HERO_BOTTOM_AD_SLIM_MIGRATION_KEY) === '1';
        if (!alreadyMigratedHeroBottomSlim) {
          adSlots = adSlots.map((slot) => {
            if (
              slot.id === 'ad-hero-bottom' &&
              (!slot.imageUrl || slot.imageUrl === '/assets/aistudio/Reklam_EMEL_c09e52f8.webp')
            ) {
              migratedHeroAd = true;
              return {
                ...slot,
                imageUrl: defaultHeroBottomAd.imageUrl,
                objectFit: 'contain' as const,
              };
            }
            return slot;
          });
          localStorage.setItem(HERO_BOTTOM_AD_SLIM_MIGRATION_KEY, '1');
        }

        const alreadyMigratedHeroBottomLink =
          localStorage.getItem(HERO_BOTTOM_AD_LINK_MIGRATION_KEY) === '1';
        if (!alreadyMigratedHeroBottomLink) {
          adSlots = adSlots.map((slot) => {
            if (slot.id === 'ad-hero-bottom' && !slot.linkUrl?.trim()) {
              migratedHeroAd = true;
              return {
                ...slot,
                linkUrl: defaultHeroBottomAd.linkUrl,
              };
            }
            return slot;
          });
          localStorage.setItem(HERO_BOTTOM_AD_LINK_MIGRATION_KEY, '1');
        }

        const alreadyMigratedHeroBottomOpt =
          localStorage.getItem(HERO_BOTTOM_AD_OPT_MIGRATION_KEY) === '1';
        if (!alreadyMigratedHeroBottomOpt) {
          adSlots = adSlots.map((slot) => {
            if (
              slot.id === 'ad-hero-bottom' &&
              (slot.imageUrl === '/assets/aistudio/EMEL_REKLAM__NCE_7686035e.png' ||
                slot.imageUrl === '/assets/aistudio/Reklam_EMEL_c09e52f8.webp')
            ) {
              migratedHeroAd = true;
              return {
                ...slot,
                imageUrl: defaultHeroBottomAd.imageUrl,
              };
            }
            return slot;
          });
          localStorage.setItem(HERO_BOTTOM_AD_OPT_MIGRATION_KEY, '1');
        }
      }

      const alreadyRestoredOriginalAds =
        localStorage.getItem(AD_RESTORE_ORIGINAL_ORDER_MIGRATION_KEY) === '1';
      if (!alreadyRestoredOriginalAds) {
        const defaultHeroTopAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-hero-top');
        const defaultHeroBottomAdOrig = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-hero-bottom');

        if (adSlots.some((slot) => slot.id === 'ad-ticker-bottom')) {
          adSlots = adSlots.filter((slot) => slot.id !== 'ad-ticker-bottom');
          migratedHeroAd = true;
        }

        adSlots = adSlots.map((slot) => {
          if (
            slot.id === 'ad-hero-top' &&
            defaultHeroTopAd &&
            (!slot.imageUrl || slot.imageUrl.includes('EMEL_REKLAM'))
          ) {
            migratedHeroAd = true;
            return { ...slot, ...defaultHeroTopAd };
          }
          if (
            slot.id === 'ad-hero-bottom' &&
            defaultHeroBottomAdOrig &&
            !slot.imageUrl
          ) {
            migratedHeroAd = true;
            return { ...slot, ...defaultHeroBottomAdOrig };
          }
          return slot;
        });

        localStorage.setItem(AD_RESTORE_ORIGINAL_ORDER_MIGRATION_KEY, '1');
      }

      const alreadySeededRadyoFutbol =
        localStorage.getItem(RADYO_FUTBOL_AD_MIGRATION_KEY) === '1';
      const defaultRadyoFutbolAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-radyo-futbol');
      if (defaultRadyoFutbolAd && !alreadySeededRadyoFutbol) {
        const hasRadyoSlot = adSlots.some((slot) => slot.id === 'ad-radyo-futbol');
        if (!hasRadyoSlot) {
          const heroBottomIdx = adSlots.findIndex((slot) => slot.id === 'ad-hero-bottom');
          const nextSlots = [...adSlots];
          nextSlots.splice(heroBottomIdx >= 0 ? heroBottomIdx + 1 : 2, 0, { ...defaultRadyoFutbolAd });
          adSlots = nextSlots;
          migratedHeroAd = true;
        }
        localStorage.setItem(RADYO_FUTBOL_AD_MIGRATION_KEY, '1');
      }

      const alreadyUpgradedRadyoHd =
        localStorage.getItem(RADYO_FUTBOL_HD_MIGRATION_KEY) === '1';
      if (defaultRadyoFutbolAd && !alreadyUpgradedRadyoHd) {
        adSlots = adSlots.map((slot) => {
          if (
            slot.id === 'ad-radyo-futbol' &&
            (!slot.imageUrl || slot.imageUrl.includes('Ads_z_Tasar_m__17__f9d25260'))
          ) {
            migratedHeroAd = true;
            return {
              ...slot,
              imageUrl: defaultRadyoFutbolAd.imageUrl,
            };
          }
          return slot;
        });
        localStorage.setItem(RADYO_FUTBOL_HD_MIGRATION_KEY, '1');
      }

      const alreadySeededTopLeaderboardAda =
        localStorage.getItem(TOP_LEADERBOARD_ADA_MIGRATION_KEY) === '1';
      const defaultTopLeaderboardAd = INITIAL_AD_SLOTS.find((s) => s.id === 'ad-top-leaderboard');
      if (defaultTopLeaderboardAd && !alreadySeededTopLeaderboardAda) {
        adSlots = adSlots.map((slot) => {
          if (slot.id === 'ad-top-leaderboard' && !slot.imageUrl) {
            migratedHeroAd = true;
            return {
              ...slot,
              imageUrl: defaultTopLeaderboardAd.imageUrl,
              sponsorTitle: defaultTopLeaderboardAd.sponsorTitle,
              backgroundColor: defaultTopLeaderboardAd.backgroundColor,
              objectFit: defaultTopLeaderboardAd.objectFit,
            };
          }
          return slot;
        });
        localStorage.setItem(TOP_LEADERBOARD_ADA_MIGRATION_KEY, '1');
      }

      const alreadySeededNewAdLinks =
        localStorage.getItem(NEW_ADS_LINKS_MIGRATION_KEY) === '1';
      if (!alreadySeededNewAdLinks) {
        adSlots = adSlots.map((slot) => {
          if (slot.id === 'ad-radyo-futbol' && !slot.linkUrl?.trim()) {
            migratedHeroAd = true;
            return {
              ...slot,
              linkUrl: 'https://radyofutbol.net/',
            };
          }
          if (slot.id === 'ad-top-leaderboard' && !slot.linkUrl?.trim()) {
            migratedHeroAd = true;
            return {
              ...slot,
              linkUrl: 'https://getadaapp.com/tr',
            };
          }
          return slot;
        });
        localStorage.setItem(NEW_ADS_LINKS_MIGRATION_KEY, '1');
      }

      const alreadyUpgradedTopLeaderboardAdaV2 =
        localStorage.getItem(TOP_LEADERBOARD_ADA_V2_MIGRATION_KEY) === '1';
      if (defaultTopLeaderboardAd && !alreadyUpgradedTopLeaderboardAdaV2) {
        adSlots = adSlots.map((slot) => {
          if (slot.id === 'ad-top-leaderboard') {
            const usesPrevAda =
              !slot.imageUrl ||
              slot.imageUrl.includes('ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER___1__4bcf7bce');
            const usesOldIgLink =
              !slot.linkUrl?.trim() ||
              slot.linkUrl.trim().replace(/\/+$/, '') ===
                'https://www.instagram.com/adanorthcyprus';
            if (usesPrevAda || usesOldIgLink) {
              migratedHeroAd = true;
              return {
                ...slot,
                imageUrl: usesPrevAda ? defaultTopLeaderboardAd.imageUrl : slot.imageUrl,
                linkUrl: usesOldIgLink ? 'https://getadaapp.com/tr' : slot.linkUrl,
                backgroundColor: defaultTopLeaderboardAd.backgroundColor,
                objectFit: 'cover' as const,
              };
            }
          }
          return slot;
        });
        localStorage.setItem(TOP_LEADERBOARD_ADA_V2_MIGRATION_KEY, '1');
      }

      const alreadyUpgradedTopLeaderboardAdaV3 =
        localStorage.getItem(TOP_LEADERBOARD_ADA_V3_MIGRATION_KEY) === '1';
      if (defaultTopLeaderboardAd && !alreadyUpgradedTopLeaderboardAdaV3) {
        adSlots = adSlots.map((slot) => {
          if (slot.id === 'ad-top-leaderboard') {
            const usesOlderAda =
              !slot.imageUrl ||
              slot.imageUrl.includes('ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER');
            if (usesOlderAda) {
              migratedHeroAd = true;
              return {
                ...slot,
                imageUrl: defaultTopLeaderboardAd.imageUrl,
                sponsorTitle: defaultTopLeaderboardAd.sponsorTitle,
                linkUrl: slot.linkUrl?.trim() || 'https://getadaapp.com/tr',
                backgroundColor: defaultTopLeaderboardAd.backgroundColor,
                objectFit: 'cover' as const,
              };
            }
          }
          return slot;
        });
        localStorage.setItem(TOP_LEADERBOARD_ADA_V3_MIGRATION_KEY, '1');
      }
    } catch {
      // Ignore storage access errors
    }
  }

  let resolvedWatermark = parsed.globalWatermark || seed.globalWatermark;
  if (typeof window !== 'undefined') {
    try {
      if (localStorage.getItem(WATERMARK_6X6_SPEC_MIGRATION_KEY) !== '1') {
        if (
          resolvedWatermark &&
          resolvedWatermark.pattern === 'cegaajans' &&
          (resolvedWatermark.opacity === 0.42 ||
            resolvedWatermark.opacity === 0.45 ||
            resolvedWatermark.opacity === 0.5 ||
            resolvedWatermark.opacity === 0.65 ||
            resolvedWatermark.opacity === 0.7)
        ) {
          resolvedWatermark = { ...resolvedWatermark, opacity: 0.72 };
          migratedHeroAd = true;
        }
        localStorage.setItem(WATERMARK_6X6_SPEC_MIGRATION_KEY, '1');
      }
    } catch {
      // Ignore storage errors
    }
  }

  const normalized: StudioState = {
    albums,
    photos: Array.isArray(parsed.photos) && parsed.photos.length > 0 ? parsed.photos : seed.photos,
    orders: Array.isArray(parsed.orders) ? parsed.orders : seed.orders,
    news: Array.isArray(parsed.news) ? parsed.news : seed.news,
    globalWatermark: resolvedWatermark,
    contactSettings: parsed.contactSettings || seed.contactSettings,
    adSlots,
  };

  if (migratedHeroAd && typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
  }

  return normalized;
}

export function loadStudioState(): StudioState {
  if (inMemoryFallbackState) return inMemoryFallbackState;
  if (typeof window === 'undefined') return createSeedState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState();
      inMemoryFallbackState = seed;
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<StudioState>;
    const normalized = normalizeStudioState(parsed);
    inMemoryFallbackState = normalized;
    return normalized;
  } catch {
    const seed = createSeedState();
    inMemoryFallbackState = seed;
    return seed;
  }
}

export function saveStudioState(nextState: StudioState): StudioState {
  inMemoryFallbackState = nextState;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // If browser localStorage quota is exceeded (e.g. large base64 uploads), keep in memory for the session
    }
  }
  return nextState;
}

function slugify(input: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  return input
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function verifyAdminPassword(password: string): { ok: boolean; token?: string; error?: string } {
  if (password.trim() === DEFAULT_ADMIN_PASS) {
    return { ok: true, token: ADMIN_SESSION_TOKEN };
  }
  return { ok: false, error: 'Hatalı yönetici şifresi.' };
}

export function verifyAdminToken(token: string): boolean {
  return token === ADMIN_SESSION_TOKEN;
}

export function verifyAlbumPinLocal(albumId: string, pin: string): boolean {
  const state = loadStudioState();
  const album = state.albums.find((a) => a.id === albumId);
  if (!album || album.visibility !== 'pin') return true;
  return (album.accessPin || '2026') === pin.trim();
}

export function incrementAlbumShareLocal(albumId: string): number {
  const state = loadStudioState();
  let updatedCount = 0;
  const albums = state.albums.map((album) => {
    if (album.id === albumId) {
      updatedCount = (album.shareCount || 0) + 1;
      return { ...album, shareCount: updatedCount };
    }
    return album;
  });
  saveStudioState({ ...state, albums });
  return updatedCount;
}

export function incrementNewsShareLocal(articleId: string): number {
  const state = loadStudioState();
  let updatedCount = 0;
  const news = state.news.map((article) => {
    if (article.id === articleId) {
      updatedCount = (article.shareCount || 0) + 1;
      return { ...article, shareCount: updatedCount };
    }
    return article;
  });
  saveStudioState({ ...state, news });
  return updatedCount;
}

export function addBulkPhotosLocal(
  albumId: string,
  items: Array<{
    photoNumber?: string;
    title: string;
    filename: string;
    thumbnailDataUrl?: string;
    previewDataUrl: string;
    originalDataUrl: string;
    width: number;
    height: number;
    fileSizeLabel: string;
    price: number;
    commercialPrice: number;
    exif: PhotoExif;
  }>
): StudioState {
  const state = loadStudioState();
  const now = new Date().toISOString();
  const newPhotos: PhotoItem[] = items.map((item, idx) => ({
    id: createId(`ph-${idx}`),
    albumId,
    photoNumber: item.photoNumber,
    title: item.title,
    filename: item.filename,
    thumbnailUrl: item.thumbnailDataUrl || item.previewDataUrl,
    previewUrl: item.previewDataUrl,
    originalUrl: item.originalDataUrl,
    isSeedAsset: false,
    width: item.width,
    height: item.height,
    fileSizeLabel: item.fileSizeLabel,
    exif: item.exif,
    price: item.price,
    commercialPrice: item.commercialPrice,
    createdAt: now,
  }));

  const updatedAlbums = state.albums.map((alb) =>
    alb.id === albumId && (!alb.coverUrl || alb.coverUrl.trim() === '')
      ? { ...alb, coverUrl: newPhotos[0]?.thumbnailUrl || newPhotos[0]?.previewUrl || alb.coverUrl }
      : alb
  );

  return saveStudioState({
    ...state,
    albums: updatedAlbums,
    photos: [...state.photos, ...newPhotos],
  });
}

export function createAlbumLocal(payload: {
  title: string;
  category: string;
  location: string;
  shootDate: string;
  homeTeam?: string;
  awayTeam?: string;
  homeScore?: string;
  awayScore?: string;
  description: string;
  bundlePrice: number;
  defaultPhotoPrice: number;
  visibility: 'public' | 'pin';
  accessPin?: string;
  watermarkConfig: WatermarkConfig;
}): { state: StudioState; created: Album } {
  const state = loadStudioState();
  const baseSlug = slugify(payload.title) || 'yeni-album';
  const uniqueSlug = state.albums.some((a) => a.slug === baseSlug)
    ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
    : baseSlug;

  const created: Album = {
    id: createId('alb'),
    slug: uniqueSlug,
    title: payload.title.trim(),
    category: payload.category.trim() || 'AKSA Süper Lig',
    location: payload.location.trim() || 'Kıbrıs',
    shootDate: payload.shootDate.trim() || 'Kasım 2026',
    homeTeam: payload.homeTeam?.trim() || undefined,
    awayTeam: payload.awayTeam?.trim() || undefined,
    homeScore: payload.homeScore?.trim() || undefined,
    awayScore: payload.awayScore?.trim() || undefined,
    description: payload.description.trim() || 'CegaAjans Photography tarafından çekilen albüm.',
    coverUrl: '/assets/aistudio/TAN_3847_85834d6f.JPG',
    bundlePrice: Number(payload.bundlePrice) || 1600,
    defaultPhotoPrice: Number(payload.defaultPhotoPrice) || 350,
    visibility: payload.visibility,
    accessPin: payload.visibility === 'pin' ? payload.accessPin || '2026' : undefined,
    watermarkConfig: { ...payload.watermarkConfig },
    shareCount: 0,
    createdAt: new Date().toISOString(),
  };

  const nextState = saveStudioState({
    ...state,
    albums: [created, ...state.albums],
  });

  return { state: nextState, created };
}

export function patchAlbumLocal(albumId: string, patch: Partial<Album>): StudioState {
  const state = loadStudioState();
  const albums = state.albums.map((alb) => (alb.id === albumId ? { ...alb, ...patch } : alb));
  return saveStudioState({ ...state, albums });
}

export function deleteAlbumLocal(albumId: string): StudioState {
  const state = loadStudioState();
  return saveStudioState({
    ...state,
    albums: state.albums.filter((a) => a.id !== albumId),
    photos: state.photos.filter((p) => p.albumId !== albumId),
  });
}

export function deletePhotoLocal(photoId: string): StudioState {
  const state = loadStudioState();
  return saveStudioState({
    ...state,
    photos: state.photos.filter((p) => p.id !== photoId),
  });
}

export function updateWatermarkConfigLocal(
  config: WatermarkConfig,
  applyAll: boolean
): StudioState {
  const state = loadStudioState();
  const albums = applyAll
    ? state.albums.map((alb) => ({ ...alb, watermarkConfig: { ...config } }))
    : state.albums;
  return saveStudioState({
    ...state,
    globalWatermark: { ...config },
    albums,
  });
}

export function updateContactSettingsLocal(contactSettings: ContactSettings): StudioState {
  const state = loadStudioState();
  return saveStudioState({
    ...state,
    contactSettings: { ...contactSettings },
  });
}

export function updateAdSlotsLocal(adSlots: AdSlot[]): StudioState {
  const state = loadStudioState();
  return saveStudioState({
    ...state,
    adSlots: adSlots.map((slot) => ({ ...slot })),
  });
}

export function createNewsArticleLocal(payload: {
  title: string;
  category: string;
  summary: string;
  content: string;
  author: string;
  coverUrl: string;
  albumId?: string;
}): StudioState {
  const state = loadStudioState();
  const baseSlug = slugify(payload.title) || 'haber';
  const uniqueSlug = state.news.some((n) => n.slug === baseSlug)
    ? `${baseSlug}-${Date.now().toString(36).slice(-4)}`
    : baseSlug;

  const created: NewsArticle = {
    id: createId('news'),
    slug: uniqueSlug,
    title: payload.title.trim(),
    category: payload.category.trim() || 'Haber',
    summary: payload.summary.trim() || payload.content.trim().slice(0, 150),
    content: payload.content.trim(),
    coverUrl: payload.coverUrl || '/assets/aistudio/TAN_3847_85834d6f.JPG',
    author: payload.author.trim() || 'Cemil Garip & Tandoğan Garip',
    publishedAt: new Date().toISOString(),
    shareCount: 0,
    albumId: payload.albumId || undefined,
    isSeedAsset: false,
  };

  return saveStudioState({
    ...state,
    news: [created, ...state.news],
  });
}

export function deleteNewsArticleLocal(articleId: string): StudioState {
  const state = loadStudioState();
  return saveStudioState({
    ...state,
    news: state.news.filter((n) => n.id !== articleId),
  });
}
