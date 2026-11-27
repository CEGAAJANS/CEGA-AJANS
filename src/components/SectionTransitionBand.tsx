import React, { useId } from 'react';

interface SectionTransitionBandProps {
  direction: 'to-slate' | 'to-dark';
  topSurface?: 'dark' | 'slate';
}

export const SectionTransitionBand: React.FC<SectionTransitionBandProps> = ({
  direction,
  topSurface,
}) => {
  const rawId = useId();
  const gradId = `a3-rim-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const resolvedTop = topSurface ?? (direction === 'to-slate' ? 'dark' : 'slate');
  const topBgClass =
    resolvedTop === 'dark'
      ? 'l4-surface-primary dark:bg-[#050505]'
      : 'l4-surface-secondary dark:bg-[#0B0E16]';

  const bottomFillClass =
    direction === 'to-slate'
      ? 'fill-[#F5EFE4] dark:fill-[#0B0E16]'
      : 'fill-[#FDFBF7] dark:fill-[#050505]';

  return (
    <div
      className={`relative w-full overflow-hidden select-none ${topBgClass}`}
      aria-hidden="true"
    >
      {/* A3 Gently Curved Horizon Rim Stepping Into Next Surface Tone */}
      <div className="relative w-full leading-none pt-1">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-5 opacity-45 dark:opacity-55"
          style={{
            background:
              'radial-gradient(50% 100% at 50% 100%, rgba(242,183,5,0.16), transparent 72%)',
          }}
        />
        <svg
          viewBox="0 0 1440 32"
          preserveAspectRatio="none"
          className="w-full h-5 sm:h-7 block"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#94a3b8" stopOpacity="0" />
              <stop offset="22%" stopColor="#94a3b8" stopOpacity="0.32" />
              <stop offset="50%" stopColor="#f2b705" stopOpacity="0.72" />
              <stop offset="78%" stopColor="#94a3b8" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#94a3b8" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0,30 Q720,2 1440,30 L1440,32 L0,32 Z" className={bottomFillClass} />
          <path
            d="M0,30 Q720,2 1440,30"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="1.35"
          />
        </svg>
      </div>
    </div>
  );
};
