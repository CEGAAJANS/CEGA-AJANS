import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Calendar, RefreshCw, Shield, Trophy } from 'lucide-react';
import type { KtffLeagueOption, KtffLivePayload, KtffMatchItem } from '../types';
import { KTFF_LEAGUES } from '../data/ktffStaticData';
import { computeStandingsFromMatches } from '../data/supabaseMatches';

interface KtffCenterPageProps {
  initialLeagueSlug?: string;
  liveData: KtffLivePayload | null;
  supabaseMatches?: KtffMatchItem[];
  loading?: boolean;
  error?: string;
  onRefreshLive: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onBackHome: () => void;
}

export const KtffCenterPage: React.FC<KtffCenterPageProps> = ({
  initialLeagueSlug,
  liveData,
  supabaseMatches = [],
  loading = false,
  error = '',
  onRefreshLive,
  onSelectMatch,
  onBackHome,
}) => {
  const leagues = useMemo<KtffLeagueOption[]>(() => {
    const map = new Map<string, KtffLeagueOption>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg);
    }
    for (const m of supabaseMatches) {
      if (m.leagueSlug && !map.has(m.leagueSlug)) {
        const name = m.leagueName || m.leagueSlug;
        map.set(m.leagueSlug, { slug: m.leagueSlug, name, shortName: name });
      }
    }
    return Array.from(map.values());
  }, [supabaseMatches]);
  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialLeagueSlug || 'aksa-super-lig-163'
  );
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [mobileTab, setMobileTab] = useState<'standings' | 'fixtures'>('standings');

  useEffect(() => {
    if (initialLeagueSlug) {
      setSelectedSlug(initialLeagueSlug);
      setSelectedWeek(null);
    }
  }, [initialLeagueSlug]);

  const selectedLeague = useMemo(
    () => leagues.find((lg) => lg.slug === selectedSlug) || leagues[0],
    [leagues, selectedSlug]
  );

  const leagueSupabaseMatches = useMemo(() => {
    return supabaseMatches.filter((m) => m.leagueSlug === selectedSlug);
  }, [supabaseMatches, selectedSlug]);

  const standings = useMemo(
    () => computeStandingsFromMatches(leagueSupabaseMatches),
    [leagueSupabaseMatches]
  );

  const availableWeeks = useMemo(() => {
    const supabaseWeeks = Array.from(
      new Set(
        leagueSupabaseMatches
          .map((m) => m.week)
          .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
      )
    ).sort((a, b) => a - b);

    if (supabaseWeeks.length > 0) return supabaseWeeks;
    return [];
  }, [leagueSupabaseMatches]);

  const activeWeek = useMemo(() => {
    if (availableWeeks.length === 0) return null;
    if (selectedWeek !== null && availableWeeks.includes(selectedWeek)) {
      return selectedWeek;
    }
    return availableWeeks[availableWeeks.length - 1];
  }, [availableWeeks, selectedWeek]);

  const activeFixtures = useMemo(() => {
    if (activeWeek !== null) {
      return leagueSupabaseMatches.filter((m) => m.week === activeWeek);
    }
    return leagueSupabaseMatches;
  }, [leagueSupabaseMatches, activeWeek]);

  const fixturesByDay = useMemo(() => {
    const groups: Array<{ dateLabel: string; matches: KtffMatchItem[] }> = [];
    const map = new Map<string, KtffMatchItem[]>();
    for (const match of activeFixtures) {
      const key = match.dateLabel || 'Maç Programı';
      if (!map.has(key)) {
        const arr: KtffMatchItem[] = [];
        map.set(key, arr);
        groups.push({ dateLabel: key, matches: arr });
      }
      map.get(key)!.push(match);
    }
    return groups;
  }, [activeFixtures]);

  const liveMatches = liveData?.liveMatches || [];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-accent transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ana Sayfaya Dön</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-accent">
            <Trophy className="w-4 h-4" />
            <span>Futbol Lig Merkezi</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-600 dark:text-zinc-400 font-medium">
              2026-2027 Sezonu
            </span>
          </div>

          <h1 className="mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
            Ligler, Puan Durumu ve Maç Sonuçları
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Anlık olarak güncellenen canlı maç skorları, güncel puan tabloları ve haftalık fikstür
            sonuçları.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onRefreshLive();
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#121214] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors cursor-pointer shadow-xs dark:shadow-none"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Verileri Güncelle</span>
          </button>
        </div>
      </div>

      {/* Live Matches Banner if any live */}
      {liveMatches.length > 0 && (
        <div className="mt-6 rounded-2xl border border-rose-500/35 bg-white dark:bg-[#121214] p-5 shadow-xs dark:shadow-none">
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2 mb-3">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span>Şu An Canlı Oynanan Maçlar</span>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m)}
                className="w-full text-left rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0A0A0C] hover:border-accent/60 px-4 py-3 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                  {m.homeLogo && (
                    <img
                      src={m.homeLogo}
                      alt={m.homeTeam}
                      loading="lazy"
                      decoding="async"
                      className="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    />
                  )}
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                    {m.homeTeam}
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-mono text-xs font-bold tabular-nums shrink-0 ${
                    m.isHalfTime
                      ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {m.homeScore} - {m.awayScore} ·{' '}
                  {m.isHalfTime ? 'DEVRE ARASI' : m.minute || 'CANLI'}
                </span>
                <span className="inline-flex items-center justify-end gap-2 min-w-0 flex-1">
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate text-right">
                    {m.awayTeam}
                  </span>
                  {m.awayLogo && (
                    <img
                      src={m.awayLogo}
                      alt={m.awayTeam}
                      loading="lazy"
                      decoding="async"
                      className="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    />
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* League Selector Tabs */}
      <div className="mt-6 overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1.5 p-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] shadow-xs dark:shadow-none">
          {leagues.map((lg) => (
            <button
              key={lg.slug}
              type="button"
              onClick={() => {
                setSelectedSlug(lg.slug);
                setSelectedWeek(null);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedSlug === lg.slug
                  ? 'bg-accent text-accent-fg'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {lg.name}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile View Switcher */}
      <div className="mt-5 grid grid-cols-2 gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('standings')}
          className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
            mobileTab === 'standings'
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-white dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          Puan Durumu
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('fixtures')}
          className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
            mobileTab === 'fixtures'
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-white dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          Fikstür &amp; Sonuçlar
        </button>
      </div>

      {error && supabaseMatches.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-10 text-center shadow-xs dark:shadow-none">
          <p className="text-sm font-medium text-zinc-950 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={onRefreshLive}
            className="mt-4 px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-xs font-bold cursor-pointer"
          >
            Tekrar Dene
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Standings Table */}
          <div
            className={`lg:col-span-7 ${
              mobileTab === 'standings' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  {selectedLeague?.name || 'Lig'} Puan Durumu
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {standings.length} Takım
                </span>
              </div>

              {loading && standings.length === 0 ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="h-9 rounded bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
                  ))}
                </div>
              ) : standings.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Bu lig için henüz puan tablosu verisi bulunmuyor.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <th className="py-3 px-3 sm:px-4 font-semibold w-10">#</th>
                        <th className="py-3 px-2 sm:px-3 font-semibold">Takım</th>
                        <th className="py-3 px-2 font-semibold text-center" title="Oynanan">
                          O
                        </th>
                        <th className="py-3 px-2 font-semibold text-center" title="Galibiyet">
                          G
                        </th>
                        <th className="py-3 px-2 font-semibold text-center" title="Beraberlik">
                          B
                        </th>
                        <th className="py-3 px-2 font-semibold text-center" title="Mağlubiyet">
                          M
                        </th>
                        <th
                          className="hidden sm:table-cell py-3 px-2 font-semibold text-center"
                          title="Atılan Gol"
                        >
                          A
                        </th>
                        <th
                          className="hidden sm:table-cell py-3 px-2 font-semibold text-center"
                          title="Yenilen Gol"
                        >
                          Y
                        </th>
                        <th className="py-3 px-2 font-semibold text-center" title="Averaj">
                          AV
                        </th>
                        <th className="py-3 px-3 sm:px-4 font-semibold text-right text-zinc-900 dark:text-accent">
                          P
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70 text-xs sm:text-sm">
                      {standings.map((row) => (
                        <tr key={row.team} className="hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50 transition-colors">
                          <td className="py-3 px-3 sm:px-4 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                            <span
                              className="inline-flex items-center justify-center w-6 h-6 rounded text-xs"
                              style={
                                row.zoneColor
                                  ? {
                                      backgroundColor: `${row.zoneColor}26`,
                                      color: row.zoneColor,
                                      border: `1px solid ${row.zoneColor}55`,
                                    }
                                  : undefined
                              }
                            >
                              {row.rank}
                            </span>
                          </td>
                          <td className="py-3 px-2 sm:px-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {row.logoUrl ? (
                                <img
                                  src={row.logoUrl}
                                  alt={row.team}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                />
                              ) : (
                                <Shield className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0" />
                              )}
                              <span className="font-medium text-zinc-950 dark:text-white truncate max-w-[140px] sm:max-w-none">
                                {row.team}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                            {row.played}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                            {row.won}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                            {row.drawn}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                            {row.lost}
                          </td>
                          <td className="hidden sm:table-cell py-3 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {row.gf}
                          </td>
                          <td className="hidden sm:table-cell py-3 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {row.ga}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                            {row.gd}
                          </td>
                          <td className="py-3 px-3 sm:px-4 text-right font-mono font-bold text-zinc-950 dark:text-accent tabular-nums">
                            {row.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right: Weekly Results & Fixtures */}
          <div
            className={`lg:col-span-5 ${
              mobileTab === 'fixtures' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-accent" />
                    <span>
                      {activeWeek ? `${activeWeek}. Hafta Maçları` : 'Maç Programı & Sonuçlar'}
                    </span>
                  </h2>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">Canlı Fikstür</span>
                </div>

                {/* Week Switcher */}
                {availableWeeks.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {availableWeeks.map((wk) => (
                      <button
                        key={wk}
                        type="button"
                        onClick={() => setSelectedWeek(wk)}
                        className={`px-2.5 py-1 rounded-md font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activeWeek === wk
                            ? 'bg-accent text-accent-fg'
                            : 'bg-zinc-100 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        {wk}.H
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loading && activeFixtures.length === 0 ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
                  ))}
                </div>
              ) : fixturesByDay.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Bu hafta için fikstür bilgisi bulunamadı.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {fixturesByDay.map((group) => (
                    <div key={group.dateLabel}>
                      <div className="px-5 py-2.5 bg-zinc-100 dark:bg-[#0A0A0C] text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        {group.dateLabel}
                      </div>
                      <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70">
                        {group.matches.map((m) => {
                          const evList = (m.events || []).filter((e) => e.type !== 'status');
                          const goalsCount = evList.filter((e) => e.type === 'goal').length;
                          const yellowsCount = evList.filter((e) => e.type === 'yellow-card').length;
                          const redsCount = evList.filter(
                            (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
                          ).length;
                          const subsCount = evList.filter((e) => e.type === 'substitution').length;

                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => onSelectMatch(m)}
                              className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer space-y-2"
                            >
                              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  {m.homeLogo ? (
                                    <img
                                      src={m.homeLogo}
                                      alt={m.homeTeam}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      className="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                    />
                                  ) : (
                                    <Shield className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0" />
                                  )}
                                  <span className="text-xs sm:text-sm font-medium text-zinc-950 dark:text-white truncate">
                                    {m.homeTeam}
                                  </span>
                                </div>

                                <div className="flex flex-col items-center shrink-0">
                                  <span
                                    className={`px-2.5 py-0.5 rounded font-mono text-xs font-bold tabular-nums ${
                                      m.isHalfTime
                                        ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/45'
                                        : m.isLive
                                          ? 'bg-red-600 text-white border border-red-400'
                                          : m.isPlayed
                                            ? 'bg-accent/15 text-zinc-900 dark:text-accent border border-accent/40'
                                            : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800'
                                    }`}
                                  >
                                    {m.isPlayed || m.isLive
                                      ? `${m.homeScore} - ${m.awayScore}`
                                      : m.time}
                                  </span>
                                  <span
                                    className={`mt-1 text-[10px] tabular-nums ${
                                      m.isHalfTime
                                        ? 'text-amber-600 dark:text-amber-400 font-bold'
                                        : m.isLive
                                          ? 'text-red-600 dark:text-red-400 font-bold'
                                          : 'text-zinc-500'
                                    }`}
                                  >
                                    {m.isHalfTime
                                      ? 'DEVRE ARASI'
                                      : m.isLive
                                        ? m.minute || 'CANLI'
                                        : m.isPlayed
                                          ? 'MS'
                                          : 'Bekliyor'}
                                  </span>
                                </div>

                                <div className="flex items-center justify-end gap-2 min-w-0">
                                  <span className="text-xs sm:text-sm font-medium text-zinc-950 dark:text-white truncate text-right">
                                    {m.awayTeam}
                                  </span>
                                  {m.awayLogo ? (
                                    <img
                                      src={m.awayLogo}
                                      alt={m.awayTeam}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      className="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                    />
                                  ) : (
                                    <Shield className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0" />
                                  )}
                                </div>
                              </div>

                              {evList.length > 0 && (
                                <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono font-bold pt-0.5">
                                  {goalsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                                      <span>⚽</span>
                                      <span>{goalsCount}</span>
                                    </span>
                                  )}
                                  {yellowsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300">
                                      <span className="w-2 h-2.5 rounded-[1px] bg-amber-400 inline-block" />
                                      <span>{yellowsCount}</span>
                                    </span>
                                  )}
                                  {redsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-300">
                                      <span className="w-2 h-2.5 rounded-[1px] bg-rose-500 inline-block" />
                                      <span>{redsCount}</span>
                                    </span>
                                  )}
                                  {subsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300">
                                      <ArrowLeftRight className="w-2.5 h-2.5" />
                                      <span>{subsCount}</span>
                                    </span>
                                  )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>
          </div>
        </div>
      )}
    </section>
  );
};
