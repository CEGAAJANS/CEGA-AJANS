import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  ChevronDown,
  History,
  Images,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import type { Album, KtffMatchItem, KtffStandingRow } from '../types';
import { findKtffTeamLogo, KTFF_LEAGUES } from '../data/ktffStaticData';
import { useLanguage } from '../lib/i18n';
import {
  normalizeFavoriteTeamName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import {
  computeTeamComparisonStats,
  findHeadToHeadMatches,
  type TeamFormBadge,
} from '../utils/teamComparison';
import { useBodyScrollLock } from '../utils/scrollLock';
import { TeamLogo } from './TeamLogo';

interface TeamCompareModalProps {
  open: boolean;
  teams: FavoriteTeamOption[];
  allMatches: KtffMatchItem[];
  standingsByLeague: Record<string, KtffStandingRow[]>;
  publishedAlbums?: Album[];
  initialTeamA?: string | null;
  onClose: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onSelectAlbum?: (album: Album) => void;
}

const TeamPickerDropdown: React.FC<{
  label: string;
  selectedName: string;
  teams: FavoriteTeamOption[];
  excludedName?: string;
  onSelect: (team: FavoriteTeamOption) => void;
}> = ({ label, selectedName, teams, excludedName, onSelect }) => {
  const { lang } = useLanguage();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selectedOption = useMemo(
    () =>
      teams.find(
        (t) => normalizeFavoriteTeamName(t.name) === normalizeFavoriteTeamName(selectedName)
      ),
    [teams, selectedName]
  );

  const filteredTeams = useMemo(() => {
    const q = normalizeFavoriteTeamName(search);
    const excl = normalizeFavoriteTeamName(excludedName || '');
    return teams.filter((t) => {
      const n = normalizeFavoriteTeamName(t.name);
      if (excl && n === excl) return false;
      if (!q) return true;
      return n.includes(q) || normalizeFavoriteTeamName(t.leagueName || '').includes(q);
    });
  }, [teams, excludedName, search]);

  return (
    <div className="relative">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
        {label}
      </p>
      <button
        type="button"
        onClick={() => {
          setDropdownOpen((prev) => !prev);
          setSearch('');
        }}
        className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-category-bar)] hover:border-[var(--accent)]/60 text-left transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-full bg-white border border-[var(--border-subtle)] p-1 flex items-center justify-center shrink-0">
            <TeamLogo
              src={selectedOption?.logoUrl || findKtffTeamLogo(selectedName)}
              alt={selectedName}
              imgClassName="w-full h-full object-contain rounded-full"
              shieldClassName="w-4 h-4 text-zinc-400"
            />
          </span>
          <span className="min-w-0">
            <span className="block text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
              {selectedName || (lang === 'en' ? 'Select team' : 'Takım seçin')}
            </span>
            {selectedOption?.leagueName && (
              <span className="block text-[10.5px] text-[var(--text-muted)] truncate">
                {selectedOption.leagueName}
              </span>
            )}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
            dropdownOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {dropdownOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'en' ? 'Filter club...' : 'Kulüp ara...'}
                autoFocus
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto p-1 space-y-0.5">
            {filteredTeams.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                {lang === 'en' ? 'No clubs found' : 'Takım bulunamadı'}
              </p>
            ) : (
              filteredTeams.map((team) => {
                const isSelected =
                  normalizeFavoriteTeamName(team.name) === normalizeFavoriteTeamName(selectedName);
                return (
                  <button
                    key={team.name}
                    type="button"
                    onClick={() => {
                      onSelect(team);
                      setDropdownOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'hover:bg-[var(--bg-category-bar)] text-[var(--text-main)]'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full bg-white border border-[var(--border-subtle)] p-0.5 flex items-center justify-center shrink-0">
                      <TeamLogo
                        src={team.logoUrl || findKtffTeamLogo(team.name)}
                        alt={team.name}
                        imgClassName="w-full h-full object-contain rounded-full"
                        shieldClassName="w-3.5 h-3.5 text-zinc-400"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold truncate">{team.name}</span>
                      {team.leagueName && (
                        <span className="block text-[10px] text-[var(--text-muted)] truncate">
                          {team.leagueName}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const TeamCompareModal: React.FC<TeamCompareModalProps> = ({
  open,
  teams,
  allMatches,
  standingsByLeague,
  publishedAlbums = [],
  initialTeamA,
  onClose,
  onSelectMatch,
  onSelectAlbum,
}) => {
  const { lang } = useLanguage();

  const defaultPair = useMemo(() => {
    const first =
      (initialTeamA &&
        teams.find(
          (t) => normalizeFavoriteTeamName(t.name) === normalizeFavoriteTeamName(initialTeamA)
        )) ||
      teams.find((t) => t.leagueSlug === 'aksa-super-lig-163') ||
      teams[0];
    const second =
      teams.find(
        (t) =>
          t.leagueSlug === (first?.leagueSlug || 'aksa-super-lig-163') &&
          normalizeFavoriteTeamName(t.name) !== normalizeFavoriteTeamName(first?.name || '')
      ) ||
      teams.find(
        (t) => normalizeFavoriteTeamName(t.name) !== normalizeFavoriteTeamName(first?.name || '')
      ) ||
      first;
    return {
      a: first?.name || 'Mağusa Türk Gücü',
      aLeague: first?.leagueSlug,
      b: second?.name || 'Doğan Türk Birliği',
      bLeague: second?.leagueSlug,
    };
  }, [teams, initialTeamA]);

  const [teamAName, setTeamAName] = useState(defaultPair.a);
  const [teamALeague, setTeamALeague] = useState<string | undefined>(defaultPair.aLeague);
  const [teamBName, setTeamBName] = useState(defaultPair.b);
  const [teamBLeague, setTeamBLeague] = useState<string | undefined>(defaultPair.bLeague);

  useEffect(() => {
    if (!open) return;
    setTeamAName(defaultPair.a);
    setTeamALeague(defaultPair.aLeague);
    setTeamBName(defaultPair.b);
    setTeamBLeague(defaultPair.bLeague);
  }, [open, defaultPair]);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const statsA = useMemo(
    () => computeTeamComparisonStats(teamAName, teamALeague, allMatches, standingsByLeague),
    [teamAName, teamALeague, allMatches, standingsByLeague]
  );

  const statsB = useMemo(
    () => computeTeamComparisonStats(teamBName, teamBLeague, allMatches, standingsByLeague),
    [teamBName, teamBLeague, allMatches, standingsByLeague]
  );

  const h2hMatches = useMemo(
    () => findHeadToHeadMatches(teamAName, teamBName, allMatches),
    [teamAName, teamBName, allMatches]
  );

  const leagueNameLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg.name);
    }
    return map;
  }, []);

  const findMatchingAlbumForMatch = (m: KtffMatchItem): Album | undefined => {
    const h = normalizeFavoriteTeamName(m.homeTeam);
    const a = normalizeFavoriteTeamName(m.awayTeam);
    return publishedAlbums.find((alb) => {
      const ah = normalizeFavoriteTeamName(alb.homeTeam || '');
      const aa = normalizeFavoriteTeamName(alb.awayTeam || '');
      if (ah && aa) {
        return (ah === h && aa === a) || (ah === a && aa === h);
      }
      const titleNorm = normalizeFavoriteTeamName(alb.title);
      return Boolean(h && a && titleNorm.includes(h) && titleNorm.includes(a));
    });
  };

  if (!open || typeof document === 'undefined') return null;

  const handleSwapTeams = () => {
    setTeamAName(teamBName);
    setTeamALeague(teamBLeague);
    setTeamBName(teamAName);
    setTeamBLeague(teamALeague);
  };

  const renderFormBadges = (badges: TeamFormBadge[]) => {
    if (badges.length === 0) {
      return <span className="text-xs font-mono text-[var(--text-muted)]">—</span>;
    }
    return (
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {badges.map((b) => {
          const cls =
            b.result === 'G'
              ? 'bg-emerald-600 text-white'
              : b.result === 'M'
                ? 'bg-red-600 text-white'
                : 'bg-amber-500 text-zinc-950';
          return (
            <span
              key={b.matchId}
              title={b.tooltip}
              className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold font-mono tabular-nums ${cls}`}
            >
              {b.result}
            </span>
          );
        })}
      </div>
    );
  };

  const renderBarMetric = (
    label: string,
    valA: string,
    valB: string,
    numA: number,
    numB: number,
    lowerIsBetter = false
  ) => {
    const total = numA + numB;
    const pctA = total > 0 ? Math.max(12, Math.min(88, (numA / total) * 100)) : 50;
    const aLeads = lowerIsBetter ? numA > 0 && (numB === 0 || numA < numB) : numA > numB;
    const bLeads = lowerIsBetter ? numB > 0 && (numA === 0 || numB < numA) : numB > numA;

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span
            className={`font-mono font-bold tabular-nums ${
              aLeads ? 'text-[var(--accent-text)]' : 'text-[var(--text-main)]'
            }`}
          >
            {valA}
          </span>
          <span className="text-[11px] font-semibold text-[var(--text-muted)] text-center">
            {label}
          </span>
          <span
            className={`font-mono font-bold tabular-nums ${
              bLeads ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-main)]'
            }`}
          >
            {valB}
          </span>
        </div>
        <div className="h-2 rounded-full bg-[var(--bg-category-bar)] overflow-hidden flex gap-0.5">
          <div
            style={{ width: `${pctA}%` }}
            className={`h-full rounded-l-full transition-all duration-300 ${
              aLeads ? 'bg-[var(--accent)]' : 'bg-zinc-400/60 dark:bg-zinc-600'
            }`}
          />
          <div
            style={{ width: `${100 - pctA}%` }}
            className={`h-full rounded-r-full transition-all duration-300 ${
              bLeads ? 'bg-emerald-500' : 'bg-zinc-400/60 dark:bg-zinc-600'
            }`}
          />
        </div>
      </div>
    );
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Compare Two Teams' : 'İki Takımı Karşılaştır'}
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs overflow-hidden overscroll-none touch-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[calc(100dvh-24px)] sm:max-h-[90dvh] flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] shadow-2xl overflow-hidden touch-auto"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight truncate">
                {lang === 'en' ? 'Compare Any Two Teams' : 'İstediğin İki Takımı Karşılaştır'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {lang === 'en'
                  ? 'Rank, season form, goals per match & H2H records'
                  : 'Lig sırası, son 5 maç formu, gol ortalamaları ve H2H geçmişi'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'en' ? 'Close' : 'Kapat'}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y space-y-4">
          {/* Team Selectors Row */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2.5">
            <TeamPickerDropdown
              label={lang === 'en' ? 'First Team' : '1. Takım'}
              selectedName={teamAName}
              teams={teams}
              excludedName={teamBName}
              onSelect={(team) => {
                setTeamAName(team.name);
                setTeamALeague(team.leagueSlug);
              }}
            />

            <button
              type="button"
              onClick={handleSwapTeams}
              title={lang === 'en' ? 'Swap teams' : 'Takımları yer değiştir'}
              aria-label={lang === 'en' ? 'Swap teams' : 'Takımları yer değiştir'}
              className="mx-auto w-9 h-9 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-category-bar)] hover:border-[var(--accent)] text-[var(--text-muted)] hover:text-[var(--accent-text)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <TeamPickerDropdown
              label={lang === 'en' ? 'Second Team' : '2. Takım'}
              selectedName={teamBName}
              teams={teams}
              excludedName={teamAName}
              onSelect={(team) => {
                setTeamBName(team.name);
                setTeamBLeague(team.leagueSlug);
              }}
            />
          </div>

          {/* League Rank & Points Summary */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/45 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] text-center mb-2.5 flex items-center justify-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              <span>{lang === 'en' ? 'League Position & Record' : 'Lig Sırası, Puan & Derece'}</span>
            </p>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="pr-2 border-r border-[var(--border-subtle)]">
                <p className="font-mono text-sm sm:text-base font-bold tabular-nums">
                  {statsA.rank !== null && statsA.points !== null
                    ? `${statsA.rank}. Sıra · ${statsA.points} P`
                    : '—'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                  {statsA.played > 0
                    ? `${statsA.won}G · ${statsA.drawn}B · ${statsA.lost}M`
                    : 'Veri yok'}
                  {statsA.leagueSlug && leagueNameLookup.get(statsA.leagueSlug)
                    ? ` · ${leagueNameLookup.get(statsA.leagueSlug)}`
                    : ''}
                </p>
              </div>

              <div className="pl-2">
                <p className="font-mono text-sm sm:text-base font-bold tabular-nums">
                  {statsB.rank !== null && statsB.points !== null
                    ? `${statsB.rank}. Sıra · ${statsB.points} P`
                    : '—'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                  {statsB.played > 0
                    ? `${statsB.won}G · ${statsB.drawn}B · ${statsB.lost}M`
                    : 'Veri yok'}
                  {statsB.leagueSlug && leagueNameLookup.get(statsB.leagueSlug)
                    ? ` · ${leagueNameLookup.get(statsB.leagueSlug)}`
                    : ''}
                </p>
              </div>
            </div>
          </div>

          {/* Side-by-Side Metric Bars */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/45 p-3.5 sm:p-4 space-y-3.5">
            {renderBarMetric(
              lang === 'en' ? 'Goals Scored / Match' : 'Maç Başına Atılan Gol',
              statsA.goalsForAvg,
              statsB.goalsForAvg,
              statsA.goalsForAvgNum,
              statsB.goalsForAvgNum,
              false
            )}
            {renderBarMetric(
              lang === 'en' ? 'Goals Conceded / Match' : 'Maç Başına Yenilen Gol',
              statsA.goalsAgainstAvg,
              statsB.goalsAgainstAvg,
              statsA.goalsAgainstAvgNum,
              statsB.goalsAgainstAvgNum,
              true
            )}
            {renderBarMetric(
              lang === 'en' ? 'Win Rate' : 'Galibiyet Oranı',
              statsA.winRatePct !== null ? `%${statsA.winRatePct}` : '—',
              statsB.winRatePct !== null ? `%${statsB.winRatePct}` : '—',
              statsA.winRatePct ?? 0,
              statsB.winRatePct ?? 0,
              false
            )}
          </div>

          {/* Last 5 Form */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/45 p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-[10.5px] text-[var(--text-muted)]">En yeni</span>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] text-center">
                {lang === 'en' ? 'Last 5 Matches Form' : 'Son 5 Maç Formu'}
              </p>
              <span className="text-[10.5px] text-[var(--text-muted)]">Eski</span>
            </div>
            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="pr-2 border-r border-[var(--border-subtle)] flex justify-center">
                {renderFormBadges(statsA.form)}
              </div>
              <div className="pl-2 flex justify-center">
                {renderFormBadges(statsB.form)}
              </div>
            </div>
          </div>

          {/* Head-to-Head History */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/45 p-3.5">
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
              <History className="w-3.5 h-3.5" />
              <span>
                {lang === 'en'
                  ? `Head-to-Head History (${h2hMatches.length})`
                  : `Aradaki Geçmiş Maçlar (${h2hMatches.length})`}
              </span>
            </div>

            {h2hMatches.length === 0 ? (
              <p className="text-center text-xs text-[var(--text-muted)] py-3">
                {lang === 'en'
                  ? 'No completed head-to-head match found in this season database.'
                  : 'Mevcut sezon verisinde bu iki takım arasında oynanmış maç bulunmuyor.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {h2hMatches.slice(0, 6).map((m) => {
                  const matchedAlbum = findMatchingAlbumForMatch(m);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectMatch(m);
                        }}
                        className="flex items-center justify-between gap-2 flex-1 min-w-0 text-left hover:text-[var(--accent-text)] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">
                            {m.homeTeam} <span className="text-[var(--text-muted)]">vs</span>{' '}
                            {m.awayTeam}
                          </p>
                          <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                            {m.leagueName || 'KTFF'}
                            {m.dateLabel ? ` · ${m.dateLabel}` : ''}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] font-mono text-xs font-bold tabular-nums shrink-0">
                          {m.scoreText || `${m.homeScore}-${m.awayScore}`}
                        </span>
                      </button>

                      {matchedAlbum && onSelectAlbum && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAlbum(matchedAlbum);
                          }}
                          title={lang === 'en' ? 'Open photo album' : 'Maç fotoğraf albümünü aç'}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10.5px] font-bold shrink-0 cursor-pointer hover:opacity-85"
                        >
                          <Images className="w-3 h-3" />
                          <span className="hidden sm:inline">
                            {lang === 'en' ? 'Photos' : 'Albüm'}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
