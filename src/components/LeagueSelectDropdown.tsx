import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Trophy } from 'lucide-react';
import { getKtffLeagueLogoUrl, KTFF_FEDERATION_LOGO_URL } from '../lib/ktffLeagueLogos';

export interface LeagueDropdownOption {
  slug: string;
  name: string;
  count?: number;
}

export const LeagueLogoBadge: React.FC<{
  slug?: string;
  name?: string;
  sizeClassName?: string;
}> = React.memo(({ slug, name, sizeClassName = 'w-7 h-7' }) => {
  const primarySrc = useMemo(() => getKtffLeagueLogoUrl(slug, name), [slug, name]);
  const [fallbackStep, setFallbackStep] = useState(0);

  useEffect(() => {
    setFallbackStep(0);
  }, [primarySrc]);

  const activeSrc =
    fallbackStep === 0
      ? primarySrc
      : fallbackStep === 1 && primarySrc !== KTFF_FEDERATION_LOGO_URL
        ? KTFF_FEDERATION_LOGO_URL
        : '';

  return (
    <span
      className={`${sizeClassName} rounded-lg bg-white border border-zinc-200 dark:border-zinc-700 p-0.5 inline-flex items-center justify-center shrink-0 overflow-hidden shadow-xs`}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={name || 'KTFF'}
          loading="lazy"
          decoding="async"
          onError={() => setFallbackStep((prev) => prev + 1)}
          className="w-full h-full object-contain"
        />
      ) : (
        <Trophy className="w-3.5 h-3.5 text-zinc-500" />
      )}
    </span>
  );
});

interface LeagueSelectDropdownProps {
  value: string;
  options: LeagueDropdownOption[];
  onChange: (slug: string) => void;
  ariaLabel: string;
  accent?: 'amber' | 'red';
  includeAllOption?: boolean;
  allOptionLabel?: string;
  allCount?: number;
  allFirst?: boolean;
  className?: string;
}

export const LeagueSelectDropdown: React.FC<LeagueSelectDropdownProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  accent = 'amber',
  includeAllOption = false,
  allOptionLabel = 'Tüm Ligler',
  allCount,
  allFirst = true,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const allItems = useMemo<LeagueDropdownOption[]>(() => {
    if (!includeAllOption) return options;
    const allItem: LeagueDropdownOption = {
      slug: 'all',
      name: allOptionLabel,
      count: allCount,
    };
    return allFirst ? [allItem, ...options] : [...options, allItem];
  }, [includeAllOption, options, allOptionLabel, allCount, allFirst]);

  const activeItem = useMemo(
    () => allItems.find((item) => item.slug === value) || allItems[0],
    [allItems, value]
  );

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const ringBorderCls =
    accent === 'red'
      ? open
        ? 'border-red-500/70 ring-2 ring-red-500/15'
        : 'border-[var(--border-subtle)] hover:border-red-500/50'
      : open
        ? 'border-[var(--accent)]/70 ring-2 ring-[var(--accent)]/15'
        : 'border-[var(--border-subtle)] hover:border-[var(--accent)]/55';

  const selectedRowCls =
    accent === 'red'
      ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40 font-bold'
      : 'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent font-bold';

  const checkCls = accent === 'red' ? 'text-red-600 dark:text-red-300' : 'text-[var(--accent)]';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-h-[44px] px-[14px] py-[8px] rounded-xl border bg-[var(--bg-surface)] flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer focus:outline-none ${ringBorderCls}`}
      >
        <span className="flex items-center gap-2.5 min-w-0 flex-1">
          <LeagueLogoBadge
            slug={activeItem?.slug}
            name={activeItem?.name}
            sizeClassName="w-7 h-7"
          />
          <span className="font-display text-[13px] sm:text-sm font-bold text-[var(--text-main)] truncate">
            {activeItem?.name || allOptionLabel}
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {typeof activeItem?.count === 'number' && activeItem.count > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-category-bar)] font-mono text-[11px] font-bold tabular-nums text-[var(--text-main)]">
              {activeItem.count}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[var(--text-muted)] transition-transform duration-150 ${
              open ? 'rotate-180 text-[var(--text-main)]' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 sm:min-w-[295px] mt-1.5 z-50 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl p-2 max-h-[min(360px,62vh)] overflow-y-auto overscroll-contain flex flex-col gap-[10px]"
        >
          {allItems.map((item) => {
            const isSelected = item.slug === activeItem?.slug;
            return (
              <button
                key={item.slug}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(item.slug);
                  setOpen(false);
                }}
                className={`w-full min-h-[42px] px-[14px] py-[8px] rounded-lg border flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? selectedRowCls
                    : 'bg-transparent border-transparent text-[var(--text-main)] hover:bg-[var(--bg-category-bar)] font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 flex-1">
                  <LeagueLogoBadge
                    slug={item.slug}
                    name={item.name}
                    sizeClassName="w-7 h-7"
                  />
                  <span className="text-[13px] leading-snug truncate">{item.name}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {typeof item.count === 'number' && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isSelected
                          ? 'opacity-90'
                          : 'text-zinc-400 dark:text-zinc-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                  {isSelected && <Check className={`w-3.5 h-3.5 ${checkCls}`} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface CompactSelectOption {
  value: string;
  label: string;
}

export const CompactSelectDropdown: React.FC<{
  value: string;
  options: CompactSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
}> = ({ value, options, onChange, ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const active = useMemo(
    () => options.find((o) => o.value === value) || options[0],
    [options, value]
  );

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((prev) => !prev)}
        className={`min-h-[40px] px-[14px] py-[8px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-all focus:outline-none ${
          open
            ? 'border-[var(--accent)]/70 ring-2 ring-[var(--accent)]/15 bg-[var(--bg-surface)] text-[var(--text-main)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)]/55'
        }`}
      >
        <span>{active?.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--accent)]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-1/2 -translate-x-1/2 mt-1.5 min-w-[148px] z-50 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl p-1.5 max-h-[260px] overflow-y-auto overscroll-contain flex flex-col gap-[10px]"
        >
          {options.map((opt) => {
            const isSelected = opt.value === active?.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full min-h-[36px] px-[14px] py-[8px] rounded-lg text-xs flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                    : 'bg-transparent text-[var(--text-main)] hover:bg-[var(--bg-category-bar)] font-medium'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3 h-3 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
