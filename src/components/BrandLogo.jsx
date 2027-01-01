import React from 'react';

export default function BrandLogo({ className = '', markSize = 34, compact = false }) {
  return (
    <span className={`brand-lockup ${className}`.trim()}>
      <svg
        className="brand-symbol"
        width={markSize}
        height={markSize}
        viewBox="0 0 40 40"
        aria-hidden="true"
      >
        <rect x="1" y="1" width="38" height="38" rx="12" fill="var(--color-emerald)" />
        <path
          d="M10 26.5V20m7 6.5V14m7 12.5V18"
          fill="none"
          stroke="var(--color-card)"
          strokeLinecap="round"
          strokeWidth="3"
        />
        <circle cx="29" cy="27" r="5.25" fill="var(--color-sage)" />
        <circle cx="29" cy="27" r="2" fill="var(--color-card)" />
      </svg>
      {!compact && (
        <span className="brand-wordmark">
          DataLens<span>AI</span>
        </span>
      )}
    </span>
  );
}
