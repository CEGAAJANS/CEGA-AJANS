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
}> = React.memo(({ slug, name, sizeClassName = 'w-6 h-6' }) => {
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
      className={`${sizeClassName} rounded-lg bg-white border border-stone-200/90 dark:border-white/15 p-0.5 inline-flex items-center justify-center shrink-0 overflow-hidden shadow-2xs`}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={name || 'KTFF'}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFallbackStep((prev) => prev + 1)}
          className="w-full h-full object-contain"
        />
      ) : (
        <Trophy className="w-3.5 h-3.5 text-amber-500" />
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
        ? 'border-red-500 ring-2 ring-red-500/20'
        : 'border-stone-200 dark:border-white/[0.11] hover:border-red-500/60'
      : open
        ? 'border-amber-400 ring-2 ring-amber-400/20'
        : 'border-stone-200 dark:border-white/[0.11] hover:border-amber-400/65';

  const selectedRowCls =
    accent === 'red'
      ? 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/35 font-semibold'
      : 'bg-amber-400/16 text-amber-800 dark:text-amber-300 border-amber-400/40 font-semibold';

  const checkCls =
    accent === 'red'
      ? 'text-red-600 dark:text-red-400'
      : 'text-amber-600 dark:text-amber-400';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-stone-50/90 dark:bg-[#131722] flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer focus:outline-none ${ringBorderCls}`}
      >
        <span className="flex items-center gap-2.5 min-w-0 flex-1">
          <LeagueLogoBadge
            slug={activeItem?.slug}
            name={activeItem?.name}
            sizeClassName="w-6 h-6"
          />
          <span className="font-display text-[13px] sm:text-sm font-semibold text-zinc-950 dark:text-white truncate">
            {activeItem?.name || allOptionLabel}
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {typeof activeItem?.count === 'number' && activeItem.count > 0 && (
            <span className="font-mono text-[11px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
              {activeItem.count}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-zinc-400 transition-transform duration-150 ${
              open ? 'rotate-180 text-zinc-700 dark:text-zinc-200' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 sm:min-w-[295px] mt-1.5 z-50 rounded-2xl border border-stone-200 dark:border-white/[0.12] bg-white dark:bg-[#111521] shadow-[0_18px_46px_-12px_rgba(0,0,0,0.22)] dark:shadow-[0_24px_56px_-10px_rgba(0,0,0,0.92)] p-1.5 max-h-[min(360px,62vh)] overflow-y-auto overscroll-contain space-y-0.5"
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
                className={`w-full min-h-[42px] px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? selectedRowCls
                    : 'border-transparent text-zinc-800 dark:text-zinc-200 hover:bg-stone-100/90 dark:hover:bg-white/[0.06] font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 flex-1">
                  <LeagueLogoBadge
                    slug={item.slug}
                    name={item.name}
                    sizeClassName="w-6 h-6"
                  />
                  <span className="text-[13px] leading-snug truncate">{item.name}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {typeof item.count === 'number' && (
                    <span className="font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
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
        className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-all focus:outline-none ${
          open
            ? 'border-red-500 ring-2 ring-red-500/20 bg-white dark:bg-[#191C26] text-zinc-950 dark:text-white'
            : 'border-zinc-200 dark:border-white/[0.11] bg-stone-50 dark:bg-[#191C26] text-zinc-950 dark:text-white hover:border-red-500/60'
        }`}
      >
        <span>{active?.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-1/2 -translate-x-1/2 mt-1.5 min-w-[148px] z-50 rounded-xl border border-stone-200 dark:border-white/[0.12] bg-white dark:bg-[#131722] shadow-xl p-1 max-h-[260px] overflow-y-auto overscroll-contain space-y-0.5"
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
                className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-red-500/12 text-red-700 dark:text-red-300 font-bold'
                    : 'text-zinc-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-white/[0.06] font-medium'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3 h-3 text-red-600 dark:text-red-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
