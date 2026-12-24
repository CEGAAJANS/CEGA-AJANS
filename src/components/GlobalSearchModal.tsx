import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Award,
  Calendar,
  ChevronRight,
  Images,
  Newspaper,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import type {
  Album,
  KtffLeagueOption,
  KtffMatchItem,
  KtffStandingRow,
  NewsArticle,
} from '../types';
import { findKtffTeamLogo, KTFF_LEAGUES } from '../data/ktffStaticData';
import { getMatchSortTimestamp } from '../data/supabaseMatches';
import { useLanguage } from '../lib/i18n';
import { useBodyScrollLock } from '../utils/scrollLock';
import { LeagueLogoBadge } from './LeagueSelectDropdown';
import { TeamLogo } from './TeamLogo';

interface GlobalSearchModalProps {
  open: boolean;
  allMatches: KtffMatchItem[];
  leagues: KtffLeagueOption[];
  standingsByLeague: Record<string, KtffStandingRow[]>;
  albums: Album[];
  news: NewsArticle[];
  onClose: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenLeagueStandings: (
    leagueSlug: string,
    tab?: 'standings' | 'fixtures' | 'scorers',
    searchQuery?: string
  ) => void;
  onSelectAlbum: (album: Album) => void;
  onSelectNews: (article: NewsArticle) => void;
  onOpenTeamCompare?: () => void;
}

function normalizeSearchText(raw?: string | null): string {
  return (raw || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim();
}

const QUICK_SUGGESTIONS = ['Lefke', 'Mağusa Türk Gücü', 'Doğan Türk Birliği', 'Çetinkaya', 'BTM'];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  allMatches,
  leagues,
  standingsByLeague,
  albums,
  news,
  onClose,
  onSelectMatch,
  onOpenLeagueStandings,
  onSelectAlbum,
  onSelectNews,
  onOpenTeamCompare,
}) => {
  const { lang } = useLanguage();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const leagueNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg.name);
    }
    for (const lg of leagues) {
      if (lg.slug && lg.name) map.set(lg.slug, lg.name);
    }
    return map;
  }, [leagues]);

  const normalizedQuery = useMemo(() => normalizeSearchText(query), [query]);

  const matchedMatches = useMemo(() => {
    const deduped = new Map<string, KtffMatchItem>();
    for (const m of allMatches) {
      if (m?.id && !deduped.has(m.id)) deduped.set(m.id, m);
    }
    const list = Array.from(deduped.values());

    if (!normalizedQuery) {
      return list
        .sort((a, b) => {
          const liveDiff = Number(Boolean(b.isLive)) - Number(Boolean(a.isLive));
          if (liveDiff !== 0) return liveDiff;
          return getMatchSortTimestamp(b) - getMatchSortTimestamp(a);
        })
        .slice(0, 4);
    }

    return list
      .filter((m) => {
        const hay = normalizeSearchText(
          `${m.homeTeam} ${m.awayTeam} ${m.leagueName || ''} ${m.stadium || ''}`
        );
        return hay.includes(normalizedQuery);
      })
      .sort((a, b) => {
        const liveDiff = Number(Boolean(b.isLive)) - Number(Boolean(a.isLive));
        if (liveDiff !== 0) return liveDiff;
        return getMatchSortTimestamp(b) - getMatchSortTimestamp(a);
      })
      .slice(0, 6);
  }, [allMatches, normalizedQuery]);

  const matchedStandings = useMemo(() => {
    if (!normalizedQuery) return [];
    const results: Array<{
      leagueSlug: string;
      leagueName: string;
      row: KtffStandingRow;
    }> = [];

    for (const [slug, rows] of Object.entries(standingsByLeague)) {
      if (!Array.isArray(rows)) continue;
      const leagueName = leagueNameMap.get(slug) || slug;
      const leagueMatch = normalizeSearchText(leagueName).includes(normalizedQuery);
      for (const row of rows) {
        if (leagueMatch || normalizeSearchText(row.team).includes(normalizedQuery)) {
          results.push({ leagueSlug: slug, leagueName, row });
        }
      }
    }

    return results.slice(0, 6);
  }, [standingsByLeague, leagueNameMap, normalizedQuery]);

  const matchedAlbums = useMemo(() => {
    if (!normalizedQuery) return albums.slice(0, 3);
    return albums
      .filter((alb) => {
        const hay = normalizeSearchText(
          `${alb.title} ${alb.category} ${alb.homeTeam || ''} ${alb.awayTeam || ''} ${alb.location || ''}`
        );
        return hay.includes(normalizedQuery);
      })
      .slice(0, 5);
  }, [albums, normalizedQuery]);

  const matchedNews = useMemo(() => {
    if (!normalizedQuery) return news.slice(0, 3);
    return news
      .filter((art) => {
        const hay = normalizeSearchText(
          `${art.title} ${art.author || ''} ${art.summary || ''} ${art.category || ''}`
        );
        return hay.includes(normalizedQuery);
      })
      .slice(0, 4);
  }, [news, normalizedQuery]);

  if (!open || typeof document === 'undefined') return null;

  const hasAnyResults =
    matchedMatches.length > 0 ||
    matchedStandings.length > 0 ||
    matchedAlbums.length > 0 ||
    matchedNews.length > 0;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Global search' : 'Küresel arama'}
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-start justify-center p-0 sm:p-6 sm:pt-12 bg-black/75 backdrop-blur-xs overflow-hidden overscroll-none touch-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-dvh sm:h-auto sm:max-h-[85dvh] flex flex-col rounded-none sm:rounded-2xl sm:border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] shadow-2xl overflow-hidden touch-auto pt-[env(safe-area-inset-top)] sm:pt-0 pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Top Search Input Row */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70 shrink-0">
          <Search className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'en'
                ? 'Search team, league, match album or news...'
                : 'Takım, lig, maç albümü veya spor haberi ara...'
            }
            aria-label={
              lang === 'en'
                ? 'Search team, league, match album or news'
                : 'Takım, lig, maç albümü veya spor haberi ara'
            }
            className="flex-1 min-w-0 bg-transparent text-base sm:text-[15px] font-medium text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={lang === 'en' ? 'Clear' : 'Temizle'}
              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface)] cursor-pointer"
            >
              {lang === 'en' ? 'Clear' : 'Temizle'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'en' ? 'Close' : 'Kapat'}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Search Chips & Tools */}
        {!normalizedQuery && (
          <div className="px-4 py-3 border-b border-[var(--border-subtle)] space-y-2.5 bg-[var(--bg-page)]/40 shrink-0">
            <div>
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                {lang === 'en' ? 'Popular Clubs & Leagues' : 'Popüler Kulüpler & Ligler'}
              </p>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
                {QUICK_SUGGESTIONS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setQuery(chip)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 text-xs font-medium text-[var(--text-main)] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
              {onOpenTeamCompare && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTeamCompare();
                  }}
                  className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--accent)]/45 bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)] whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'en' ? 'Compare Teams' : 'Takım Karşılaştır'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLeagueStandings('aksa-super-lig-163', 'scorers');
                }}
                className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 text-xs font-semibold text-[var(--text-main)] whitespace-nowrap cursor-pointer"
              >
                <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{lang === 'en' ? 'Top Scorers' : 'Gol Krallığı'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Search Results Scroll Container */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y divide-y divide-[var(--border-subtle)]">
          {!hasAnyResults ? (
            <div className="px-6 py-12 text-center">
              <Search className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2 opacity-60" />
              <p className="text-sm font-semibold text-[var(--text-main)]">
                {lang === 'en'
                  ? `No results found for "${query}"`
                  : `"${query}" için sonuç bulunamadı`}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {lang === 'en'
                  ? 'Try searching for another club name, league, or tournament.'
                  : 'Başka bir takım, lig adı veya karşılaşma aramayı deneyin.'}
              </p>
            </div>
          ) : (
            <>
              {/* 1. Maçlar & Fikstür */}
              {matchedMatches.length > 0 && (
                <div className="p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2 px-1.5 mb-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      <Calendar className="w-3.5 h-3.5 text-red-500" />
                      <span>
                        {normalizedQuery
                          ? lang === 'en'
                            ? 'Matches & Fixtures'
                            : 'Maçlar & Fikstür'
                          : lang === 'en'
                            ? 'Latest & Live Matches'
                            : 'Canlı & Son Maçlar'}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-1">
                    {matchedMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectMatch(m);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-[var(--bg-category-bar)] transition-colors text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="flex items-center -space-x-1.5 shrink-0">
                            <span className="w-6 h-6 rounded-full bg-white border border-[var(--border-subtle)] p-0.5 flex items-center justify-center">
                              <TeamLogo
                                src={m.homeLogo || findKtffTeamLogo(m.homeTeam)}
                                alt={m.homeTeam}
                                imgClassName="w-full h-full object-contain rounded-full"
                                shieldClassName="w-3 h-3 text-zinc-400"
                              />
                            </span>
                            <span className="w-6 h-6 rounded-full bg-white border border-[var(--border-subtle)] p-0.5 flex items-center justify-center">
                              <TeamLogo
                                src={m.awayLogo || findKtffTeamLogo(m.awayTeam)}
                                alt={m.awayTeam}
                                imgClassName="w-full h-full object-contain rounded-full"
                                shieldClassName="w-3 h-3 text-zinc-400"
                              />
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-[13px] font-semibold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate">
                              {m.homeTeam} <span className="text-[var(--text-muted)]">vs</span>{' '}
                              {m.awayTeam}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {m.leagueName || 'KTFF'}
                              {m.dateLabel ? ` · ${m.dateLabel}` : ''}
                              {m.stadium ? ` · ${m.stadium}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-md font-mono text-xs font-bold tabular-nums ${
                              m.isLive
                                ? 'bg-red-600 text-white'
                                : m.isPlayed
                                  ? 'bg-[var(--bg-category-bar)] text-[var(--text-main)] border border-[var(--border-subtle)]'
                                  : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            }`}
                          >
                            {m.isLive || m.isPlayed
                              ? m.scoreText || `${m.homeScore ?? 0}-${m.awayScore ?? 0}`
                              : m.time || '—'}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Puan Durumu */}
              {matchedStandings.length > 0 && (
                <div className="p-3.5 sm:p-4">
                  <div className="flex items-center gap-1.5 px-1.5 mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    <Trophy className="w-3.5 h-3.5 text-amber-500" />
                    <span>{lang === 'en' ? 'Standings' : 'Puan Durumu'}</span>
                  </div>
                  <div className="space-y-1">
                    {matchedStandings.map(({ leagueSlug, leagueName, row }) => (
                      <button
                        key={`${leagueSlug}-${row.team}`}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenLeagueStandings(leagueSlug, 'standings', row.team);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-[var(--bg-category-bar)] transition-colors text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0">
                            {row.rank}
                          </span>
                          <span className="w-6 h-6 rounded-full bg-white border border-[var(--border-subtle)] p-0.5 flex items-center justify-center shrink-0">
                            <TeamLogo
                              src={row.logoUrl || findKtffTeamLogo(row.team)}
                              alt={row.team}
                              imgClassName="w-full h-full object-contain rounded-full"
                              shieldClassName="w-3.5 h-3.5 text-zinc-400"
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-[13px] font-semibold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate">
                              {row.team}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5 truncate">
                              <LeagueLogoBadge
                                slug={leagueSlug}
                                name={leagueName}
                                sizeClassName="w-3.5 h-3.5"
                              />
                              <span className="truncate">{leagueName}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 font-mono text-xs tabular-nums">
                          <span className="text-[var(--text-muted)] hidden sm:inline">
                            {row.played} {lang === 'en' ? 'P' : 'O'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold">
                            {row.points} P
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Maç Fotoğraf Albümleri */}
              {matchedAlbums.length > 0 && (
                <div className="p-3.5 sm:p-4">
                  <div className="flex items-center gap-1.5 px-1.5 mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    <Images className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>
                      {normalizedQuery
                        ? lang === 'en'
                          ? 'Match Photo Albums'
                          : 'Maç Fotoğraf Albümleri'
                        : lang === 'en'
                          ? 'Recent Match Albums'
                          : 'Son Maç Fotoğraf Albümleri'}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {matchedAlbums.map((alb) => (
                      <button
                        key={alb.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectAlbum(alb);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-[var(--bg-category-bar)] transition-colors text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {alb.coverUrl ? (
                            <img
                              src={alb.coverUrl}
                              alt={alb.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-8 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                            />
                          ) : (
                            <span className="w-11 h-8 rounded-lg bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                              <Images className="w-4 h-4 text-[var(--text-muted)]" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-[13px] font-semibold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate">
                              {alb.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {alb.category}
                              {alb.shootDate ? ` · ${alb.shootDate}` : ''}
                              {alb.photoCount ? ` · ${alb.photoCount} kare` : ''}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Spor Haberleri */}
              {matchedNews.length > 0 && (
                <div className="p-3.5 sm:p-4">
                  <div className="flex items-center gap-1.5 px-1.5 mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    <Newspaper className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{lang === 'en' ? 'Sports News' : 'Spor Haberleri'}</span>
                  </div>
                  <div className="space-y-1">
                    {matchedNews.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectNews(art);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-[var(--bg-category-bar)] transition-colors text-left group cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {art.coverUrl ? (
                            <img
                              src={art.coverUrl}
                              alt={art.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-8 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                            />
                          ) : (
                            <span className="w-11 h-8 rounded-lg bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                              <Newspaper className="w-4 h-4 text-[var(--text-muted)]" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-[13px] font-semibold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate">
                              {art.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {art.category || 'Haberler'}
                              {art.publishedAt ? ` · ${art.publishedAt}` : ''}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Shortcut Hint Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] shrink-0">
          <span>
            {lang === 'en'
              ? 'Click any item to jump straight there'
              : 'İlgili sonuca tıklayarak doğrudan sayfaya gidebilirsiniz'}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 font-mono">
            <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              ESC
            </kbd>
            <span>{lang === 'en' ? 'to close' : 'kapat'}</span>
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
};
