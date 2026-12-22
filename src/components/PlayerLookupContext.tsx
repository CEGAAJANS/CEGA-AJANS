import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  fetchKtffPlayerLive,
  findKtffPlayerRecord,
  peekCachedKtffPlayerLive,
  splitTextWithMatchedPlayers,
  useKtffPlayers,
  type KtffPlayerRecord,
  type PlayerCardSelection,
} from '../utils/ktffPlayers';
import { PlayerLicenseModal } from './PlayerLicenseModal';

interface KtffPlayersContextValue {
  players: KtffPlayerRecord[];
  openPlayerCard: (playerName: string, clubHint?: string) => void;
  openPlayerRecord: (record: KtffPlayerRecord) => void;
}

const KtffPlayersContext = createContext<KtffPlayersContextValue>({
  players: [],
  openPlayerCard: () => {},
  openPlayerRecord: () => {},
});

export const KtffPlayersProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const players = useKtffPlayers();
  const [selection, setSelection] = useState<PlayerCardSelection | null>(null);
  const requestSeqRef = useRef(0);

  const openPlayerCard = useCallback(
    (playerName: string, clubHint?: string) => {
      const cleaned = playerName.trim();
      if (!cleaned) return;
      const cleanClub = clubHint?.trim() || undefined;
      const staticRecord = findKtffPlayerRecord(players, cleaned);
      const cachedLive = peekCachedKtffPlayerLive(cleaned, cleanClub);
      const initialRecord = cachedLive || staticRecord || null;

      if (initialRecord && initialRecord.photoUrl && initialRecord.licenseNo) {
        setSelection({
          playerName: cleaned,
          clubHint: cleanClub,
          record: initialRecord,
          loading: false,
        });
        return;
      }

      const seq = ++requestSeqRef.current;
      setSelection({
        playerName: cleaned,
        clubHint: cleanClub,
        record: initialRecord,
        loading: true,
      });

      void fetchKtffPlayerLive(cleaned, cleanClub).then((liveRecord) => {
        if (requestSeqRef.current !== seq) return;
        setSelection((prev) => {
          if (!prev) return prev;
          const merged = liveRecord
            ? {
                ...prev.record,
                ...liveRecord,
                photoUrl: liveRecord.photoUrl || prev.record?.photoUrl,
              }
            : prev.record;
          return {
            playerName: cleaned,
            clubHint: cleanClub,
            record: merged,
            loading: false,
          };
        });
      });
    },
    [players]
  );

  const openPlayerRecord = useCallback((record: KtffPlayerRecord) => {
    const seq = ++requestSeqRef.current;
    if (record.photoUrl && record.licenseNo) {
      setSelection({
        playerName: record.fullName,
        clubHint: record.currentClub || undefined,
        record,
        loading: false,
      });
      return;
    }

    setSelection({
      playerName: record.fullName,
      clubHint: record.currentClub || undefined,
      record,
      loading: true,
    });

    void fetchKtffPlayerLive(record.fullName, record.currentClub || undefined).then((liveRecord) => {
      if (requestSeqRef.current !== seq) return;
      setSelection((prev) => {
        if (!prev) return prev;
        const merged = liveRecord
          ? {
              ...prev.record,
              ...liveRecord,
              photoUrl: liveRecord.photoUrl || prev.record?.photoUrl,
            }
          : prev.record;
        return {
          ...prev,
          record: merged,
          loading: false,
        };
      });
    });
  }, []);

  const handleClose = useCallback(() => {
    requestSeqRef.current += 1;
    setSelection(null);
  }, []);

  const value = useMemo(
    () => ({ players, openPlayerCard, openPlayerRecord }),
    [players, openPlayerCard, openPlayerRecord]
  );

  return (
    <KtffPlayersContext.Provider value={value}>
      {children}
      <PlayerLicenseModal selection={selection} onClose={handleClose} />
    </KtffPlayersContext.Provider>
  );
};

export function useKtffPlayersContext(): KtffPlayersContextValue {
  return useContext(KtffPlayersContext);
}

/**
 * Renders text where any player names matching /data/ktff-players.json
 * become interactive buttons opening the PlayerLicenseModal.
 */
export const PlayerLinkedText: React.FC<{
  text: string;
  clubHint?: string;
}> = ({ text, clubHint }) => {
  const { players, openPlayerCard } = useKtffPlayersContext();

  const segments = useMemo(
    () => splitTextWithMatchedPlayers(text, players),
    [text, players]
  );

  if (segments.length === 1 && segments[0].type === 'text') {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((seg, idx) =>
        seg.type === 'player' ? (
          <button
            key={`pl-${idx}-${seg.record.id}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openPlayerCard(seg.record.fullName, clubHint || seg.record.currentClub);
            }}
            title="Oyuncu Lisans & Transfer Kartını Aç"
            className="inline font-semibold text-[var(--accent-text)] underline decoration-[var(--accent)]/60 underline-offset-2 hover:decoration-[var(--accent)] cursor-pointer"
          >
            {seg.text}
          </button>
        ) : (
          <React.Fragment key={`tx-${idx}`}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
};
