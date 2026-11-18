import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Calendar, RefreshCw, Shield, Trophy } from 'lucide-react';
import type { KtffLeagueData, KtffLeagueOption, KtffLivePayload, KtffMatchItem } from '../types';

interface KtffCenterPageProps {
  initialLeagueSlug?: string;
  liveData: KtffLivePayload | null;
  onRefreshLive: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onBackHome: () => void;
}

const DEFAULT_LEAGUES: KtffLeagueOption[] = [
  { slug: 'aksa-super-lig-163', name: 'AKSA Süper Lig', shortName: 'Süper Lig' },
  { slug: 'aksa-1lig-164', name: 'AKSA 1. Lig', shortName: '1. Lig' },
  { slug: 'aksa-a2-super-lig-165', name: 'AKSA A2 Süper Lig', shortName: 'A2 Süper Lig' },
  { slug: 'aksa-a2-1lig-166', name: 'AKSA A2 1. Lig', shortName: 'A2 1. Lig' },
  {
    slug: 'digiturk-kibris-btm-1lig-kirmizi-grup',
    name: 'BTM 1. Lig Kırmızı Grup',
    shortName: 'BTM Kırmızı',
  },
  {
    slug: 'digiturk-kibris-btm-1lig-beyaz-grup',
    name: 'BTM 1. Lig Beyaz Grup',
    shortName: 'BTM Beyaz',
  },
  { slug: 'u17-elit-lig-245', name: 'Digiturk Kıbrıs U17 Elit Lig', shortName: 'U17 Elit' },
];

export const KtffCenterPage: React.FC<KtffCenterPageProps> = ({
  initialLeagueSlug,
  liveData,
  onRefreshLive,
  onSelectMatch,
  onBackHome,
}) => {
  const [leagues, setLeagues] = useState<KtffLeagueOption[]>(DEFAULT_LEAGUES);
  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialLeagueSlug || 'aksa-super-lig-163'
  );
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [leagueData, setLeagueData] = useState<KtffLeagueData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<'standings' | 'fixtures'>('standings');

  useEffect(() => {
    if (initialLeagueSlug) {
      setSelectedSlug(initialLeagueSlug);
      setSelectedWeek(null);
    }
  }, [initialLeagueSlug]);

  useEffect(() => {
    fetch('/api/ktff/leagues')
      .then((res) => (res.ok ? res.json() : DEFAULT_LEAGUES))
      .then((list: KtffLeagueOption[]) => {
        if (Array.isArray(list) && list.length > 0) {
          setLeagues(list);
        }
      })
      .catch(() => {
        // Keep defaults
      });
  }, []);

  const loadLeagueData = async (slug: string, week: number | null) => {
    setLoading(true);
    setError('');
    try {
      const qs = week ? `?hafta=${week}` : '';
      const res = await fetch(`/api/ktff/league/${encodeURIComponent(slug)}${qs}`);
      if (!res.ok) {
        throw new Error('Lig puan durumu ve fikstür verileri şu an alınamadı.');
      }
      const data = (await res.json()) as KtffLeagueData;
      setLeagueData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bağlantı hatası.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeagueData(selectedSlug, selectedWeek);
  }, [selectedSlug, selectedWeek]);

  const fixturesByDay = useMemo(() => {
    const groups: Array<{ dateLabel: string; matches: KtffMatchItem[] }> = [];
    const map = new Map<string, KtffMatchItem[]>();
    for (const match of leagueData?.fixtures || []) {
      const key = match.dateLabel || 'Maç Programı';
      if (!map.has(key)) {
        const arr: KtffMatchItem[] = [];
        map.set(key, arr);
        groups.push({ dateLabel: key, matches: arr });
      }
      map.get(key)!.push(match);
    }
    return groups;
  }, [leagueData]);

  const liveMatches = liveData?.liveMatches || [];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-zinc-800">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-[#F2B705] transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ana Sayfaya Dön</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#F2B705]">
            <Trophy className="w-4 h-4" />
            <span>Futbol Lig Merkezi</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-400">{leagueData?.season || '2026-2027'} Sezonu</span>
          </div>

          <h1 className="mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight text-balance">
            Ligler, Puan Durumu ve Maç Sonuçları
          </h1>
          <p className="mt-2 text-sm text-zinc-400 max-w-2xl">
            Anlık olarak güncellenen canlı maç skorları, güncel puan tabloları ve haftalık fikstür
            sonuçları.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onRefreshLive();
              loadLeagueData(selectedSlug, selectedWeek);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-700 bg-[#121214] text-xs font-semibold text-zinc-200 hover:border-[#F2B705] hover:text-[#F2B705] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Verileri Güncelle</span>
          </button>
        </div>
      </div>

      {/* Live Matches Banner if any live */}
      {liveMatches.length > 0 && (
        <div className="mt-6 rounded-2xl border border-rose-500/35 bg-[#121214] p-5">
          <p className="text-xs font-bold text-rose-400 flex items-center gap-2 mb-3">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span>Şu An Canlı Oynanan Maçlar</span>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m)}
                className="w-full text-left rounded-xl border border-zinc-800 bg-[#0A0A0C] hover:border-[#F2B705]/60 px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <span className="text-xs font-semibold text-white truncate">{m.homeTeam}</span>
                <span className="px-2 py-0.5 rounded bg-rose-500/20 font-mono text-xs font-bold text-rose-400 tabular-nums shrink-0">
                  {m.homeScore} - {m.awayScore} · {m.minute || 'CANLI'}
                </span>
                <span className="text-xs font-semibold text-white truncate text-right">
                  {m.awayTeam}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* League Selector Tabs */}
      <div className="mt-6 overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1.5 p-1.5 rounded-xl border border-zinc-800 bg-[#121214]">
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
                  ? 'bg-[#F2B705] text-[#050505]'
                  : 'text-zinc-400 hover:text-white'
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
              ? 'bg-[#F2B705] text-[#050505] border-[#F2B705]'
              : 'bg-[#121214] text-zinc-300 border-zinc-800'
          }`}
        >
          Puan Durumu
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('fixtures')}
          className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
            mobileTab === 'fixtures'
              ? 'bg-[#F2B705] text-[#050505] border-[#F2B705]'
              : 'bg-[#121214] text-zinc-300 border-zinc-800'
          }`}
        >
          Fikstür &amp; Sonuçlar
        </button>
      </div>

      {error && !leagueData ? (
        <div className="mt-8 rounded-2xl border border-zinc-800 bg-[#121214] p-10 text-center">
          <p className="text-sm font-medium text-white">{error}</p>
          <button
            type="button"
            onClick={() => loadLeagueData(selectedSlug, selectedWeek)}
            className="mt-4 px-5 py-2.5 rounded-xl bg-[#F2B705] text-[#050505] text-xs font-bold cursor-pointer"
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
            <div className="rounded-2xl border border-zinc-800 bg-[#121214] overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-white">
                  {leagueData?.league.name || 'Lig'} Puan Durumu
                </h2>
                <span className="text-xs text-zinc-400">
                  {leagueData?.standings.length || 0} Takım
                </span>
              </div>

              {loading && !leagueData ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="h-9 rounded bg-zinc-900 animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-800 text-[11px] text-zinc-400">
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
                        <th className="py-3 px-3 sm:px-4 font-semibold text-right text-[#F2B705]">
                          P
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70 text-xs sm:text-sm">
                      {(leagueData?.standings || []).map((row) => (
                        <tr key={row.team} className="hover:bg-zinc-900/50 transition-colors">
                          <td className="py-3 px-3 sm:px-4 font-mono font-bold tabular-nums">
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
                                  referrerPolicy="no-referrer"
                                  className="w-5 h-5 rounded-full object-contain bg-white/95 p-0.5 shrink-0"
                                />
                              ) : (
                                <Shield className="w-4 h-4 text-zinc-600 shrink-0" />
                              )}
                              <span className="font-medium text-white truncate max-w-[140px] sm:max-w-none">
                                {row.team}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-300 tabular-nums">
                            {row.played}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-300 tabular-nums">
                            {row.won}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-300 tabular-nums">
                            {row.drawn}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-300 tabular-nums">
                            {row.lost}
                          </td>
                          <td className="hidden sm:table-cell py-3 px-2 text-center font-mono text-zinc-400 tabular-nums">
                            {row.gf}
                          </td>
                          <td className="hidden sm:table-cell py-3 px-2 text-center font-mono text-zinc-400 tabular-nums">
                            {row.ga}
                          </td>
                          <td className="py-3 px-2 text-center font-mono text-zinc-300 tabular-nums">
                            {row.gd}
                          </td>
                          <td className="py-3 px-3 sm:px-4 text-right font-mono font-bold text-[#F2B705] tabular-nums">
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
            <div className="rounded-2xl border border-zinc-800 bg-[#121214] overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#F2B705]" />
                    <span>{leagueData?.currentWeek || 1}. Hafta Maçları</span>
                  </h2>
                  <span className="text-xs text-zinc-400">Fikstür &amp; Sonuçlar</span>
                </div>

                {/* Week Switcher */}
                {leagueData && leagueData.weeks.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {leagueData.weeks.map((wk) => (
                      <button
                        key={wk}
                        type="button"
                        onClick={() => setSelectedWeek(wk)}
                        className={`px-2.5 py-1 rounded-md font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          leagueData.currentWeek === wk
                            ? 'bg-[#F2B705] text-[#050505]'
                            : 'bg-[#0A0A0C] border border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {wk}.H
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loading && !leagueData ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-16 rounded-xl bg-zinc-900 animate-pulse" />
                  ))}
                </div>
              ) : fixturesByDay.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-400">
                  Bu hafta için fikstür bilgisi bulunamadı.
                </div>
              ) : (
                <div className="divide-y divide-zinc-800">
                  {fixturesByDay.map((group) => (
                    <div key={group.dateLabel}>
                      <div className="px-5 py-2.5 bg-[#0A0A0C] text-[11px] font-semibold text-zinc-400">
                        {group.dateLabel}
                      </div>
                      <div className="divide-y divide-zinc-800/70">
                        {group.matches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onSelectMatch(m)}
                            className="w-full text-left px-4 sm:px-5 py-3.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 hover:bg-zinc-900/60 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {m.homeLogo ? (
                                <img
                                  src={m.homeLogo}
                                  alt={m.homeTeam}
                                  referrerPolicy="no-referrer"
                                  className="w-5 h-5 rounded-full object-contain bg-white/95 p-0.5 shrink-0"
                                />
                              ) : (
                                <Shield className="w-4 h-4 text-zinc-600 shrink-0" />
                              )}
                              <span className="text-xs sm:text-sm font-medium text-white truncate">
                                {m.homeTeam}
                              </span>
                            </div>

                            <div className="flex flex-col items-center shrink-0">
                              <span
                                className={`px-2.5 py-0.5 rounded font-mono text-xs font-bold tabular-nums ${
                                  m.isPlayed
                                    ? 'bg-[#F2B705]/15 text-[#F2B705] border border-[#F2B705]/40'
                                    : 'bg-zinc-900 text-zinc-300 border border-zinc-800'
                                }`}
                              >
                                {m.isPlayed ? `${m.homeScore} - ${m.awayScore}` : m.time}
                              </span>
                              <span className="mt-1 text-[10px] text-zinc-500 tabular-nums">
                                {m.isPlayed ? m.time : 'Bekliyor'}
                              </span>
                            </div>

                            <div className="flex items-center justify-end gap-2 min-w-0">
                              <span className="text-xs sm:text-sm font-medium text-white truncate text-right">
                                {m.awayTeam}
                              </span>
                              {m.awayLogo ? (
                                <img
                                  src={m.awayLogo}
                                  alt={m.awayTeam}
                                  referrerPolicy="no-referrer"
                                  className="w-5 h-5 rounded-full object-contain bg-white/95 p-0.5 shrink-0"
                                />
                              ) : (
                                <Shield className="w-4 h-4 text-zinc-600 shrink-0" />
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {leagueData?.byeTeam && (
                <div className="px-5 py-3 border-t border-zinc-800 bg-[#0A0A0C] text-xs text-zinc-400 flex items-center justify-between">
                  <span>Bu haftayı bay geçen takım</span>
                  <span className="font-semibold text-white">{leagueData.byeTeam}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
