import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, BellRing, ChevronDown, ChevronUp, RefreshCw, Shield, Trophy } from 'lucide-react';
import type { KtffLivePayload, KtffMatchItem } from '../types';
import { isMatchWithinMinutesOfStarting } from '../utils/matchReminders';

interface HomeLiveScoresSectionProps {
  liveData: KtffLivePayload | null;
  loading: boolean;
  error?: string;
  reminderIds: Set<string>;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onRefresh: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenKtffPage: (leagueSlug?: string) => void;
}

export const HomeLiveScoresSection: React.FC<HomeLiveScoresSectionProps> = ({
  liveData,
  loading,
  error,
  reminderIds,
  onToggleReminder,
  onRefresh,
  onSelectMatch,
  onOpenKtffPage,
}) => {
  const [leagueFilter, setLeagueFilter] = useState<'all' | 'aksa-super-lig-163' | 'aksa-1lig-164'>(
    'all'
  );
  const [onlyReminders, setOnlyReminders] = useState(false);
  const [showAllMatches, setShowAllMatches] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const liveMatches = liveData?.liveMatches || [];
  const todayMatches = liveData?.todayMatches || [];
  const recentResults = liveData?.recentResults || [];

  const filterMatches = (items: KtffMatchItem[]) =>
    items.filter((m) => {
      const matchesLeague =
        leagueFilter === 'all' || !m.leagueSlug || m.leagueSlug === leagueFilter;
      const matchesReminder = !onlyReminders || reminderIds.has(m.id);
      return matchesLeague && matchesReminder;
    });

  const visibleLive = filterMatches(liveMatches);
  const filteredToday = filterMatches(todayMatches);
  const filteredResults = filterMatches(recentResults);

  // Combine upcoming and recent results; show all when a specific league or reminder filter is selected or when expanded
  const combinedNonLive = [...filteredToday, ...filteredResults];
  const defaultLimit =
    leagueFilter === 'all' && !onlyReminders ? 9 : combinedNonLive.length;
  const displayedNonLive = showAllMatches
    ? combinedNonLive
    : combinedNonLive.slice(0, defaultLimit);

  const totalReminderCount = reminderIds.size;
  const hasAnyFilteredMatches = visibleLive.length > 0 || combinedNonLive.length > 0;
  const hasStartingSoonReminder = todayMatches.some(
    (m) => reminderIds.has(m.id) && isMatchWithinMinutesOfStarting(m, 30, nowTick)
  );

  return (
    <section
      id="canli-skorlar"
      className="border-b border-zinc-800/80 bg-[#08080A] py-12 sm:py-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-red-500">
              <Trophy className="w-4 h-4 shrink-0 text-red-500" />
              <span>Canlı Skor Merkezi</span>
            </div>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              Canlı Skorlar ve Haftanın Sonuçları
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center p-1 rounded-lg border border-zinc-800 bg-[#121214]">
              <button
                type="button"
                onClick={() => setLeagueFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leagueFilter === 'all'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Tümü
              </button>
              <button
                type="button"
                onClick={() => setLeagueFilter('aksa-super-lig-163')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leagueFilter === 'aksa-super-lig-163'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                AKSA Süper Lig
              </button>
              <button
                type="button"
                onClick={() => setLeagueFilter('aksa-1lig-164')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leagueFilter === 'aksa-1lig-164'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                AKSA 1. Lig
              </button>
            </div>

            <button
              type="button"
              aria-pressed={onlyReminders}
              onClick={() => setOnlyReminders((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyReminders
                  ? 'border-red-500 bg-red-600 text-white shadow-sm'
                  : 'border-zinc-800 bg-[#121214] text-zinc-300 hover:border-red-500 hover:text-red-400'
              }`}
            >
              {onlyReminders || totalReminderCount > 0 ? (
                <BellRing
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                  }`}
                />
              ) : (
                <Bell
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                  }`}
                />
              )}
              <span>
                Hatırlatıcılar
                {totalReminderCount > 0 ? ` · ${totalReminderCount}` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#121214] text-xs font-medium text-zinc-300 hover:border-red-500 hover:text-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenKtffPage(leagueFilter === 'all' ? 'aksa-super-lig-163' : leagueFilter)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <span>Puan Durumu &amp; Ligler</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {error && !liveData ? (
          <div className="mt-6 rounded-xl border border-zinc-800 bg-[#121214] p-6 text-center text-sm text-zinc-400">
            <p>{error}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="mt-3 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 cursor-pointer"
            >
              Tekrar Dene
            </button>
          </div>
        ) : onlyReminders && !hasAnyFilteredMatches ? (
          <div className="mt-6 rounded-2xl border border-zinc-800 bg-[#121214] px-6 py-10 text-center max-w-xl mx-auto">
            <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/35 flex items-center justify-center text-red-500 mx-auto">
              <Bell className="w-5 h-5" />
            </div>
            <h3 className="mt-4 font-display text-base sm:text-lg font-bold text-white">
              {totalReminderCount === 0
                ? 'Henüz aktif maç hatırlatıcınız bulunmuyor'
                : 'Seçili ligde hatırlatıcısı aktif maç bulunamadı'}
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 leading-relaxed">
              {totalReminderCount === 0
                ? 'Karşılaşma kartlarındaki "Hatırlat" butonuna dokunarak maç başlamadan önce ve gol olduğunda bildirim alabilirsiniz.'
                : 'Diğer liglerdeki hatırlatıcılarınızı görmek veya yeni maç eklemek için tüm karşılaşmalara dönebilirsiniz.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setOnlyReminders(false);
                setLeagueFilter('all');
              }}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors cursor-pointer"
            >
              <span>Tüm Maçları Göster</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {/* Active Live Matches */}
            {visibleLive.length > 0 && (
              <div>
                <p className="text-xs font-bold text-red-400 mb-3 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                  <span>Şu An Oynanan Canlı Karşılaşmalar ({visibleLive.length})</span>
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {visibleLive.map((m) => (
                    <MatchCard
                      key={`live-${m.id}`}
                      match={m}
                      hasReminder={reminderIds.has(m.id)}
                      isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                      onToggleReminder={onToggleReminder}
                      onSelectMatch={onSelectMatch}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Today / Upcoming + Completed Results */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedNonLive.map((m) => (
                <MatchCard
                  key={`${m.isPlayed ? 'res' : 'up'}-${m.leagueSlug || 'lig'}-${m.id}`}
                  match={m}
                  hasReminder={reminderIds.has(m.id)}
                  isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                  onToggleReminder={onToggleReminder}
                  onSelectMatch={onSelectMatch}
                />
              ))}
            </div>

            {combinedNonLive.length > defaultLimit && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllMatches((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs font-bold text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                >
                  {showAllMatches ? (
                    <>
                      <span>Daha Az Karşılaşma Göster</span>
                      <ChevronUp className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>Tüm Haftanın Maçlarını Göster ({combinedNonLive.length} Maç)</span>
                      <ChevronDown className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            )}

            {loading && visibleLive.length === 0 && combinedNonLive.length === 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-xl border border-zinc-800 bg-[#121214] animate-pulse"
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

const MatchCard: React.FC<{
  match: KtffMatchItem;
  hasReminder: boolean;
  isStartingSoon?: boolean;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onSelectMatch: (match: KtffMatchItem) => void;
}> = ({ match, hasReminder, isStartingSoon = false, onToggleReminder, onSelectMatch }) => {
  const shortDate = match.dateLabel ? match.dateLabel.split(',')[0].trim() : '';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectMatch(match)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectMatch(match);
        }
      }}
      className={`w-full text-left rounded-2xl border p-4 transition-colors cursor-pointer group flex flex-col justify-between ${
        match.isLive
          ? 'border-red-500/60 bg-[#140B0E] hover:border-red-400'
          : 'border-zinc-800/90 bg-[#0D0D10] hover:border-red-500/60'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-bold text-red-500">
            {match.leagueName || 'AKSA Süper Lig'}
          </span>
          <span
            className={`shrink-0 px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-bold tabular-nums ${
              match.isLive
                ? 'border-red-500/60 bg-red-600/20 text-red-400'
                : 'border-zinc-800 bg-zinc-900/90 text-red-500'
            }`}
          >
            {match.isLive
              ? `CANLI · ${match.minute || 'Oynanıyor'}`
              : match.isPlayed
                ? 'MS'
                : match.time}
          </span>
        </div>

        <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {match.homeLogo ? (
              <img
                src={match.homeLogo}
                alt={match.homeTeam}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-contain bg-white p-0.5 shrink-0"
              />
            ) : (
              <Shield className="w-7 h-7 text-zinc-600 shrink-0" />
            )}
            <span className="text-[13px] sm:text-sm font-bold text-white leading-tight line-clamp-2 break-words">
              {match.homeTeam}
            </span>
          </div>

          <span
            className={`px-3.5 py-2 rounded-xl font-mono text-base sm:text-lg font-extrabold tabular-nums whitespace-nowrap ${
              match.isLive
                ? 'bg-red-600 text-white border border-red-400 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
                : match.isPlayed
                  ? 'bg-zinc-900/95 text-red-500 border border-red-500/35'
                  : 'bg-[#121215] text-white border border-zinc-800'
            }`}
          >
            {match.isPlayed || match.isLive
              ? `${match.homeScore} - ${match.awayScore}`
              : match.time}
          </span>

          <div className="flex items-center justify-end gap-2.5 min-w-0">
            <span className="text-[13px] sm:text-sm font-bold text-white leading-tight text-right line-clamp-2 break-words">
              {match.awayTeam}
            </span>
            {match.awayLogo ? (
              <img
                src={match.awayLogo}
                alt={match.awayTeam}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-contain bg-white p-0.5 shrink-0"
              />
            ) : (
              <Shield className="w-7 h-7 text-zinc-600 shrink-0" />
            )}
          </div>
        </div>
      </div>

      <div className="mt-3.5 pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2 text-[11px]">
        <span className="text-zinc-400 truncate">
          {shortDate ? `${shortDate} · ` : ''}Detaylar için dokunun
        </span>
        {!match.isPlayed ? (
          <button
            type="button"
            title={isStartingSoon ? 'Karşılaşmanın başlamasına 30 dakikadan az kaldı' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder(match, 15);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hasReminder
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-red-600 text-white hover:bg-red-500'
            }`}
          >
            {hasReminder ? (
              <>
                <BellRing
                  className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>Bildirim Aktif</span>
              </>
            ) : (
              <>
                <Bell
                  className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>Hatırlat</span>
              </>
            )}
          </button>
        ) : (
          <span className="text-zinc-500 font-semibold shrink-0">Maç Sonucu</span>
        )}
      </div>
    </div>
  );
};
