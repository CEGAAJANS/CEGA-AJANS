import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, Star, Trash2, X } from 'lucide-react';
import {
  isFavoriteTeamMatchName,
  normalizeFavoriteTeamName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import { useBodyScrollLock } from '../utils/scrollLock';
import { useLanguage } from '../lib/i18n';
import { TeamLogo } from './TeamLogo';

interface FavoriteTeamPickerModalProps {
  open: boolean;
  favoriteTeam: string | null;
  teams: FavoriteTeamOption[];
  onSelectTeam: (teamName: string | null) => void;
  onClose: () => void;
}

export const FavoriteTeamPickerModal: React.FC<FavoriteTeamPickerModalProps> = ({
  open,
  favoriteTeam,
  teams,
  onSelectTeam,
  onClose,
}) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filteredTeams = useMemo(() => {
    const q = normalizeFavoriteTeamName(query);
    if (!q) return teams;
    return teams.filter(
      (team) =>
        normalizeFavoriteTeamName(team.name).includes(q) ||
        normalizeFavoriteTeamName(team.leagueName).includes(q)
    );
  }, [teams, query]);

  if (!open) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('favoriteTeamPickerTitle')}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-3 sm:p-4 overflow-hidden overscroll-none touch-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[88dvh] my-auto flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] overflow-hidden touch-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-[#14161D] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-500 shrink-0">
              <Star className="w-4 h-4 fill-amber-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white truncate">
                {t('favoriteTeamPickerTitle')}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-300 line-clamp-1">
                {t('favoriteTeam')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Info + Search */}
        <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-zinc-200/80 dark:border-zinc-700/70 space-y-3 shrink-0">
          <p className="text-[11.5px] leading-relaxed text-zinc-600 dark:text-zinc-300">
            {t('favoriteTeamPickerDesc')}
          </p>

          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('favoriteTeamSearchPlaceholder')}
              aria-label={t('favoriteTeamSearchPlaceholder')}
              autoFocus
              className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-zinc-50 dark:bg-[#11131A] text-xs sm:text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('clearFilters')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Team list */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-1.5">
          {filteredTeams.length === 0 ? (
            <div className="py-8 text-center text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              {t('favoriteTeamNoResults')}
            </div>
          ) : (
            filteredTeams.map((team) => {
              const selected = isFavoriteTeamMatchName(team.name, favoriteTeam);
              return (
                <button
                  key={team.name}
                  type="button"
                  onClick={() => {
                    onSelectTeam(team.name);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${
                    selected
                      ? 'border-amber-500/70 bg-amber-500/12 dark:bg-amber-500/15'
                      : 'border-zinc-200/80 dark:border-zinc-700/70 bg-zinc-50/70 dark:bg-[#222530] hover:border-amber-500/50 hover:bg-amber-500/[0.05]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamLogo
                      src={team.logoUrl}
                      alt={team.name}
                      imgClassName="w-7 h-7 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                      shieldClassName="w-5 h-5 text-zinc-400 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-zinc-950 dark:text-white truncate">
                        {team.name}
                      </p>
                      {team.leagueName && (
                        <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate">
                          {team.leagueName}
                        </p>
                      )}
                    </div>
                  </div>
                  {selected ? (
                    <span className="w-6 h-6 rounded-full bg-amber-500 text-zinc-950 flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" strokeWidth={3} />
                    </span>
                  ) : (
                    <Star className="w-4 h-4 text-zinc-300 dark:text-zinc-600 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] flex items-center justify-between gap-2 shrink-0">
          {favoriteTeam ? (
            <button
              type="button"
              onClick={() => {
                onSelectTeam(null);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-500/15 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('clearFavoriteTeam')}</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-white text-xs font-bold hover:bg-zinc-300 dark:hover:bg-zinc-600 transition-colors cursor-pointer"
          >
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
