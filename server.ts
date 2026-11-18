import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as cheerio from 'cheerio';
import { fileURLToPath } from 'url';
import type {
  AdSlot,
  Album,
  ContactSettings,
  KtffLeagueData,
  KtffLeagueOption,
  KtffLineupPlayer,
  KtffLivePayload,
  KtffMatchDetail,
  KtffMatchItem,
  KtffMatchOfficial,
  KtffMatchTimelineEvent,
  KtffStandingRow,
  KtffTeamLineup,
  NewsArticle,
  Order,
  PhotoItem,
  StudioState,
  WatermarkConfig,
} from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const PREVIEWS_DIR = path.resolve(UPLOADS_DIR, 'previews');
const ORIGINALS_DIR = path.resolve(UPLOADS_DIR, 'originals');
const ADS_DIR = path.resolve(UPLOADS_DIR, 'ads');
const NEWS_DIR = path.resolve(UPLOADS_DIR, 'news');
const DB_PATH = path.resolve(DATA_DIR, 'db.json');

function ensureDirectories() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, PREVIEWS_DIR, ORIGINALS_DIR, ADS_DIR, NEWS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

const INITIAL_WATERMARK: WatermarkConfig = {
  text: 'CEGAAJANS',
  pattern: 'cegaajans',
  opacity: 0.42,
  fontSize: 30,
  color: 'yellow',
  angle: 0,
};

const INITIAL_CONTACT: ContactSettings = {
  whatsappPhone: '905338889018',
  instagramHandle: 'cegaajans',
  contactNote:
    'Filigransız fotoğraflarınız için, istediğiniz fotoğrafı sepete ekleyip istediğiniz platform üzerinden bizimle iletişime geçebilirsiniz.',
};

const INITIAL_AD_SLOTS: AdSlot[] = [
  {
    id: 'ad-hero-top',
    name: 'Sayfa Başı Üst Banner',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
  },
  {
    id: 'ad-top-leaderboard',
    name: 'Üst Leaderboard Banner',
    sizeLabel: '728 × 90',
    width: 728,
    height: 90,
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

function createInitialNews(now = new Date().toISOString()): NewsArticle[] {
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

function createSeedState(): StudioState {
  const now = new Date().toISOString();
  const albums: Album[] = [
    {
      id: 'alb-futbol-mac-1',
      slug: 'futbol-karsilasmasi',
      title: 'Futbol Karşılaşması',
      category: 'Futbol',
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
    news: createInitialNews(now),
    globalWatermark: INITIAL_WATERMARK,
    contactSettings: INITIAL_CONTACT,
    adSlots: INITIAL_AD_SLOTS,
  };
}

function readDb(): StudioState {
  ensureDirectories();
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedState();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StudioState;
    let changed = false;
    if (!parsed.contactSettings) {
      parsed.contactSettings = { ...INITIAL_CONTACT };
      changed = true;
    } else {
      if (parsed.contactSettings.whatsappPhone === '905550000000') {
        parsed.contactSettings.whatsappPhone = INITIAL_CONTACT.whatsappPhone;
        changed = true;
      }
      if (parsed.contactSettings.instagramHandle === 'cegaajansfoto') {
        parsed.contactSettings.instagramHandle = INITIAL_CONTACT.instagramHandle;
        changed = true;
      }
    }
    if (
      parsed.globalWatermark &&
      parsed.globalWatermark.pattern === 'diagonal' &&
      parsed.globalWatermark.text === 'CEGAAJANS FOTO'
    ) {
      parsed.globalWatermark = { ...INITIAL_WATERMARK };
      changed = true;
    }
    if (Array.isArray(parsed.albums)) {
      for (const alb of parsed.albums) {
        if (
          alb.watermarkConfig &&
          alb.watermarkConfig.pattern === 'diagonal' &&
          alb.watermarkConfig.text === 'CEGAAJANS FOTO'
        ) {
          alb.watermarkConfig = { ...INITIAL_WATERMARK };
          changed = true;
        }
      }
    }
    if (Array.isArray(parsed.photos)) {
      const counterByAlbum = new Map<string, number>();
      for (const ph of parsed.photos) {
        const currentCount = (counterByAlbum.get(ph.albumId) || 0) + 1;
        counterByAlbum.set(ph.albumId, currentCount);
        if (!ph.photoNumber) {
          ph.photoNumber = String(currentCount).padStart(3, '0');
          changed = true;
        }
      }
    }
    if (!Array.isArray(parsed.news)) {
      parsed.news = createInitialNews();
      changed = true;
    }
    if (!Array.isArray(parsed.adSlots)) {
      parsed.adSlots = [...INITIAL_AD_SLOTS];
      changed = true;
    } else if (!parsed.adSlots.some((s) => s.id === 'ad-hero-top')) {
      parsed.adSlots = [INITIAL_AD_SLOTS[0], ...parsed.adSlots];
      changed = true;
    }
    if (changed) {
      fs.writeFileSync(DB_PATH, JSON.stringify(parsed, null, 2), 'utf8');
    }
    return parsed;
  } catch {
    const seed = createSeedState();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
}

function writeDb(state: StudioState) {
  ensureDirectories();
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf8');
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

function saveBase64Image(dataUrl: string, targetDir: string, prefix: string): string {
  const match = /^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Geçersiz görsel veri biçimi.');
  }
  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw === 'png' ? 'png' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  const filename = `${prefix}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const fullPath = path.join(targetDir, filename);
  fs.writeFileSync(fullPath, buffer);
  return filename;
}

async function startServer() {
  ensureDirectories();
  const app = express();
  const PORT = 3000;

  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Oldtricks010203';
  const adminTokens = new Set<string>();

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const token = String(req.headers['x-admin-token'] || '');
    if (!token || !adminTokens.has(token)) {
      res.status(401).json({ error: 'Yönetici oturumu doğrulanmadı.' });
      return;
    }
    next();
  };

  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noai, noimageai');
    next();
  });

  app.use(express.json({ limit: '80mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Admin login / verify / logout
  app.post('/api/admin/login', (req, res) => {
    const { password } = req.body as { password?: string };
    if (!password || password !== ADMIN_PASSWORD) {
      res.status(401).json({ ok: false, error: 'Hatalı yönetici şifresi.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.add(token);
    res.json({ ok: true, token });
  });

  app.get('/api/admin/verify', (req, res) => {
    const token = String(req.headers['x-admin-token'] || '');
    res.json({ authenticated: Boolean(token && adminTokens.has(token)) });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = String(req.headers['x-admin-token'] || '');
    if (token) adminTokens.delete(token);
    res.json({ ok: true });
  });

  // Public state endpoint (strips accessPin values from public albums payload)
  app.get('/api/state', (_req, res) => {
    const db = readDb();
    const safeAlbums = db.albums.map((a) => ({
      ...a,
      accessPin: a.visibility === 'pin' ? 'PROTECTED' : undefined,
    }));
    res.json({
      albums: safeAlbums,
      photos: db.photos,
      orders: db.orders,
      news: db.news || [],
      globalWatermark: db.globalWatermark,
      contactSettings: db.contactSettings || INITIAL_CONTACT,
      adSlots: db.adSlots || INITIAL_AD_SLOTS,
    });
  });

  // --- News CRUD & Share Routes ---
  app.post('/api/news', requireAdmin, (req, res) => {
    const db = readDb();
    const body = req.body as Partial<NewsArticle>;
    if (!body.title?.trim() || !body.content?.trim()) {
      res.status(400).json({ error: 'Haber başlığı ve metni zorunludur.' });
      return;
    }

    let coverUrl = body.coverUrl?.trim() || '/assets/aistudio/TAN_3847_85834d6f.JPG';
    let isSeedAsset = coverUrl.startsWith('/assets/aistudio/');
    if (coverUrl.startsWith('data:image/')) {
      const savedName = saveBase64Image(coverUrl, NEWS_DIR, 'news');
      coverUrl = `/uploads/news/${savedName}`;
      isSeedAsset = false;
    }

    const baseSlug = slugify(body.title) || 'haber';
    const exists = (db.news || []).some((n) => n.slug === baseSlug);
    const slug = exists ? `${baseSlug}-${crypto.randomUUID().slice(0, 4)}` : baseSlug;

    const article: NewsArticle = {
      id: `news-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      title: body.title.trim(),
      category: body.category?.trim() || 'Haber',
      summary:
        body.summary?.trim() ||
        body.content.trim().slice(0, 180) + (body.content.trim().length > 180 ? '...' : ''),
      content: body.content.trim(),
      coverUrl,
      author: body.author?.trim() || 'Cemil Garip & Tandoğan Garip',
      publishedAt: new Date().toISOString(),
      shareCount: 0,
      albumId: body.albumId?.trim() || undefined,
      isSeedAsset,
    };

    db.news = [article, ...(db.news || [])];
    writeDb(db);
    res.status(201).json(article);
  });

  app.delete('/api/news/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const before = (db.news || []).length;
    db.news = (db.news || []).filter((n) => n.id !== req.params.id);
    if (db.news.length === before) {
      res.status(404).json({ error: 'Haber bulunamadı.' });
      return;
    }
    writeDb(db);
    res.json({ ok: true });
  });

  app.post('/api/news/:id/share', (req, res) => {
    const db = readDb();
    const idx = (db.news || []).findIndex((n) => n.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Haber bulunamadı.' });
      return;
    }
    db.news[idx].shareCount += 1;
    writeDb(db);
    res.json({ shareCount: db.news[idx].shareCount });
  });

  // --- KTFF Live Scores, Standings & Fixtures Proxy (https://ktff.org/) ---
  const KTFF_LEAGUES: KtffLeagueOption[] = [
    { slug: 'aksa-super-lig-163', name: 'AKSA Süper Lig', shortName: 'Süper Lig' },
    { slug: 'aksa-1lig-164', name: 'AKSA 1. Lig', shortName: '1. Lig' },
    { slug: 'aksa-a2-super-lig-165', name: 'AKSA A2 Süper Lig', shortName: 'A2 Süper Lig' },
    { slug: 'aksa-a2-1lig-166', name: 'AKSA A2 1. Lig', shortName: 'A2 1. Lig' },
    { slug: 'digiturk-kibris-btm-1lig-kirmizi-grup', name: 'BTM 1. Lig Kırmızı Grup', shortName: 'BTM Kırmızı' },
    { slug: 'digiturk-kibris-btm-1lig-beyaz-grup', name: 'BTM 1. Lig Beyaz Grup', shortName: 'BTM Beyaz' },
    { slug: 'u17-elit-lig-245', name: 'Digiturk Kıbrıs U17 Elit Lig', shortName: 'U17 Elit' },
  ];

  async function fetchKtffText(url: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CegaAjansBot/1.0; +https://ktff.org/)',
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`KTFF HTTP ${response.status}`);
      }
      return await response.text();
    } finally {
      clearTimeout(timeout);
    }
  }

  function absolutizeKtffUrl(url?: string): string | undefined {
    if (!url) return undefined;
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/')) return `https://ktff.org${url}`;
    return `https://ktff.org/${url}`;
  }

  const TR_MONTH_MAP: Record<string, number> = {
    ocak: 1,
    şubat: 2,
    subat: 2,
    mart: 3,
    nisan: 4,
    mayıs: 5,
    mayis: 5,
    haziran: 6,
    temmuz: 7,
    ağustos: 8,
    agustos: 8,
    eylül: 9,
    eylul: 9,
    ekim: 10,
    kasım: 11,
    kasim: 11,
    aralık: 12,
    aralik: 12,
  };

  function parseCyprusMatchTimestamp(dateLabel?: string, time?: string): number | undefined {
    const combined = `${dateLabel || ''} ${time || ''}`.trim();
    if (!combined) return undefined;
    const dateMatch = combined.match(/(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})/);
    if (!dateMatch) return undefined;

    const day = Number.parseInt(dateMatch[1], 10);
    const monthKey = dateMatch[2].toLocaleLowerCase('tr-TR');
    const year = Number.parseInt(dateMatch[3], 10);
    const month = TR_MONTH_MAP[monthKey];
    if (!month || !Number.isFinite(day) || !Number.isFinite(year)) return undefined;

    const timeMatch = (time || combined).match(/(\d{1,2})[:.](\d{2})/);
    const hour = timeMatch ? Number.parseInt(timeMatch[1], 10) : 14;
    const minute = timeMatch ? Number.parseInt(timeMatch[2], 10) : 0;

    const tzOffset = month >= 4 && month <= 10 ? '+03:00' : '+02:00';
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(
      hour
    ).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00${tzOffset}`;
    const ts = Date.parse(iso);
    return Number.isFinite(ts) ? ts : undefined;
  }

  function parseKtffFixturesHtml(html: string, league: KtffLeagueOption): {
    season: string;
    currentWeek: number;
    weeks: number[];
    byeTeam?: string;
    fixtures: KtffMatchItem[];
    teamLogos: Record<string, string>;
  } {
    const $ = cheerio.load(html);
    const fixtures: KtffMatchItem[] = [];
    const teamLogos: Record<string, string> = {};
    const nowTs = Date.now();

    const seasonText = $('.league-fixtures-heading, .page-heading__subtitle, .competition-season')
      .text()
      .match(/20\d{2}\s*-\s*20\d{2}/)?.[0];
    const season = seasonText ? seasonText.replace(/\s+/g, '') : '2026-2027';

    const weeksSet = new Set<number>();
    $('a[href*="?hafta="]').each((_i, el) => {
      const href = $(el).attr('href') || '';
      const m = href.match(/hafta=(\d+)/);
      if (m) weeksSet.add(Number.parseInt(m[1], 10));
    });
    const weeks = Array.from(weeksSet).sort((a, b) => a - b);

    let currentWeek = 1;
    const weekBadgeText = $('.league-fixtures-week__badge, .league-fixtures-week h3, .league-fixtures-week')
      .text()
      .match(/(\d+)\.\s*Hafta/i);
    if (weekBadgeText) {
      currentWeek = Number.parseInt(weekBadgeText[1], 10);
    } else if (weeks.length > 0) {
      currentWeek = weeks[0];
    }

    let byeTeam: string | undefined;
    $('.league-fixtures-bye, .league-fixture-bye').each((_i, el) => {
      const t = $(el).text().replace(/Bu haftayı bay geçen takım/i, '').trim();
      if (t) byeTeam = t;
    });
    if (!byeTeam) {
      const bodyText = $('body').text();
      const byeMatch = bodyText.match(/Bu haftayı bay geçen takım\s+([^\n]+)/i);
      if (byeMatch) byeTeam = byeMatch[1].trim();
    }

    $('.league-fixture-day').each((dayIdx, dayEl) => {
      const dateLabel = $(dayEl).find('.league-fixture-day__heading').text().replace(/\s+/g, ' ').trim();
      $(dayEl)
        .find('.league-fixture-match')
        .each((mIdx, matchEl) => {
          const teams = $(matchEl).find('.league-fixture-team');
          const homeEl = teams.eq(0);
          const awayEl = teams.eq(1);
          const homeTeam = homeEl.find('.league-fixture-team__name').text().replace(/\s+/g, ' ').trim();
          const awayTeam = awayEl.find('.league-fixture-team__name').text().replace(/\s+/g, ' ').trim();
          const homeLogo = absolutizeKtffUrl(homeEl.find('.league-fixture-team__mark img').attr('src'));
          const awayLogo = absolutizeKtffUrl(awayEl.find('.league-fixture-team__mark img').attr('src'));

          if (homeTeam && homeLogo) teamLogos[homeTeam] = homeLogo;
          if (awayTeam && awayLogo) teamLogos[awayTeam] = awayLogo;

          const time = $(matchEl).find('.league-fixture-result__time').text().replace(/\s+/g, ' ').trim();
          const scoreEl = $(matchEl).find('.league-fixture-result__score');
          const rawScore = scoreEl.text().replace(/\s+/g, ' ').trim();
          const isPending = scoreEl.hasClass('is-pending') || /^vs$/i.test(rawScore) || !/\d/.test(rawScore);

          let homeScore = '';
          let awayScore = '';
          const scoreNums = rawScore.match(/(\d+)\s*[-:]\s*(\d+)/);
          if (scoreNums) {
            homeScore = scoreNums[1];
            awayScore = scoreNums[2];
          }

          const href = absolutizeKtffUrl($(matchEl).attr('href'));
          const metaText = $(matchEl).find('.league-fixture-result__meta').text().replace(/\s+/g, ' ').trim();
          const idFromHref = href?.match(/\/maclar\/(\d+)/)?.[1] || `${league.slug}-${dayIdx}-${mIdx}`;

          const hasLiveDomFlag =
            $(matchEl).hasClass('is-live') ||
            scoreEl.hasClass('is-live') ||
            $(matchEl).find('.is-live, .badge--live, .match-status--live').length > 0 ||
            /canl[ıi]|devre|\d+\s*'/i.test(metaText);

          const isExplicitlyFinished = /maç sonucu|\bms\b|bitti|ertelendi|iptal/i.test(metaText);
          const kickoffTs = parseCyprusMatchTimestamp(dateLabel, time);
          const elapsedMin =
            typeof kickoffTs === 'number' ? Math.floor((nowTs - kickoffTs) / 60_000) : undefined;

          const isWithinLiveWindow =
            Boolean(scoreNums) &&
            !isExplicitlyFinished &&
            typeof elapsedMin === 'number' &&
            elapsedMin >= -10 &&
            elapsedMin <= 120;

          const isLive = hasLiveDomFlag || isWithinLiveWindow;
          let liveMinute: string | undefined;
          if (isLive) {
            if (metaText && !isExplicitlyFinished) {
              liveMinute = metaText;
            } else if (typeof elapsedMin === 'number' && elapsedMin >= 0) {
              if (elapsedMin <= 45) liveMinute = `${Math.max(1, elapsedMin)}'`;
              else if (elapsedMin <= 60) liveMinute = 'Devre Arası';
              else liveMinute = `${Math.min(90, elapsedMin - 15)}'`;
            } else {
              liveMinute = 'CANLI';
            }
          }

          if (homeTeam && awayTeam) {
            fixtures.push({
              id: idFromHref,
              leagueName: league.name,
              leagueSlug: league.slug,
              dateLabel,
              time: time || '-',
              minute: liveMinute,
              homeTeam,
              homeLogo,
              awayTeam,
              awayLogo,
              homeScore: isLive && !scoreNums ? '0' : homeScore,
              awayScore: isLive && !scoreNums ? '0' : awayScore,
              scoreText:
                isLive && !scoreNums
                  ? '0 - 0'
                  : isPending
                    ? 'vs'
                    : `${homeScore} - ${awayScore}`,
              isLive,
              isPlayed: !isLive && !isPending && Boolean(scoreNums),
              matchUrl: href,
            });
          }
        });
    });

    return {
      season,
      currentWeek,
      weeks: weeks.length > 0 ? weeks : [currentWeek],
      byeTeam,
      fixtures,
      teamLogos,
    };
  }

  function parseKtffStandingsHtml(
    html: string,
    teamLogos: Record<string, string>
  ): KtffStandingRow[] {
    const $ = cheerio.load(html);
    const rows: KtffStandingRow[] = [];
    const table = $('table.table-standings--full, table.table-standings').first();

    table.find('tbody tr').each((_i, tr) => {
      const tds = $(tr).find('td');
      if (tds.length < 10) return;

      const rankText = tds.eq(0).text().replace(/\s+/g, ' ').trim();
      const rank = Number.parseInt(rankText, 10);
      const styleAttr = tds.eq(0).attr('style') || '';
      const zoneColor = styleAttr.match(/--standing-position-color:\s*([^;]+)/i)?.[1]?.trim();

      const teamCell = tds.eq(1);
      const team =
        teamCell.find('.team-meta__name').text().replace(/\s+/g, ' ').trim() ||
        teamCell.text().replace(/\s+/g, ' ').trim();
      const inlineLogo = absolutizeKtffUrl(teamCell.find('img').attr('src'));

      const played = Number.parseInt(tds.eq(2).text().trim(), 10) || 0;
      const won = Number.parseInt(tds.eq(3).text().trim(), 10) || 0;
      const drawn = Number.parseInt(tds.eq(4).text().trim(), 10) || 0;
      const lost = Number.parseInt(tds.eq(5).text().trim(), 10) || 0;
      const gf = Number.parseInt(tds.eq(6).text().trim(), 10) || 0;
      const ga = Number.parseInt(tds.eq(7).text().trim(), 10) || 0;
      const gd = tds.eq(8).text().replace(/\s+/g, ' ').trim() || '0';
      const points = Number.parseInt(tds.eq(9).text().trim(), 10) || 0;

      if (team && Number.isFinite(rank)) {
        rows.push({
          rank,
          team,
          logoUrl: inlineLogo || teamLogos[team],
          played,
          won,
          drawn,
          lost,
          gf,
          ga,
          gd,
          points,
          zoneColor,
        });
      }
    });

    return rows;
  }

  let ktffLiveCache: { expiresAt: number; payload: KtffLivePayload } | null = null;
  const ktffLeagueCache = new Map<string, { expiresAt: number; data: KtffLeagueData }>();
  const ktffMatchCache = new Map<string, { expiresAt: number; data: KtffMatchDetail }>();
  const ktffTeamLogosCache: Record<string, string> = {};

  function parseKtffLineupCard(
    $: cheerio.CheerioAPI,
    cardEl: ReturnType<cheerio.CheerioAPI>
  ): KtffTeamLineup {
    const teamName = cardEl.find('.match-lineup__header h2').text().replace(/\s+/g, ' ').trim();
    const logoUrl = absolutizeKtffUrl(cardEl.find('.match-lineup__logo img').attr('src'));

    const parseGroup = (groupKey: string): KtffLineupPlayer[] => {
      const list: KtffLineupPlayer[] = [];
      cardEl
        .find(`[data-lineup-group="${groupKey}"] .match-lineup__row`)
        .each((_idx, rowEl) => {
          const row = $(rowEl);
          const number = row.find('.match-lineup__number').text().replace(/\s+/g, ' ').trim();
          const name =
            row.find('.match-lineup__person-name strong').text().replace(/\s+/g, ' ').trim() ||
            row.find('.match-lineup__person-link').text().replace(/\s+/g, ' ').trim();
          const badges: string[] = [];
          row.find('.match-lineup__event').each((_eIdx, evEl) => {
            const title = ($(evEl).attr('title') || '').replace(/\s+/g, ' ').trim();
            const txt = $(evEl).text().replace(/\s+/g, ' ').trim();
            if (title) badges.push(title);
            else if (txt) badges.push(txt);
          });
          if (name) {
            list.push({ number, name, badges });
          }
        });
      return list;
    };

    return {
      teamName,
      logoUrl,
      starting: parseGroup('starting'),
      substitutes: parseGroup('substitute'),
      staff: parseGroup('technical_staff'),
    };
  }

  function parseKtffMatchTimeline(
    $: cheerio.CheerioAPI
  ): KtffMatchTimelineEvent[] {
    const events: KtffMatchTimelineEvent[] = [];

    $('.match-timeline__row').each((_idx, rowEl) => {
      const row = $(rowEl);
      const minute = row.find('.match-timeline__minute').first().text().replace(/\s+/g, ' ').trim();
      const homeCell = row.find('.match-timeline__event--home');
      const awayCell = row.find('.match-timeline__event--away');

      const parseSide = (
        cell: ReturnType<cheerio.CheerioAPI>,
        side: 'home' | 'away'
      ): KtffMatchTimelineEvent | null => {
        if (!cell.length) return null;
        const text = cell.text().replace(/\s+/g, ' ').trim();
        if (!text) return null;

        const subOutIcon = cell.find('.match-timeline__substitution-out');
        const subInIcon = cell.find('.match-timeline__substitution-in');
        const links = cell
          .find('.match-timeline__person-link')
          .map((_i, a) => $(a).text().replace(/\s+/g, ' ').trim())
          .get()
          .filter(Boolean);

        if (subOutIcon.length || subInIcon.length) {
          return {
            minute,
            side,
            type: 'substitution',
            playerOut: links[0] || '',
            playerIn: links[1] || '',
            detail: cell.find('small').text().replace(/\s+/g, ' ').trim() || 'Oyuncu değişikliği',
          };
        }

        if (cell.find('.match-timeline__goal').length) {
          const scoreMatch = cell.find('strong > span').not('.match-timeline__player-club').text().trim();
          const detail = cell.find('small').text().replace(/\s+/g, ' ').trim();
          return {
            minute,
            side,
            type: 'goal',
            player: links[0] || text,
            scoreSnapshot: scoreMatch || undefined,
            detail: detail || undefined,
          };
        }

        const cardEl = cell.find('.match-timeline__card');
        if (cardEl.length) {
          const smallText = cell.find('small').text().replace(/\s+/g, ' ').trim();
          const isRed = cardEl.hasClass('match-timeline__card--red');
          const isSecondYellow = /ikinci\s*sarı/i.test(smallText);
          return {
            minute,
            side,
            type: isSecondYellow ? 'yellow-red-card' : isRed ? 'red-card' : 'yellow-card',
            player: links[0] || text,
            detail: smallText || (isRed ? 'Kırmızı kart' : 'Sarı kart'),
          };
        }

        return {
          minute,
          side,
          type: 'status',
          detail: text,
        };
      };

      const homeEv = parseSide(homeCell, 'home');
      const awayEv = parseSide(awayCell, 'away');

      if (homeEv) events.push(homeEv);
      if (awayEv) events.push(awayEv);

      if (!homeEv && !awayEv) {
        const neutralText = row
          .find('.match-timeline__start, .match-timeline__halftim, .match-timeline__halftime, .match-timeline__finish')
          .text()
          .replace(/\s+/g, ' ')
          .trim() || row.text().replace(/\s+/g, ' ').trim();
        if (neutralText) {
          events.push({
            minute,
            side: 'neutral',
            type: 'status',
            detail: neutralText,
          });
        }
      }
    });

    return events;
  }

  function parseKtffMatchDetail(
    id: string,
    summaryHtml: string,
    lineupsHtml: string,
    infoHtml: string
  ): KtffMatchDetail {
    const $s = cheerio.load(summaryHtml);
    const $l = cheerio.load(lineupsHtml);
    const $i = cheerio.load(infoHtml);

    const teamNames = $s('.match-hero__team-name')
      .map((_idx, el) => $s(el).text().replace(/\s+/g, ' ').trim())
      .get();
    const homeTeam = teamNames[0] || '';
    const awayTeam = teamNames[1] || '';

    const homeLogo = absolutizeKtffUrl($s('.match-hero__side--home img').attr('src'));
    const awayLogo = absolutizeKtffUrl($s('.match-hero__side--away img').attr('src'));

    const rawScore = $s('.match-hero__score').text().replace(/\s+/g, ' ').trim();
    const statusLabel = $s('.match-hero__status').text().replace(/\s+/g, ' ').trim();
    const scoreNums = rawScore.match(/(\d+)\s*[-:]\s*(\d+)/);
    const homeScore = scoreNums ? scoreNums[1] : '';
    const awayScore = scoreNums ? scoreNums[2] : '';
    const isLive = /canlı|devre|dk|'\s*$/i.test(statusLabel);
    const isPlayed = Boolean(scoreNums) && !isLive && /sonucu|tamam|ms/i.test(statusLabel || 'Maç Sonucu');

    const metaItems = $s('.match-meta__item')
      .map((_idx, el) => $s(el).text().replace(/\s+/g, ' ').trim())
      .get();
    const matchNo = (metaItems[0] || `Maç No: ${id}`).replace(/^Maç No:\s*/i, '').trim();
    const leagueLabel = metaItems[1] || '';
    const dateTimeLabel = metaItems[2] || '';

    const formTeams = $s('.match-form-card__team');
    const homeForm = formTeams
      .eq(0)
      .find('.match-form__result')
      .map((_idx, el) => $s(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean);
    const awayForm = formTeams
      .eq(1)
      .find('.match-form__result')
      .map((_idx, el) => $s(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean);

    const events = parseKtffMatchTimeline($s);

    const lineupCards = $l('.match-lineup');
    const homeLineup = lineupCards.eq(0).length
      ? parseKtffLineupCard($l, lineupCards.eq(0))
      : { teamName: homeTeam, logoUrl: homeLogo, starting: [], substitutes: [], staff: [] };
    const awayLineup = lineupCards.eq(1).length
      ? parseKtffLineupCard($l, lineupCards.eq(1))
      : { teamName: awayTeam, logoUrl: awayLogo, starting: [], substitutes: [], staff: [] };

    const officials: KtffMatchOfficial[] = [];
    $i('.match-information__row').each((_idx, rowEl) => {
      const role = $i(rowEl).find('span').first().text().replace(/\s+/g, ' ').trim();
      const name = $i(rowEl).find('strong').first().text().replace(/\s+/g, ' ').trim();
      if (role && name) {
        officials.push({ role, name });
      }
    });

    const stadium = $i('.match-information__venue strong').first().text().replace(/\s+/g, ' ').trim();
    const city = $i('.match-information__venue-details').text().replace(/\s+/g, ' ').trim();

    return {
      id,
      matchNo,
      leagueLabel,
      dateTimeLabel,
      statusLabel: statusLabel || (scoreNums ? 'Maç Sonucu' : 'Maç Programı'),
      isLive,
      isPlayed,
      homeTeam,
      homeLogo,
      awayTeam,
      awayLogo,
      homeScore,
      awayScore,
      scoreText: scoreNums ? `${homeScore} - ${awayScore}` : rawScore || 'vs',
      homeForm,
      awayForm,
      events,
      lineups: {
        home: homeLineup,
        away: awayLineup,
      },
      officials,
      venue: stadium ? { stadium, city: city || undefined } : undefined,
      fetchedAt: new Date().toISOString(),
    };
  }

  app.get('/api/ktff/leagues', (_req, res) => {
    res.json(KTFF_LEAGUES);
  });

  app.get('/api/ktff/live', async (_req, res) => {
    const now = Date.now();
    if (ktffLiveCache && ktffLiveCache.expiresAt > now) {
      res.json(ktffLiveCache.payload);
      return;
    }

    try {
      const [snapshotRaw, superFixturesHtml, lig1FixturesHtml] = await Promise.all([
        fetchKtffText('https://ktff.org/storage/live-matches/snapshot.json').catch(() => '{}'),
        fetchKtffText('https://ktff.org/ligler/aksa-super-lig-163/fikstur').catch(() => ''),
        fetchKtffText('https://ktff.org/ligler/aksa-1lig-164/fikstur').catch(() => ''),
      ]);

      let publishedAt = new Date().toISOString();
      const liveMatches: KtffMatchItem[] = [];

      try {
        const snap = JSON.parse(snapshotRaw) as {
          published_at?: string;
          web?: { tr?: Array<Record<string, unknown>> };
          mobile?: { tr?: { data?: Array<Record<string, unknown>> } };
        };
        if (snap.published_at) publishedAt = snap.published_at;
        const rawList =
          (Array.isArray(snap.web?.tr) && snap.web.tr.length > 0
            ? snap.web.tr
            : Array.isArray(snap.mobile?.tr?.data)
              ? snap.mobile.tr.data
              : []) || [];

        rawList.forEach((m, idx) => {
          const homeObj = (m.home_team || m.home || {}) as Record<string, unknown>;
          const awayObj = (m.away_team || m.away || {}) as Record<string, unknown>;
          const homeTeam = String(m.home_team_name || homeObj.name || m.homeName || '').trim();
          const awayTeam = String(m.away_team_name || awayObj.name || m.awayName || '').trim();
          const homeScore = String(m.home_score ?? m.homeScore ?? '0');
          const awayScore = String(m.away_score ?? m.awayScore ?? '0');
          if (homeTeam && awayTeam) {
            liveMatches.push({
              id: String(m.id || m.match_id || `live-${idx}`),
              leagueName: String(m.league_name || m.competition_name || 'Canlı Lig'),
              time: String(m.kickoff_time || m.time || ''),
              minute: String(m.minute || m.status_label || 'CANLI'),
              homeTeam,
              homeLogo: absolutizeKtffUrl(String(homeObj.logo || m.home_logo || '')),
              awayTeam,
              awayLogo: absolutizeKtffUrl(String(awayObj.logo || m.away_logo || '')),
              homeScore,
              awayScore,
              scoreText: `${homeScore} - ${awayScore}`,
              isLive: true,
              isPlayed: false,
              matchUrl: absolutizeKtffUrl(String(m.url || '')),
            });
          }
        });
      } catch {
        // Ignore snapshot parse issues and continue with fixtures
      }

      const superParsed = superFixturesHtml
        ? parseKtffFixturesHtml(superFixturesHtml, KTFF_LEAGUES[0])
        : { currentWeek: 1, weeks: [1], fixtures: [] as KtffMatchItem[] };
      const lig1Parsed = lig1FixturesHtml
        ? parseKtffFixturesHtml(lig1FixturesHtml, KTFF_LEAGUES[1])
        : { currentWeek: 1, weeks: [1], fixtures: [] as KtffMatchItem[] };

      const nextWeekPromises: Promise<KtffMatchItem[]>[] = [];
      if (
        superParsed.fixtures.length > 0 &&
        superParsed.fixtures.every((m) => m.isPlayed || m.isLive) &&
        superParsed.weeks.includes(superParsed.currentWeek + 1)
      ) {
        nextWeekPromises.push(
          fetchKtffText(
            `https://ktff.org/ligler/${KTFF_LEAGUES[0].slug}/fikstur?hafta=${superParsed.currentWeek + 1}`
          )
            .then((html) => parseKtffFixturesHtml(html, KTFF_LEAGUES[0]).fixtures)
            .catch(() => [])
        );
      }
      if (
        lig1Parsed.fixtures.length > 0 &&
        lig1Parsed.fixtures.every((m) => m.isPlayed || m.isLive) &&
        lig1Parsed.weeks.includes(lig1Parsed.currentWeek + 1)
      ) {
        nextWeekPromises.push(
          fetchKtffText(
            `https://ktff.org/ligler/${KTFF_LEAGUES[1].slug}/fikstur?hafta=${lig1Parsed.currentWeek + 1}`
          )
            .then((html) => parseKtffFixturesHtml(html, KTFF_LEAGUES[1]).fixtures)
            .catch(() => [])
        );
      }

      const nextWeekLists = await Promise.all(nextWeekPromises);
      const nextWeekFixtures = nextWeekLists.flat();

      const combinedFixtures = [
        ...superParsed.fixtures,
        ...lig1Parsed.fixtures,
        ...nextWeekFixtures,
      ];

      for (const fix of combinedFixtures) {
        const snapIdx = liveMatches.findIndex(
          (lm) =>
            lm.id === fix.id ||
            (lm.homeTeam === fix.homeTeam && lm.awayTeam === fix.awayTeam)
        );
        if (snapIdx >= 0) {
          liveMatches[snapIdx] = {
            ...fix,
            ...liveMatches[snapIdx],
            id: fix.id || liveMatches[snapIdx].id,
            leagueSlug: fix.leagueSlug,
            leagueName: fix.leagueName || liveMatches[snapIdx].leagueName,
            dateLabel: fix.dateLabel,
            homeLogo: liveMatches[snapIdx].homeLogo || fix.homeLogo,
            awayLogo: liveMatches[snapIdx].awayLogo || fix.awayLogo,
            isLive: true,
            isPlayed: false,
          };
        } else if (fix.isLive) {
          liveMatches.push(fix);
        }
      }

      const liveIds = new Set(liveMatches.map((m) => m.id));

      const todayMatches = combinedFixtures
        .filter((m) => !m.isPlayed && !m.isLive && !liveIds.has(m.id))
        .sort((a, b) => {
          const ta = parseCyprusMatchTimestamp(a.dateLabel, a.time) ?? Number.MAX_SAFE_INTEGER;
          const tb = parseCyprusMatchTimestamp(b.dateLabel, b.time) ?? Number.MAX_SAFE_INTEGER;
          return ta - tb;
        });

      const recentResults = combinedFixtures
        .filter((m) => m.isPlayed && !liveIds.has(m.id))
        .sort((a, b) => {
          const ta = parseCyprusMatchTimestamp(a.dateLabel, a.time) ?? 0;
          const tb = parseCyprusMatchTimestamp(b.dateLabel, b.time) ?? 0;
          return tb - ta;
        });

      const payload: KtffLivePayload = {
        source: 'ktff.org',
        publishedAt,
        liveMatches,
        todayMatches,
        recentResults,
        fetchedAt: new Date().toISOString(),
      };

      ktffLiveCache = { expiresAt: now + 30 * 1000, payload };
      res.json(payload);
    } catch (err) {
      if (ktffLiveCache) {
        res.json(ktffLiveCache.payload);
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Canlı skor verileri şu an alınamadı.',
      });
    }
  });

  app.get('/api/ktff/match/:id', async (req, res) => {
    const matchId = String(req.params.id || '').replace(/[^0-9]/g, '');
    if (!matchId) {
      res.status(400).json({ error: 'Geçersiz maç numarası.' });
      return;
    }

    const now = Date.now();
    const cached = ktffMatchCache.get(matchId);
    if (cached && cached.expiresAt > now) {
      res.json(cached.data);
      return;
    }

    try {
      const baseUrl = `https://ktff.org/maclar/${matchId}`;
      const [summaryHtml, lineupsHtml, infoHtml] = await Promise.all([
        fetchKtffText(`${baseUrl}?tab=summary`),
        fetchKtffText(`${baseUrl}?tab=lineups`).catch(() => ''),
        fetchKtffText(`${baseUrl}?tab=information`).catch(() => ''),
      ]);

      const data = parseKtffMatchDetail(matchId, summaryHtml, lineupsHtml, infoHtml);
      const ttl = data.isLive ? 25 * 1000 : 2 * 60 * 1000;
      ktffMatchCache.set(matchId, { expiresAt: now + ttl, data });
      res.json(data);
    } catch (err) {
      if (cached) {
        res.json(cached.data);
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Maç detay verileri şu an alınamadı.',
      });
    }
  });

  app.get('/api/ktff/league/:slug', async (req, res) => {
    const league = KTFF_LEAGUES.find((l) => l.slug === req.params.slug) || KTFF_LEAGUES[0];
    const requestedWeek = req.query.hafta ? String(req.query.hafta).replace(/[^0-9]/g, '') : '';
    const cacheKey = `${league.slug}::${requestedWeek || 'current'}`;
    const now = Date.now();

    const cached = ktffLeagueCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.json(cached.data);
      return;
    }

    try {
      const standingsUrl = `https://ktff.org/ligler/${league.slug}/puan-durumu`;
      const fixturesUrl = `https://ktff.org/ligler/${league.slug}/fikstur${
        requestedWeek ? `?hafta=${requestedWeek}` : ''
      }`;

      const [standingsHtml, fixturesHtml] = await Promise.all([
        fetchKtffText(standingsUrl),
        fetchKtffText(fixturesUrl),
      ]);

      const parsedFixtures = parseKtffFixturesHtml(fixturesHtml, league);
      Object.assign(ktffTeamLogosCache, parsedFixtures.teamLogos);

      let standings = parseKtffStandingsHtml(standingsHtml, {
        ...ktffTeamLogosCache,
        ...parsedFixtures.teamLogos,
      });

      const missingLogoRow = standings.find((r) => !r.logoUrl);
      if (missingLogoRow) {
        const altWeek =
          parsedFixtures.currentWeek > 1
            ? parsedFixtures.currentWeek - 1
            : parsedFixtures.weeks.find((w) => w !== parsedFixtures.currentWeek) || 1;
        if (altWeek && altWeek !== parsedFixtures.currentWeek) {
          const altHtml = await fetchKtffText(
            `https://ktff.org/ligler/${league.slug}/fikstur?hafta=${altWeek}`
          ).catch(() => '');
          if (altHtml) {
            const altParsed = parseKtffFixturesHtml(altHtml, league);
            Object.assign(ktffTeamLogosCache, altParsed.teamLogos);
            standings = standings.map((r) => ({
              ...r,
              logoUrl: r.logoUrl || ktffTeamLogosCache[r.team],
            }));
          }
        }
      }

      const data: KtffLeagueData = {
        league,
        season: parsedFixtures.season,
        currentWeek: requestedWeek ? Number.parseInt(requestedWeek, 10) : parsedFixtures.currentWeek,
        weeks: parsedFixtures.weeks,
        byeTeam: parsedFixtures.byeTeam,
        standings,
        fixtures: parsedFixtures.fixtures,
        fetchedAt: new Date().toISOString(),
      };

      ktffLeagueCache.set(cacheKey, { expiresAt: now + 3 * 60 * 1000, data });
      res.json(data);
    } catch (err) {
      if (cached) {
        res.json(cached.data);
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Lig verileri şu an alınamadı.',
      });
    }
  });

  // Update standard web ad slots
  app.put('/api/ads', requireAdmin, (req, res) => {
    const db = readDb();
    const incoming = req.body as AdSlot[];
    if (!Array.isArray(incoming)) {
      res.status(400).json({ error: 'Geçersiz reklam alanı verisi.' });
      return;
    }

    const updated = incoming.map((slot) => {
      let imageUrl = slot.imageUrl || '';
      if (imageUrl.startsWith('data:image/')) {
        const savedName = saveBase64Image(imageUrl, ADS_DIR, slot.id);
        imageUrl = `/uploads/ads/${savedName}`;
      }
      return {
        ...slot,
        imageUrl: imageUrl || undefined,
        linkUrl: slot.linkUrl?.trim() || undefined,
        sponsorTitle: slot.sponsorTitle?.trim() || undefined,
      };
    });

    db.adSlots = updated;
    writeDb(db);
    res.json(db.adSlots);
  });

  // Update WhatsApp & Instagram contact settings
  app.put('/api/contact', requireAdmin, (req, res) => {
    const db = readDb();
    const body = req.body as Partial<ContactSettings>;
    const cleanPhone = (body.whatsappPhone || '').replace(/[^0-9]/g, '');
    const cleanIg = (body.instagramHandle || '')
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
      .replace(/^@/, '')
      .replace(/\/+$/, '')
      .trim();
    db.contactSettings = {
      whatsappPhone: cleanPhone || INITIAL_CONTACT.whatsappPhone,
      instagramHandle: cleanIg || INITIAL_CONTACT.instagramHandle,
      contactNote: body.contactNote?.trim() || INITIAL_CONTACT.contactNote,
    };
    writeDb(db);
    res.json(db.contactSettings);
  });

  // Update global watermark config
  app.put('/api/watermark', requireAdmin, (req, res) => {
    const db = readDb();
    const config = req.body as WatermarkConfig;
    db.globalWatermark = {
      text: config.text || 'CEGAAJANS',
      pattern: config.pattern || 'cegaajans',
      opacity: Number(config.opacity ?? 0.42),
      fontSize: Number(config.fontSize ?? 30),
      color: config.color === 'white' ? 'white' : 'yellow',
      angle: Number(config.angle ?? 0),
    };
    if (req.query.applyAll === 'true') {
      db.albums = db.albums.map((a) => ({
        ...a,
        watermarkConfig: { ...db.globalWatermark },
      }));
    }
    writeDb(db);
    res.json({ globalWatermark: db.globalWatermark, albums: db.albums });
  });

  // Create album
  app.post('/api/albums', requireAdmin, (req, res) => {
    const db = readDb();
    const body = req.body as Partial<Album>;
    if (!body.title?.trim()) {
      res.status(400).json({ error: 'Albüm başlığı gereklidir.' });
      return;
    }
    const baseSlug = slugify(body.title) || 'album';
    const existingSlug = db.albums.some((a) => a.slug === baseSlug);
    const slug = existingSlug ? `${baseSlug}-${crypto.randomUUID().slice(0, 4)}` : baseSlug;

    const album: Album = {
      id: `alb-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      title: body.title.trim(),
      category: body.category?.trim() || 'Özel Çekim',
      description: body.description?.trim() || 'CegaAjans Foto küratörlü fotoğraf albümü.',
      shootDate: body.shootDate?.trim() || 'Kasım 2026',
      location: body.location?.trim() || 'İstanbul',
      coverUrl: body.coverUrl || '/src/assets/images/hero_studio_camera_1794814741059.jpg',
      homeTeam: body.homeTeam?.trim() || undefined,
      awayTeam: body.awayTeam?.trim() || undefined,
      homeScore: body.homeScore?.trim() || undefined,
      awayScore: body.awayScore?.trim() || undefined,
      bundlePrice: Number(body.bundlePrice) || 1500,
      defaultPhotoPrice: Number(body.defaultPhotoPrice) || 350,
      visibility: body.visibility === 'pin' ? 'pin' : 'public',
      accessPin: body.visibility === 'pin' ? body.accessPin || '1234' : undefined,
      watermarkConfig: body.watermarkConfig || { ...db.globalWatermark },
      shareCount: 0,
      createdAt: new Date().toISOString(),
    };

    db.albums.unshift(album);
    writeDb(db);
    res.status(201).json(album);
  });

  // Update album
  app.patch('/api/albums/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const idx = db.albums.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Albüm bulunamadı.' });
      return;
    }
    const current = db.albums[idx];
    const body = req.body as Partial<Album>;
    db.albums[idx] = {
      ...current,
      title: body.title !== undefined ? body.title.trim() : current.title,
      category: body.category !== undefined ? body.category.trim() : current.category,
      description: body.description !== undefined ? body.description.trim() : current.description,
      location: body.location !== undefined ? body.location.trim() : current.location,
      shootDate: body.shootDate !== undefined ? body.shootDate.trim() : current.shootDate,
      homeTeam: body.homeTeam !== undefined ? body.homeTeam.trim() || undefined : current.homeTeam,
      awayTeam: body.awayTeam !== undefined ? body.awayTeam.trim() || undefined : current.awayTeam,
      homeScore: body.homeScore !== undefined ? body.homeScore.trim() || undefined : current.homeScore,
      awayScore: body.awayScore !== undefined ? body.awayScore.trim() || undefined : current.awayScore,
      bundlePrice: body.bundlePrice !== undefined ? Number(body.bundlePrice) : current.bundlePrice,
      defaultPhotoPrice:
        body.defaultPhotoPrice !== undefined ? Number(body.defaultPhotoPrice) : current.defaultPhotoPrice,
      visibility: body.visibility !== undefined ? body.visibility : current.visibility,
      accessPin:
        body.visibility === 'pin'
          ? body.accessPin && body.accessPin !== 'PROTECTED'
            ? body.accessPin
            : current.accessPin || '1234'
          : body.visibility === 'public'
            ? undefined
            : current.accessPin,
      watermarkConfig: body.watermarkConfig || current.watermarkConfig,
      coverUrl: body.coverUrl || current.coverUrl,
    };
    writeDb(db);
    res.json({
      ...db.albums[idx],
      accessPin: db.albums[idx].visibility === 'pin' ? 'PROTECTED' : undefined,
    });
  });

  // Delete album and its photos
  app.delete('/api/albums/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const exists = db.albums.some((a) => a.id === req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Albüm bulunamadı.' });
      return;
    }
    db.albums = db.albums.filter((a) => a.id !== req.params.id);
    db.photos = db.photos.filter((p) => p.albumId !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  });

  // Verify PIN for private client albums
  app.post('/api/albums/:id/verify-pin', (req, res) => {
    const db = readDb();
    const album = db.albums.find((a) => a.id === req.params.id);
    if (!album) {
      res.status(404).json({ error: 'Albüm bulunamadı.' });
      return;
    }
    if (album.visibility !== 'pin') {
      res.json({ verified: true });
      return;
    }
    const { pin } = req.body as { pin?: string };
    if (pin && pin === album.accessPin) {
      res.json({ verified: true });
    } else {
      res.status(403).json({ verified: false, error: 'Hatalı albüm erişim şifresi.' });
    }
  });

  // Track album share action
  app.post('/api/albums/:id/share', (req, res) => {
    const db = readDb();
    const idx = db.albums.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Albüm bulunamadı.' });
      return;
    }
    db.albums[idx].shareCount += 1;
    writeDb(db);
    res.json({ shareCount: db.albums[idx].shareCount });
  });

  // Bulk photo upload endpoint
  app.post('/api/photos/bulk', requireAdmin, (req, res) => {
    const db = readDb();
    const { albumId, items } = req.body as {
      albumId: string;
      items: Array<{
        photoNumber?: string;
        title: string;
        filename: string;
        previewDataUrl: string;
        originalDataUrl: string;
        width: number;
        height: number;
        fileSizeLabel: string;
        price: number;
        commercialPrice?: number;
        exif?: PhotoItem['exif'];
      }>;
    };

    const albumIdx = db.albums.findIndex((a) => a.id === albumId);
    if (albumIdx === -1) {
      res.status(404).json({ error: 'Hedef albüm bulunamadı.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Yüklenecek fotoğraf bulunamadı.' });
      return;
    }

    const existingNums = db.photos
      .filter((p) => p.albumId === albumId)
      .map((p) => Number.parseInt(p.photoNumber || '0', 10))
      .filter((n) => Number.isFinite(n));
    let nextSeq = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
    const usedNums = new Set(
      db.photos.filter((p) => p.albumId === albumId).map((p) => p.photoNumber).filter(Boolean)
    );

    const createdPhotos: PhotoItem[] = [];
    for (const item of items) {
      const previewFile = saveBase64Image(item.previewDataUrl, PREVIEWS_DIR, 'prev');
      const originalFile = saveBase64Image(item.originalDataUrl, ORIGINALS_DIR, 'orig');
      const unitPrice = Number(item.price) || db.albums[albumIdx].defaultPhotoPrice || 350;

      let assignedNumber = item.photoNumber?.trim();
      if (!assignedNumber || usedNums.has(assignedNumber)) {
        while (usedNums.has(String(nextSeq).padStart(3, '0'))) {
          nextSeq += 1;
        }
        assignedNumber = String(nextSeq).padStart(3, '0');
        nextSeq += 1;
      }
      usedNums.add(assignedNumber);

      const photo: PhotoItem = {
        id: `ph-${crypto.randomUUID().slice(0, 8)}`,
        albumId,
        photoNumber: assignedNumber,
        title: item.title?.trim() || item.filename.replace(/\.[^.]+$/, ''),
        filename: item.filename || `${previewFile}`,
        previewUrl: `/uploads/previews/${previewFile}`,
        originalUrl: `/uploads/originals/${originalFile}`,
        isSeedAsset: false,
        width: Number(item.width) || 4000,
        height: Number(item.height) || 3000,
        fileSizeLabel: item.fileSizeLabel || '4.2 MB',
        exif: item.exif || {
          camera: 'CegaAjans Stüdyo',
          lens: '50mm f/1.4',
          iso: 'ISO 200',
          aperture: 'f/2.8',
          shutter: '1/250s',
        },
        price: unitPrice,
        commercialPrice: Number(item.commercialPrice) || Math.round(unitPrice * 2.5),
        createdAt: new Date().toISOString(),
      };
      createdPhotos.push(photo);
      db.photos.unshift(photo);
    }

    // Set cover if album still uses fallback camera cover
    if (
      createdPhotos.length > 0 &&
      db.albums[albumIdx].coverUrl === '/src/assets/images/hero_studio_camera_1794814741059.jpg'
    ) {
      db.albums[albumIdx].coverUrl = createdPhotos[0].previewUrl;
    }

    writeDb(db);
    res.status(201).json({ photos: createdPhotos, album: db.albums[albumIdx] });
  });

  // Delete photo
  app.delete('/api/photos/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const target = db.photos.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
      return;
    }
    db.photos = db.photos.filter((p) => p.id !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  });

  // Create order and unlock clean downloads
  app.post('/api/orders', (req, res) => {
    const db = readDb();
    const { customerName, customerEmail, company, items } = req.body as {
      customerName: string;
      customerEmail: string;
      company?: string;
      items: Order['items'];
    };

    if (!customerName?.trim() || !customerEmail?.trim() || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Müşteri adı, e-posta ve sepet öğeleri zorunludur.' });
      return;
    }

    const total = items.reduce((sum, item) => sum + Number(item.price || 0), 0);
    const order: Order = {
      id: `ORD-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      company: company?.trim() || undefined,
      items,
      total,
      status: 'completed',
      downloadToken: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };

    db.orders.unshift(order);
    writeDb(db);
    res.status(201).json(order);
  });

  // Clean unwatermarked file download endpoint (requires valid order downloadToken or studio mode)
  app.get('/api/download/:photoId', (req, res) => {
    const db = readDb();
    const photo = db.photos.find((p) => p.id === req.params.photoId);
    if (!photo) {
      res.status(404).json({ error: 'Fotoğraf bulunamadı.' });
      return;
    }

    const token = String(req.query.token || '');
    const adminTokenHeader = String(req.headers['x-admin-token'] || req.query.adminToken || '');
    const isStudio = req.query.studio === '1' && Boolean(adminTokenHeader && adminTokens.has(adminTokenHeader));
    const order = db.orders.find((o) => o.downloadToken === token);
    const authorized =
      isStudio ||
      (order &&
        order.items.some(
          (item) =>
            (item.type === 'photo' && item.photoId === photo.id) ||
            (item.type === 'album' && item.albumId === photo.albumId)
        ));

    if (!authorized) {
      res.status(403).json({ error: 'Filigransız indirme yetkisi bulunamadı.' });
      return;
    }

    const cleanOrig = photo.originalUrl.replace(/^\//, '');
    const relativePath = photo.originalUrl.startsWith('/uploads/')
      ? path.join(UPLOADS_DIR, photo.originalUrl.replace('/uploads/', ''))
      : fs.existsSync(path.join(__dirname, 'public', cleanOrig))
        ? path.join(__dirname, 'public', cleanOrig)
        : path.join(__dirname, cleanOrig);

    if (!fs.existsSync(relativePath)) {
      res.status(404).json({ error: 'Orijinal dosya diskte bulunamadı.' });
      return;
    }

    res.download(relativePath, photo.filename || `cegaajans-${photo.id}.jpg`);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CegaAjans Foto sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  });
}

startServer();
