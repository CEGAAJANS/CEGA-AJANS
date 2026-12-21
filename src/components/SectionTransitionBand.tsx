import React from 'react';

interface SectionTransitionBandProps {
  direction?: 'to-slate' | 'to-dark';
  topSurface?: 'dark' | 'slate';
}

export const SectionTransitionBand: React.FC<SectionTransitionBandProps> = () => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1" aria-hidden="true">
      <div className="h-px w-full bg-[var(--border-subtle)]/70" />
    </div>
  );
};
