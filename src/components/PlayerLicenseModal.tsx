import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BadgeCheck,
  Calendar,
  Clock,
  Globe,
  Loader2,
  MapPin,
  Shield,
  Trophy,
  UserRound,
  X,
} from 'lucide-react';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import {
  buildPlayerPhotoCandidates,
  type PlayerCardSelection,
} from '../utils/ktffPlayers';
import { TeamLogo } from './TeamLogo';

interface PlayerLicenseModalProps {
  selection: PlayerCardSelection | null;
  onClose: () => void;
}

export const PlayerLicenseModal: React.FC<PlayerLicenseModalProps> = ({
  selection,
  onClose,
}) => {
  const [photoAttemptIdx, setPhotoAttemptIdx] = useState(0);

  useEffect(() => {
    setPhotoAttemptIdx(0);
  }, [selection?.playerName, selection?.record?.photoUrl]);

  useEffect(() => {
    if (!selection) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [selection, onClose]);

  const chronologicalTransfers = useMemo(() => {
    if (!selection?.record?.transfers?.length) return [];
    return [...selection.record.transfers].sort((a, b) => {
      const aYear = Number.parseInt(a.season.replace(/\D/g, '').slice(0, 4), 10) || 0;
      const bYear = Number.parseInt(b.season.replace(/\D/g, '').slice(0, 4), 10) || 0;
      if (aYear !== bYear) return bYear - aYear;
      return 0;
    });
  }, [selection]);

  const photoCandidates = useMemo(
    () => buildPlayerPhotoCandidates(selection?.record?.photoUrl),
    [selection?.record?.photoUrl]
  );

  if (!selection) return null;

  const record = selection.record;
  const isLoading = Boolean(selection.loading);
  const displayName = record?.fullName || selection.playerName;
  const displayLicenseNo = record?.licenseNo || (isLoading ? 'Sorgulanıyor...' : '—');
  const displayClub = record?.currentClub || selection.clubHint || 'Güncelleniyor';
  const currentClubLogo = findKtffTeamLogo(displayClub);
  const activePhotoUrl =
    photoAttemptIdx < photoCandidates.length ? photoCandidates[photoAttemptIdx] : undefined;
  const showPhoto = Boolean(activePhotoUrl);
  const isActive = record?.status?.toLocaleLowerCase('tr-TR').includes('aktif');

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} Oyuncu Lisans ve Transfer Kartı`}
      onClick={onClose}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] overflow-hidden my-auto"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[var(--bg-category-bar)] border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
              <BadgeCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold uppercase tracking-wider text-[var(--accent-text)] truncate">
                Oyuncu Lisans &amp; Transfer Kartı
              </p>
              <p className="text-sm font-bold text-[var(--text-main)] truncate">
                {displayName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[75dvh] overflow-y-auto">
          {/* Player Identity Summary */}
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4">
            <div className="flex items-start gap-3.5">
              <div className="relative w-16 h-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden flex items-center justify-center text-[var(--accent-text)] shrink-0">
                {showPhoto && activePhotoUrl ? (
                  <img
                    src={activePhotoUrl}
                    alt={displayName}
                    referrerPolicy={activePhotoUrl.startsWith('http') ? 'no-referrer' : undefined}
                    onError={() => setPhotoAttemptIdx((idx) => idx + 1)}
                    className="w-full h-full object-cover object-top"
                  />
                ) : isLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-text)]" />
                ) : (
                  <UserRound className="w-6 h-6" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-[var(--text-main)] leading-snug break-words">
                    {displayName}
                  </h3>
                  {record?.status && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-zinc-500/15 text-[var(--text-muted)]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isActive ? 'bg-emerald-500' : 'bg-zinc-400'
                        }`}
                      />
                      {record.status}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Lisans Numarası
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-[var(--text-main)] tabular-nums">
                      {displayLicenseNo}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Güncel Kulüp
                    </p>
                    <p className="mt-1 text-sm font-bold text-[var(--text-main)] truncate flex items-center gap-2">
                      {currentClubLogo ? (
                        <TeamLogo
                          src={currentClubLogo}
                          alt={displayClub}
                          imgClassName="w-5 h-5 rounded-full object-contain bg-white p-0.5 border border-[var(--border-subtle)] shrink-0"
                          shieldClassName="w-4 h-4 text-[var(--accent-text)] shrink-0"
                        />
                      ) : (
                        <Shield className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                      )}
                      <span className="truncate">{displayClub}</span>
                    </p>
                  </div>
                </div>

                {record && (record.nationality || record.birthDate || record.birthPlace || record.positions) && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-[12px] text-[var(--text-muted)]">
                    {record.nationality && (
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        <span>{record.nationality}</span>
                      </span>
                    )}
                    {record.birthDate && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        <span>{record.birthDate}</span>
                      </span>
                    )}
                    {record.birthPlace && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        <span>{record.birthPlace}</span>
                      </span>
                    )}
                    {record.positions && (
                      <span className="inline-flex items-center gap-1">
                        <Trophy className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        <span>{record.positions}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Season Stats Summary */}
          {record?.seasonStats && record.seasonStats.length > 0 && (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
                Sezon İstatistikleri
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                      <th className="py-1.5 pr-3 font-semibold">Sezon</th>
                      <th className="py-1.5 px-2 text-center font-semibold">Gol</th>
                      <th className="py-1.5 px-2 text-center font-semibold">Sarı</th>
                      <th className="py-1.5 pl-2 text-center font-semibold">Kırmızı</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]/60 font-mono tabular-nums">
                    {record.seasonStats.slice(0, 6).map((st) => (
                      <tr key={st.season}>
                        <td className="py-1.5 pr-3 font-semibold text-[var(--text-main)]">
                          {st.season}
                        </td>
                        <td className="py-1.5 px-2 text-center font-bold text-emerald-600 dark:text-emerald-400">
                          {st.goals}
                        </td>
                        <td className="py-1.5 px-2 text-center font-bold text-amber-600 dark:text-amber-400">
                          {st.yellowCards}
                        </td>
                        <td className="py-1.5 pl-2 text-center font-bold text-rose-600 dark:text-rose-400">
                          {st.redCards}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Loading State OR Transfer History */}
          {isLoading && !record ? (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-5 text-center space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-text)] mx-auto" />
              <p className="text-sm font-bold text-[var(--text-main)]">
                Oyuncu kaydı getiriliyor...
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Fotoğraf, lisans numarası ve transfer geçmişi eşleştiriliyor.
              </p>
            </div>
          ) : !record ? (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-5 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-text)] mx-auto">
                <Clock className="w-4 h-4" />
              </div>
              <p className="text-sm font-bold text-[var(--text-main)]">
                Lisans ve transfer kaydı güncelleniyor
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-muted)] max-w-sm mx-auto">
                Bu isimle eşleşen güncel lisans kaydı henüz alınamadı.
              </p>
            </div>
          ) : (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Geçmiş Transfer &amp; Lisans Hareketleri
                </p>
                <span className="font-mono text-[11px] font-bold text-[var(--accent-text)] tabular-nums">
                  {chronologicalTransfers.length} kayıt
                </span>
              </div>

              {chronologicalTransfers.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                  Kayıtlı transfer hareketi bulunmuyor.
                </p>
              ) : (
                <div className="space-y-2">
                  {chronologicalTransfers.map((tr, idx) => {
                    const fromLogo = tr.fromClub ? findKtffTeamLogo(tr.fromClub) : undefined;
                    const toLogo = tr.toClub ? findKtffTeamLogo(tr.toClub) : undefined;
                    return (
                      <div
                        key={`${tr.season}-${tr.fromClub}-${tr.toClub}-${idx}`}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--accent-text)] tabular-nums">
                            {tr.season || '—'}
                            {tr.date ? ` · ${tr.date}` : ''}
                          </span>
                          {tr.type && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10.5px] font-bold">
                              {tr.type}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-main)] min-w-0">
                          {tr.fromClub ? (
                            <>
                              <span className="inline-flex items-center gap-1.5 min-w-0 text-[var(--text-muted)]">
                                {fromLogo && (
                                  <TeamLogo
                                    src={fromLogo}
                                    alt={tr.fromClub}
                                    imgClassName="w-4 h-4 rounded-full object-contain bg-white p-0.5 border border-[var(--border-subtle)] shrink-0"
                                    shieldClassName="w-3.5 h-3.5 shrink-0"
                                  />
                                )}
                                <span className="truncate">{tr.fromClub}</span>
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                {toLogo && (
                                  <TeamLogo
                                    src={toLogo}
                                    alt={tr.toClub}
                                    imgClassName="w-4 h-4 rounded-full object-contain bg-white p-0.5 border border-[var(--border-subtle)] shrink-0"
                                    shieldClassName="w-3.5 h-3.5 shrink-0"
                                  />
                                )}
                                <span className="truncate">{tr.toClub || '—'}</span>
                              </span>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {toLogo && (
                                <TeamLogo
                                  src={toLogo}
                                  alt={tr.toClub}
                                  imgClassName="w-4 h-4 rounded-full object-contain bg-white p-0.5 border border-[var(--border-subtle)] shrink-0"
                                  shieldClassName="w-3.5 h-3.5 shrink-0"
                                />
                              )}
                              <span className="truncate">{tr.toClub || '—'}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-category-bar)] border-t border-[var(--border-subtle)] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
