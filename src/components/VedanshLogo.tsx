import React from 'react';

interface VedanshLogoProps {
  size?: number;
  withWordmark?: boolean;
  className?: string;
}

/**
 * Original minimal geometric brand mark for Vedansh.
 * Combines a crisp letter V frame with a centered documentary audio waveform bar.
 */
export function VedanshLogo({ size = 28, withWordmark = false, className = '' }: VedanshLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Minimal frame backdrop */}
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="7"
          fill="currentColor"
          fillOpacity="0.06"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1.2"
        />
        {/* Clean geometric V */}
        <path
          d="M7.5 9.5L14.2 23.2H17.8L24.5 9.5H20.8L16 19.6L11.2 9.5H7.5Z"
          fill="currentColor"
        />
        {/* Centered waveform pulse accent */}
        <rect x="14.7" y="8.5" width="2.6" height="6.8" rx="1.3" fill="#e06834" />
      </svg>

      {withWordmark && (
        <span className="font-display text-[19px] font-bold tracking-[-0.02em] leading-none text-current whitespace-nowrap shrink-0">
          Vedansh
        </span>
      )}
    </span>
  );
}
