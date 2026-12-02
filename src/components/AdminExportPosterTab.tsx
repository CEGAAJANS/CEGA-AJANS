import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Download, ImageDown, Layers, Loader2, Sparkles, Trophy } from 'lucide-react';
import { KTFF_LEAGUES } from '../data/ktffStaticData';
import { computeStandingsFromMatches, getCyprusDateKey } from '../data/supabaseMatches';
import type { KtffLeagueOption, KtffMatchItem, KtffStandingRow } from '../types';
import {
  getPosterCanvasSpec,
  POSTER_TEMPLATES,
  renderPosterToCanvas,
  type PosterContentMode,
  type PosterTemplateId,
} from '../utils/posterJpgRenderer';

interface AdminExportPosterTabProps {
  supabaseMatches: KtffMatchItem[];
  supabaseLeagues?: KtffLeagueOption[];
  supabaseStandings?: Record<string, KtffStandingRow[]>;
  onNotify: (msg: string) => void;
}

const MODE_OPTIONS: Array<{ id: PosterContentMode; label: string }> = [
  { id: 'both_week', label: 'Haftalık Sonuçlar + Puan' },
  { id: 'both_day', label: 'Günlük Sonuçlar + Puan' },
  { id: 'standings', label: 'Sadece Puan Durumu' },
  { id: 'weekly', label: 'Sadece Haftanın Sonuçları' },
  { id: 'daily', label: 'Sadece Günün Sonuçları' },
  { id: 'upcoming_week', label: 'Oynanacak Haftanın Maçları' },
];

function extractMatchDateIso(match: KtffMatchItem): string {
  if (match.kickoffIso) {
    const dt = new Date(match.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      return getCyprusDateKey(dt);
    }
  }
  const label = (match.dateLabel || '').trim();
  const trMonths: Record<string, string> = {
    ocak: '01',
    subat: '02',
    şubat: '02',
    mart: '03',
    nisan: '04',
    mayis: '05',
    mayıs: '05',
    haziran: '06',
    temmuz: '07',
    agustos: '08',
    ağustos: '08',
    eylul: '09',
    eylül: '09',
    ekim: '10',
    kasim: '11',
    kasım: '11',
    aralik: '12',
    aralık: '12',
  };
  const trMatch = label.toLocaleLowerCase('tr-TR').match(/(\d{1,2})\s+([a-zçğıöşü]+)\s+(\d{4})/);
  if (trMatch && trMonths[trMatch[2]]) {
    return `${trMatch[3]}-${trMonths[trMatch[2]]}-${trMatch[1].padStart(2, '0')}`;
  }
  return '';
}

function formatTurkishDateLabel(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const AdminExportPosterTab: React.FC<AdminExportPosterTabProps> = ({
  supabaseMatches,
  supabaseLeagues = [],
  supabaseStandings = {},
  onNotify,
}) => {
  const leagues = useMemo<KtffLeagueOption[]>(() => {
    const base = supabaseLeagues.length > 0 ? supabaseLeagues : KTFF_LEAGUES;
    const seen = new Set<string>();
    const out: KtffLeagueOption[] = [];
    for (const lg of base) {
      if (!lg.slug || seen.has(lg.slug)) continue;
      seen.add(lg.slug);
      out.push(lg);
    }
    return out;
  }, [supabaseLeagues]);

  const [selectedLeagueSlug, setSelectedLeagueSlug] = useState<string>(() => {
    const aksa = leagues.find((l) => l.slug === 'aksa-super-lig-163');
    return aksa?.slug || leagues[0]?.slug || 'aksa-super-lig-163';
  });
  const [template, setTemplate] = useState<PosterTemplateId>('D1_DARK');
  const [mode, setMode] = useState<PosterContentMode>('both_week');
  const [selectedWeek, setSelectedWeek] = useState<number | 'auto'>('auto');
  const [selectedDateIso, setSelectedDateIso] = useState<string>(() => getCyprusDateKey(new Date()));
  const [customSubtitle, setCustomSubtitle] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedLeague = useMemo(
    () => leagues.find((l) => l.slug === selectedLeagueSlug) || leagues[0],
    [leagues, selectedLeagueSlug]
  );

  const leagueMatches = useMemo(
    () => supabaseMatches.filter((m) => m.leagueSlug === selectedLeagueSlug),
    [supabaseMatches, selectedLeagueSlug]
  );

  const availableWeeks = useMemo(() => {
    return Array.from(
      new Set(
        leagueMatches
          .map((m) => m.week)
          .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
      )
    ).sort((a, b) => a - b);
  }, [leagueMatches]);

  const defaultWeek = useMemo<number | null>(() => {
    if (availableWeeks.length === 0) return null;
    const activeWeeks = availableWeeks.filter((wk) =>
      leagueMatches.some((m) => m.week === wk && (m.isPlayed || m.isLive || m.isHalfTime))
    );
    return activeWeeks.length > 0
      ? activeWeeks[activeWeeks.length - 1]
      : availableWeeks[0];
  }, [availableWeeks, leagueMatches]);

  const defaultUpcomingWeek = useMemo<number | null>(() => {
    if (availableWeeks.length === 0) return null;
    const upcomingWeeks = availableWeeks.filter((wk) =>
      leagueMatches.some((m) => m.week === wk && !m.isPlayed && !m.isLive && !m.isHalfTime)
    );
    if (upcomingWeeks.length > 0) {
      const nextOrCurrent = upcomingWeeks.find(
        (wk) => defaultWeek === null || wk >= defaultWeek
      );
      return nextOrCurrent ?? upcomingWeeks[upcomingWeeks.length - 1];
    }
    return availableWeeks[availableWeeks.length - 1];
  }, [availableWeeks, leagueMatches, defaultWeek]);

  const modeDefaultWeek = mode === 'upcoming_week' ? defaultUpcomingWeek : defaultWeek;

  const effectiveWeek =
    selectedWeek !== 'auto' && availableWeeks.includes(selectedWeek)
      ? selectedWeek
      : modeDefaultWeek;

  const availableDates = useMemo(() => {
    const dateSet = new Set<string>();
    for (const m of leagueMatches) {
      const iso = extractMatchDateIso(m);
      if (iso) dateSet.add(iso);
    }
    return Array.from(dateSet).sort((a, b) => b.localeCompare(a));
  }, [leagueMatches]);

  // Auto-snap daily date picker to today if matches exist today, else latest played match day in league
  useEffect(() => {
    const today = getCyprusDateKey(new Date());
    if (availableDates.includes(today)) {
      setSelectedDateIso(today);
      return;
    }
    const playedDate = availableDates.find((d) =>
      leagueMatches.some(
        (m) => extractMatchDateIso(m) === d && (m.isPlayed || m.isLive || m.isHalfTime)
      )
    );
    setSelectedDateIso(playedDate || availableDates[0] || today);
  }, [selectedLeagueSlug, availableDates, leagueMatches]);

  // Reset manual week override when league changes
  useEffect(() => {
    setSelectedWeek('auto');
  }, [selectedLeagueSlug]);

  const filteredMatches = useMemo(() => {
    if (mode === 'standings') return [];
    if (mode === 'daily' || mode === 'both_day') {
      return leagueMatches.filter((m) => extractMatchDateIso(m) === selectedDateIso);
    }
    if (mode === 'upcoming_week') {
      const weekPool =
        effectiveWeek !== null
          ? leagueMatches.filter((m) => m.week === effectiveWeek)
          : leagueMatches;
      const upcoming = weekPool.filter((m) => !m.isPlayed && !m.isLive && !m.isHalfTime);
      return [...upcoming].sort((a, b) => {
        const ta = a.kickoffIso ? Date.parse(a.kickoffIso) : Number.MAX_SAFE_INTEGER;
        const tb = b.kickoffIso ? Date.parse(b.kickoffIso) : Number.MAX_SAFE_INTEGER;
        if (ta !== tb) return ta - tb;
        return (a.time || '').localeCompare(b.time || '');
      });
    }
    if (effectiveWeek !== null) {
      return leagueMatches.filter((m) => m.week === effectiveWeek);
    }
    return leagueMatches.slice(0, 8);
  }, [leagueMatches, mode, selectedDateIso, effectiveWeek]);

  const leagueStandings = useMemo<KtffStandingRow[]>(() => {
    const official = supabaseStandings[selectedLeagueSlug];
    if (official && official.length > 0) return official;
    return computeStandingsFromMatches(leagueMatches);
  }, [supabaseStandings, selectedLeagueSlug, leagueMatches]);

  const autoSubtitle = useMemo(() => {
    if (mode === 'standings') {
      return `Puan Durumu · ${formatTurkishDateLabel(getCyprusDateKey(new Date()))}`;
    }
    if (mode === 'daily' || mode === 'both_day') {
      return `Günün Sonuçları · ${formatTurkishDateLabel(selectedDateIso)}`;
    }
    if (mode === 'upcoming_week') {
      return effectiveWeek !== null
        ? `${effectiveWeek}. Hafta Maç Programı`
        : `Haftanın Maç Programı · ${formatTurkishDateLabel(getCyprusDateKey(new Date()))}`;
    }
    if (effectiveWeek !== null) {
      return `${effectiveWeek}. Hafta Raporu`;
    }
    return formatTurkishDateLabel(getCyprusDateKey(new Date()));
  }, [mode, selectedDateIso, effectiveWeek]);

  const resolvedSubtitle = customSubtitle.trim() || autoSubtitle;
  const currentTemplateMeta =
    POSTER_TEMPLATES.find((t) => t.id === template) || POSTER_TEMPLATES[0];
  const activeCanvasSpec = useMemo(
    () => getPosterCanvasSpec(mode, filteredMatches.length, leagueStandings.length),
    [mode, filteredMatches.length, leagueStandings.length]
  );

  // Live Canvas preview render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRendering(true);

    void renderPosterToCanvas(canvas, {
      template,
      mode,
      leagueName: selectedLeague?.name || 'AKSA Süper Lig',
      subtitleText: resolvedSubtitle,
      matches: filteredMatches,
      standings: leagueStandings,
    }).finally(() => {
      if (!cancelled) {
        setRendering(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [template, mode, selectedLeague?.name, resolvedSubtitle, filteredMatches, leagueStandings]);

  const handleDownloadJpg = async () => {
    const canvas = canvasRef.current;
    if (!canvas || downloading) return;
    setDownloading(true);
    try {
      // Ensure latest state is freshly rendered before export
      await renderPosterToCanvas(canvas, {
        template,
        mode,
        leagueName: selectedLeague?.name || 'AKSA Süper Lig',
        subtitleText: resolvedSubtitle,
        matches: filteredMatches,
        standings: leagueStandings,
      });

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.95);
      });

      if (!blob) {
        onNotify('JPG dosyası oluşturulamadı.');
        return;
      }

      const fileSlug = `${selectedLeagueSlug}-${mode}-${template.toLowerCase()}.jpg`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileSlug;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify(`JPG görseli indirildi: ${fileSlug}`);
    } catch {
      onNotify('Görsel dışa aktarılırken beklenmeyen bir hata oluştu.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-8 grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-6 items-start">
      {/* Left: Controls Panel */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 sm:p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2 text-accent text-xs font-bold">
            <Sparkles className="w-4 h-4" />
            <span>Yönetici Özel JPG Stüdyosu</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-extrabold text-zinc-950 dark:text-white">
            Puan Durumu &amp; Sonuçlar JPG Oluşturucu
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Canlı lig ve maç verileriyle anında yüksek çözünürlüklü paylaşım görseli oluşturup JPG olarak indirin.
          </p>
        </div>

        {/* 1. Theme Selection (D1 Dark / Light) */}
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
            <Layers className="w-3.5 h-3.5 text-accent" />
            <span>Tema Seçimi (Koyu / Aydınlık)</span>
          </label>
          <div className="grid grid-cols-1 gap-1.5">
            {POSTER_TEMPLATES.map((item) => {
              const active = template === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTemplate(item.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'border-accent bg-accent/10 dark:bg-accent/15'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#17181E] hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-950 dark:text-white">
                      {item.name}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 shrink-0">
                      {item.aspectLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                    {item.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Content Mode */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
            Görsel İçeriği
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  if ((opt.id === 'upcoming_week') !== (mode === 'upcoming_week')) {
                    setSelectedWeek('auto');
                  }
                  setMode(opt.id);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-bold text-left transition-colors cursor-pointer ${
                  mode === opt.id
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#17181E] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. League Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="admin-export-league"
            className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200"
          >
            <Trophy className="w-3.5 h-3.5 text-accent" />
            <span>Lig Seçimi</span>
          </label>
          <select
            id="admin-export-league"
            value={selectedLeagueSlug}
            onChange={(e) => setSelectedLeagueSlug(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#17181E] text-xs sm:text-sm font-semibold text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
          >
            {leagues.map((lg) => (
              <option key={lg.slug} value={lg.slug}>
                {lg.name}
              </option>
            ))}
          </select>
        </div>

        {/* 4. Week or Day Filter */}
        {(mode === 'both_week' || mode === 'weekly' || mode === 'upcoming_week') &&
          availableWeeks.length > 0 && (
          <div className="space-y-1.5">
            <label
              htmlFor="admin-export-week"
              className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200"
            >
              <Calendar className="w-3.5 h-3.5 text-accent" />
              <span>Hafta Seçimi</span>
            </label>
            <select
              id="admin-export-week"
              value={effectiveWeek ?? ''}
              onChange={(e) => setSelectedWeek(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#17181E] text-xs sm:text-sm font-semibold text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
            >
              {availableWeeks.map((wk) => (
                <option key={wk} value={wk}>
                  {wk}. Hafta
                </option>
              ))}
            </select>
          </div>
        )}

        {(mode === 'both_day' || mode === 'daily') && (
          <div className="space-y-1.5">
            <label
              htmlFor="admin-export-date"
              className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200"
            >
              <Calendar className="w-3.5 h-3.5 text-accent" />
              <span>Gün / Tarih Seçimi</span>
            </label>
            <select
              id="admin-export-date"
              value={selectedDateIso}
              onChange={(e) => setSelectedDateIso(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#17181E] text-xs sm:text-sm font-semibold text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
            >
              {!availableDates.includes(selectedDateIso) && (
                <option value={selectedDateIso}>{formatTurkishDateLabel(selectedDateIso)}</option>
              )}
              {availableDates.map((iso) => (
                <option key={iso} value={iso}>
                  {formatTurkishDateLabel(iso)}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 5. Optional Custom Subtitle */}
        <div className="space-y-1.5">
          <label
            htmlFor="admin-export-subtitle"
            className="block text-xs font-bold text-zinc-800 dark:text-zinc-200"
          >
            Alt Başlık (Opsiyonel)
          </label>
          <input
            id="admin-export-subtitle"
            type="text"
            value={customSubtitle}
            onChange={(e) => setCustomSubtitle(e.target.value)}
            placeholder={autoSubtitle}
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#17181E] text-xs sm:text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-accent"
          />
        </div>

        {/* Download CTA */}
        <button
          type="button"
          onClick={handleDownloadJpg}
          disabled={downloading || rendering}
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-extrabold shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
        >
          {downloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{downloading ? 'JPG Hazırlanıyor...' : 'JPG Olarak İndir'}</span>
        </button>
      </div>

      {/* Right: Live Preview Canvas */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ImageDown className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
              Canlı Önizleme · {currentTemplateMeta.name}
            </h3>
          </div>
          <span className="font-mono text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
            {activeCanvasSpec.aspectLabel} ·{' '}
            {mode !== 'standings' ? `${filteredMatches.length} maç` : ''}
            {mode === 'both_week' || mode === 'both_day' ? ' · ' : ''}
            {mode !== 'weekly' && mode !== 'daily' && mode !== 'upcoming_week'
              ? `${leagueStandings.length} takım`
              : ''}
          </span>
        </div>

        <div className="relative rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950/90 p-3 sm:p-4 flex items-center justify-center overflow-hidden">
          {rendering && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 backdrop-blur-[1px]">
              <Loader2 className="w-7 h-7 text-accent animate-spin" />
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-[76vh] w-auto h-auto rounded-lg shadow-2xl"
          />
        </div>
      </div>
    </div>
  );
};
