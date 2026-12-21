import React from 'react';

interface SectionTransitionBandProps {
  direction?: 'to-slate' | 'to-dark';
  topSurface?: 'dark' | 'slate';
}

export const SectionTransitionBand: React.FC<SectionTransitionBandProps> = () => {
  return (
    <div className="site-container py-1" aria-hidden="true">
      <div className="h-px w-full bg-[var(--border-subtle)]/70" />
    </div>
  );
};
