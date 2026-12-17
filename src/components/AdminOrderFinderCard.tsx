import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSearch,
  FolderSearch,
  Loader2,
  MessageSquareText,
  Search,
  Trash2,
} from 'lucide-react';
import type { Album, PhotoItem } from '../types';
import {
  formatPhotoCode,
  lookupPhotosByCodesFromSupabase,
  type PhotoCodeLookupQuery,
} from '../data/supabaseCms';

interface AdminOrderFinderCardProps {
  albums: Album[];
  onNotify: (msg: string) => void;
}

interface ParsedCodeRequest {
  albumId: string | null;
  seqNum: number;
  code: string;
}

interface MatchedOrderPhoto {
  key: string;
  album: Album;
  photo: PhotoItem;
  code: string;
  filename: string;
  baseName: string;
}

interface MissingOrderCode {
  key: string;
  code: string;
  albumTitle?: string;
}

function normalizeTrText(raw: string): string {
  return raw
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripExtension(filename: string): string {
  const trimmed = filename.trim();
  const lastDot = trimmed.lastIndexOf('.');
  return lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
}

function matchAlbumInLine(line: string, albums: Album[]): Album | null {
  const normLine = normalizeTrText(line);
  if (!normLine) return null;

  let bestAlbum: Album | null = null;
  let bestScore = 0;

  for (const alb of albums) {
    const normTitle = normalizeTrText(alb.title);
    if (normTitle && normTitle.length >= 4 && normLine.includes(normTitle)) {
      const score = normTitle.length + 100;
      if (score > bestScore) {
        bestScore = score;
        bestAlbum = alb;
      }
      continue;
    }

    const normHome = normalizeTrText(alb.homeTeam || '');
    const normAway = normalizeTrText(alb.awayTeam || '');
    if (
      normHome.length >= 3 &&
      normAway.length >= 3 &&
      normLine.includes(normHome) &&
      normLine.includes(normAway)
    ) {
      const score = normHome.length + normAway.length + 50;
      if (score > bestScore) {
        bestScore = score;
        bestAlbum = alb;
      }
    }
  }

  return bestAlbum;
}

function parseOrderInput(
  rawText: string,
  albums: Album[],
  manualAlbumId: string
): {
  items: ParsedCodeRequest[];
  unresolvedCount: number;
} {
  const trimmed = rawText.trim();
  if (!trimmed) return { items: [], unresolvedCount: 0 };

  const hasHashCodes = /#\s*\d+/.test(trimmed);
  const lines = trimmed.split(/\r?\n/);

  const globalFallbackAlbum =
    manualAlbumId
      ? albums.find((a) => a.id === manualAlbumId) || null
      : matchAlbumInLine(trimmed, albums);

  let stickyAlbum: Album | null = globalFallbackAlbum;
  const parsed: ParsedCodeRequest[] = [];
  const seenKeys = new Set<string>();
  let unresolvedCount = 0;

  for (const line of lines) {
    const cleanLine = line.trim();
    if (!cleanLine) continue;

    const detectedOnLine = manualAlbumId
      ? albums.find((a) => a.id === manualAlbumId) || null
      : matchAlbumInLine(cleanLine, albums);

    if (detectedOnLine) {
      stickyAlbum = detectedOnLine;
    }

    const targetAlbum = manualAlbumId
      ? albums.find((a) => a.id === manualAlbumId) || null
      : detectedOnLine || stickyAlbum || globalFallbackAlbum;

    const lineSeqs: number[] = [];

    if (hasHashCodes) {
      const regex = /#\s*(\d{1,5})\b/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(cleanLine)) !== null) {
        const num = Number.parseInt(match[1], 10);
        if (Number.isFinite(num) && num > 0) lineSeqs.push(num);
      }
    } else {
      // No # prefix: strip leading "1." list numbering & "(14 Aralık 2026)" dates before extracting codes
      const stripped = cleanLine
        .replace(/^\s*\d+\.\s+/, '')
        .replace(/\([^)]*20\d{2}[^)]*\)/g, ' ')
        .replace(/\b20\d{2}\b/g, ' ');
      const regex = /\b(\d{1,5})\b/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(stripped)) !== null) {
        const num = Number.parseInt(match[1], 10);
        if (Number.isFinite(num) && num > 0) lineSeqs.push(num);
      }
    }

    for (const seqNum of lineSeqs) {
      const albumId = targetAlbum ? targetAlbum.id : null;
      if (!albumId) unresolvedCount += 1;
      const dedupeKey = `${albumId || 'none'}:${seqNum}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      parsed.push({
        albumId,
        seqNum,
        code: formatPhotoCode(seqNum),
      });
    }
  }

  return { items: parsed, unresolvedCount };
}

export const AdminOrderFinderCard: React.FC<AdminOrderFinderCardProps> = ({
  albums,
  onNotify,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [rawInput, setRawInput] = useState('');
  const [selectedAlbumId, setSelectedAlbumId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [matchedResults, setMatchedResults] = useState<MatchedOrderPhoto[]>([]);
  const [missingCodes, setMissingCodes] = useState<MissingOrderCode[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const albumMap = useMemo(() => {
    const map = new Map<string, Album>();
    for (const alb of albums) map.set(alb.id, alb);
    return map;
  }, [albums]);

  const parsedPreview = useMemo(
    () => parseOrderInput(rawInput, albums, selectedAlbumId),
    [rawInput, albums, selectedAlbumId]
  );

  const runLookup = async (textOverride?: string, albumOverride?: string) => {
    const text = textOverride !== undefined ? textOverride : rawInput;
    const albumFilter = albumOverride !== undefined ? albumOverride : selectedAlbumId;
    const { items } = parseOrderInput(text, albums, albumFilter);

    setError('');
    setMatchedResults([]);
    setMissingCodes([]);

    if (!text.trim()) {
      setHasSearched(false);
      return;
    }

    if (items.length === 0) {
      setHasSearched(true);
      setError('Metin içinde fotoğraf kodu bulunamadı (örnek: #0042, #0118).');
      return;
    }

    const withAlbum = items.filter((item): item is ParsedCodeRequest & { albumId: string } =>
      Boolean(item.albumId)
    );

    if (withAlbum.length === 0) {
      setHasSearched(true);
      setError(
        'Hangi albüm olduğu mesajdan otomatik algılanamadı. Lütfen yukarıdaki listeden albümü seçin.'
      );
      return;
    }

    const grouped = new Map<string, number[]>();
    for (const item of withAlbum) {
      const list = grouped.get(item.albumId) || [];
      list.push(item.seqNum);
      grouped.set(item.albumId, list);
    }

    const queries: PhotoCodeLookupQuery[] = Array.from(grouped.entries()).map(
      ([albumId, seqNums]) => ({ albumId, seqNums })
    );

    setLoading(true);
    setHasSearched(true);
    try {
      const foundPhotos = await lookupPhotosByCodesFromSupabase(queries);
      const photoByAlbumAndSeq = new Map<string, PhotoItem>();
      const photoByAlbumAndCode = new Map<string, PhotoItem>();

      for (const ph of foundPhotos) {
        if (typeof ph.seqNum === 'number') {
          photoByAlbumAndSeq.set(`${ph.albumId}:${ph.seqNum}`, ph);
        }
        if (ph.code) {
          photoByAlbumAndCode.set(`${ph.albumId}:${ph.code.trim().toUpperCase()}`, ph);
        }
      }

      const nextMatched: MatchedOrderPhoto[] = [];
      const nextMissing: MissingOrderCode[] = [];

      for (const item of withAlbum) {
        const album = albumMap.get(item.albumId);
        if (!album) continue;
        const found =
          photoByAlbumAndSeq.get(`${item.albumId}:${item.seqNum}`) ||
          photoByAlbumAndCode.get(`${item.albumId}:${item.code.toUpperCase()}`);

        if (found) {
          const filename = found.filename || `${item.code.replace('#', '')}.jpg`;
          nextMatched.push({
            key: `${item.albumId}:${item.seqNum}`,
            album,
            photo: found,
            code: found.code || item.code,
            filename,
            baseName: stripExtension(filename),
          });
        } else {
          nextMissing.push({
            key: `${item.albumId}:${item.seqNum}`,
            code: item.code,
            albumTitle: album.title,
          });
        }
      }

      setMatchedResults(nextMatched);
      setMissingCodes(nextMissing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Orijinal dosya adları sorgulanamadı.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyText = async (text: string, id: string, feedbackMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify(feedbackMsg);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      onNotify('Panoya kopyalanamadı — tarayıcı iznini kontrol edin.');
    }
  };

  const lightroomQuery = useMemo(
    () => matchedResults.map((r) => r.baseName).join(', '),
    [matchedResults]
  );

  const explorerOrQuery = useMemo(
    () => matchedResults.map((r) => r.baseName).join(' OR '),
    [matchedResults]
  );

  const fullFilenameList = useMemo(
    () => matchedResults.map((r) => r.filename).join('\n'),
    [matchedResults]
  );

  return (
    <section
      aria-label="WhatsApp Sipariş Kodundan Orijinal Dosya Bulucu"
      className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] overflow-hidden"
    >
      {/* Header Bar */}
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-accent/15 border border-accent/35 flex items-center justify-center shrink-0">
            <FileSearch className="w-4 h-4 text-accent" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white">
                WhatsApp Sipariş Kodundan Orijinal Dosya Bulucu
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[10px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Sadece Admin
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Müşterinin WhatsApp mesajını veya <span className="font-mono">#0042, #0118</span> kodlarını yapıştırın; kamera dosya adını (<span className="font-mono">DSC_4821.JPG</span>) anında çıkarın.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer shrink-0"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Daralt</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Aç</span>
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Input Controls */}
            <div className="lg:col-span-5 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 mb-1">
                  Albüm Seçimi
                </label>
                <select
                  value={selectedAlbumId}
                  onChange={(e) => {
                    const nextAlbum = e.target.value;
                    setSelectedAlbumId(nextAlbum);
                    if (rawInput.trim()) {
                      void runLookup(rawInput, nextAlbum);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs font-medium text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                >
                  <option value="">Otomatik Algıla (WhatsApp Mesajından)</option>
                  {albums.map((alb) => (
                    <option key={alb.id} value={alb.id}>
                      {alb.title} ({alb.photoCount ?? 0} kare)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                    <MessageSquareText className="w-3.5 h-3.5 text-accent" />
                    <span>Sipariş Mesajı veya Kodlar</span>
                  </label>
                  {parsedPreview.items.length > 0 && (
                    <span className="text-[11px] font-mono font-semibold text-accent tabular-nums">
                      {parsedPreview.items.length} kod algılandı
                    </span>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text');
                    if (pasted) {
                      setTimeout(() => {
                        void runLookup(pasted, selectedAlbumId);
                      }, 20);
                    }
                  }}
                  placeholder={
                    '1. #0042 · [AKSA Süper Lig] Gönyeli - Esentepe (14 Aralık 2026)\n2. #0118 · [AKSA Süper Lig] Gönyeli - Esentepe\n\nveya sadece: #0042, #0118, #0205'
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-accent font-mono leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loading || !rawInput.trim()}
                  onClick={() => void runLookup()}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-zinc-950 text-xs font-extrabold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>Orijinal Dosyaları Bul</span>
                </button>

                {rawInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawInput('');
                      setError('');
                      setMatchedResults([]);
                      setMissingCodes([]);
                      setHasSearched(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-rose-500 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Temizle</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right: Matched Results & Bulk Copy */}
            <div className="lg:col-span-7 space-y-3">
              {error && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!hasSearched && !error && (
                <div className="h-full min-h-[172px] rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#09090C] p-6 flex flex-col items-center justify-center text-center">
                  <FolderSearch className="w-7 h-7 text-zinc-400 dark:text-zinc-600 mb-2" />
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Teslimat için kamera dosya adları burada listelenir
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-500 max-w-md">
                    Müşteriden gelen WhatsApp listesini yapıştırdığınız anda albüm ve kodlar eşleştirilir; Lightroom ve Windows/Mac aramasına uygun hazır kopya oluşur.
                  </p>
                </div>
              )}

              {hasSearched && !loading && matchedResults.length > 0 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090C] overflow-hidden">
                  {/* Bulk Copy Toolbar */}
                  <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#141418]">
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {matchedResults.length} dosya eşleşti
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            lightroomQuery,
                            'lightroom',
                            `${matchedResults.length} dosya Lightroom araması için kopyalandı!`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        {copiedId === 'lightroom' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Lightroom İçin Kopyala</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            explorerOrQuery,
                            'explorer',
                            `${matchedResults.length} dosya Windows/Mac (OR) araması için kopyalandı!`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 hover:border-accent hover:text-accent text-zinc-800 dark:text-zinc-200 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        {copiedId === 'explorer' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <FolderSearch className="w-3.5 h-3.5" />
                        )}
                        <span>Windows / Mac Arama</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            fullFilenameList,
                            'full',
                            'Tüm dosya adları satır satır kopyalandı!'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        {copiedId === 'full' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Tam Liste</span>
                      </button>
                    </div>
                  </div>

                  {/* Matched Rows */}
                  <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                    {matchedResults.map((item) => (
                      <div
                        key={item.key}
                        className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={item.photo.previewUrl}
                            alt={item.code}
                            loading="lazy"
                            className="w-12 h-9 rounded-lg object-cover bg-zinc-200 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-1.5 py-0.5 rounded bg-accent/15 border border-accent/35 font-mono text-[11px] font-bold text-accent tabular-nums">
                                {item.code}
                              </span>
                              <span className="font-mono text-xs sm:text-sm font-extrabold text-zinc-950 dark:text-white truncate">
                                {item.filename}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {item.album.title}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              item.baseName,
                              item.key,
                              `${item.filename} panoya kopyalandı`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent shrink-0 cursor-pointer"
                        >
                          {copiedId === item.key ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" />
                              <span>Kopyalandı</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Kopyala</span>
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasSearched && !loading && missingCodes.length > 0 && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Seçili albümde bulunamayan kodlar:</p>
                    <p className="mt-0.5 font-mono">
                      {missingCodes.map((m) => m.code).join(', ')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
