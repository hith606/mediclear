import React, { useId } from 'react';

/**
 * Rounded royal-blue shield icon mark matching the MediCare brand identity.
 */
export const MediCareIcon = ({ size = 40, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `mc-bg-${uid}`;
  const shieldId = `mc-sh-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`flex-shrink-0 drop-shadow-sm ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2b6ef5" />
          <stop offset="100%" stopColor="#1449d6" />
        </linearGradient>
        <linearGradient id={shieldId} x1="20" y1="16" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <path
        d="M32 12L49 18.2V31.4C49 41.9 41.7 49.5 32 52.8C22.3 49.5 15 41.9 15 31.4V18.2L32 12Z"
        fill={`url(#${shieldId})`}
        stroke="#dbeafe"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M32 16.5L44.8 21.2V31.2C44.8 39.2 39.3 45.1 32 47.9C24.7 45.1 19.2 39.2 19.2 31.2V21.2L32 16.5Z"
        stroke="#bfdbfe"
        strokeOpacity="0.7"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M25.5 32.3L29.9 36.7L38.8 27.6"
        stroke="#ffffff"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/**
 * Full MediCare brand lockup: shield icon + "Medi" (navy) "Care" (royal blue) wordmark.
 */
const MediCareLogo = ({
  size = 'md',
  subtitle = 'SUPPLY INTEGRITY',
  showSubtitle = true,
  className = '',
}) => {
  const iconSize = size === 'sm' ? 32 : size === 'lg' ? 46 : 38;
  const titleSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <MediCareIcon size={iconSize} />
      <div className="leading-none">
        <div className={`${titleSize} font-extrabold font-sans tracking-tight leading-none`}>
          <span className="text-slate-900">Medi</span>
          <span className="text-blue-600">Care</span>
        </div>
        {showSubtitle && subtitle && (
          <span className="text-[10px] font-sans uppercase tracking-[0.16em] font-semibold block mt-1 text-slate-600">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};

export default MediCareLogo;
