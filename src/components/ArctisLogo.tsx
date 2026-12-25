import React from 'react';

interface ArctisLogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Bespoke ArctisOS geometric emblem:
 * Combines the iconic Arch-inspired crystalline peak with a layered storage-array prism
 * in Windows 11 Fluent Sky/Azure tones that stay crisp on both True OLED #000000 and Mica Light.
 */
export const ArctisLogo: React.FC<ArctisLogoProps> = ({
  className = '',
  showWordmark = false,
  size = 'md',
}) => {
  const iconSizes = {
    sm: 'w-5 h-5',
    md: 'w-7 h-7',
    lg: 'w-10 h-10',
  };

  const textSizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-xl',
  };

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSizes[size]} shrink-0`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="arctis-peak-left" x1="6" y1="6" x2="22" y2="35" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60CDFF" />
            <stop offset="100%" stopColor="#0067C0" />
          </linearGradient>
          <linearGradient id="arctis-peak-right" x1="20" y1="5" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#99E3FF" />
            <stop offset="100%" stopColor="#0078D4" />
          </linearGradient>
          <linearGradient id="arctis-core" x1="14" y1="22" x2="26" y2="35" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
        </defs>

        {/* Rounded Fluent squircle container */}
        <rect
          x="1.5"
          y="1.5"
          width="37"
          height="37"
          rx="9.5"
          className="fill-[#0067C0]/10 dark:fill-white/[0.06] stroke-[#0067C0]/25 dark:stroke-white/[0.14]"
          strokeWidth="1.2"
        />

        {/* Left Arch-Facet */}
        <path
          d="M20 6.5L8.5 31.5H14.8L20 19.8V6.5Z"
          fill="url(#arctis-peak-left)"
        />

        {/* Right Arch-Facet */}
        <path
          d="M20 6.5L31.5 31.5H25.2L20 19.8V6.5Z"
          fill="url(#arctis-peak-right)"
        />

        {/* Inner Storage Vault Diamond Core */}
        <path
          d="M20 22.8L24.4 29.2L20 33.2L15.6 29.2L20 22.8Z"
          fill="url(#arctis-core)"
        />

        {/* Crisp specular highlight ridge */}
        <path
          d="M20 6.5V19.8"
          stroke="white"
          strokeOpacity="0.45"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </svg>

      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap ${textSizes[size]}`}
        >
          Arctis<span className="text-[#0067C0] dark:text-[#4CC2FF]">OS</span>
        </span>
      )}
    </span>
  );
};
