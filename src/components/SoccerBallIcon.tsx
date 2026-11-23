import React, { useId } from 'react';

interface SoccerBallIconProps {
  className?: string;
}

export const SoccerBallIcon: React.FC<SoccerBallIconProps> = ({
  className = 'w-3.5 h-3.5',
}) => {
  const clipId = useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="10.2" />
        </clipPath>
      </defs>

      {/* Pure white classic ball base */}
      <circle cx="12" cy="12" r="10.4" fill="#FFFFFF" />

      <g clipPath={`url(#${clipId})`}>
        {/* Connecting seam lines */}
        <g stroke="#18181B" strokeWidth="1.05" strokeLinecap="round">
          <line x1="12" y1="8.1" x2="12" y2="4.1" />
          <line x1="15.7" y1="10.8" x2="19.5" y2="9.6" />
          <line x1="14.3" y1="15.1" x2="16.7" y2="18.4" />
          <line x1="9.7" y1="15.1" x2="7.3" y2="18.4" />
          <line x1="8.3" y1="10.8" x2="4.5" y2="9.6" />
        </g>

        {/* Center black pentagon */}
        <polygon
          points="12,7.8 16,10.7 14.5,15.4 9.5,15.4 8,10.7"
          fill="#111111"
        />

        {/* 5 classic outer black pentagon patches */}
        <polygon points="8.6,1.2 15.4,1.2 14.9,3.5 12,4.6 9.1,3.5" fill="#111111" />
        <polygon points="21.6,5.5 23.2,11.6 20.9,12.5 19.1,9.7 19.9,6.7" fill="#111111" />
        <polygon points="20.6,17.4 15.4,22.6 14.1,20.5 16.5,18.1 19.3,16.7" fill="#111111" />
        <polygon points="3.4,17.4 8.6,22.6 9.9,20.5 7.5,18.1 4.7,16.7" fill="#111111" />
        <polygon points="2.4,5.5 0.8,11.6 3.1,12.5 4.9,9.7 4.1,6.7" fill="#111111" />
      </g>

      {/* Crisp dark rim for contrast on both light and dark backgrounds */}
      <circle cx="12" cy="12" r="10.4" stroke="#18181B" strokeWidth="1.35" />
    </svg>
  );
};
