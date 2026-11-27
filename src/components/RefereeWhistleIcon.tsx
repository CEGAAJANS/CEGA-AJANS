import React from 'react';

interface RefereeWhistleIconProps {
  className?: string;
}

/**
 * 3D isometric golden referee whistle matching user reference style.
 */
export const RefereeWhistleIcon: React.FC<RefereeWhistleIconProps> = ({
  className = 'w-4 h-4',
}) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      {/* Cylindrical pea drum (right side) */}
      <path
        d="M11.6 9.8C13.9 7.8 17.8 8.3 20.1 10.7C22.2 12.9 22 16.5 19.7 18.4C17.4 20.3 13.7 19.7 11.7 17.2Z"
        fill="#D99B26"
      />
      {/* Drum outer rim highlight */}
      <ellipse
        cx="16.4"
        cy="14.2"
        rx="4.4"
        ry="4.5"
        fill="#EAB844"
        stroke="#B67C16"
        strokeWidth="0.6"
      />
      {/* Circular whistle tone chamber hole */}
      <ellipse cx="16.5" cy="14.3" rx="1.95" ry="2.1" fill="#8C590A" />

      {/* Underside barrel shadow */}
      <path d="M2 15.6L7.4 19.3L12.6 15.1L7.3 11.4Z" fill="#B57B14" />

      {/* Top angled mouthpiece plane */}
      <path
        d="M2.2 14.3L11.8 6.4C13.3 5.2 15.5 5.4 17.4 6.8L19.6 8.5L11.6 14.6L7.2 18.2Z"
        fill="#F5CA5C"
        stroke="#B67C16"
        strokeWidth="0.55"
        strokeLinejoin="round"
      />

      {/* Rectangular sound slot notch on top surface */}
      <polygon points="8.6,10.2 12.2,7.3 14.7,9 11.1,11.9" fill="#8C590A" />

      {/* Front-left blow slit face */}
      <polygon
        points="2,14.3 7.2,18.2 7.2,19.4 2,15.6"
        fill="#D49522"
        stroke="#9A640D"
        strokeWidth="0.45"
        strokeLinejoin="round"
      />
      <line x1="3.1" y1="15.3" x2="6.1" y2="17.6" stroke="#7A4C06" strokeWidth="0.95" strokeLinecap="round" />
    </svg>
  );
};
