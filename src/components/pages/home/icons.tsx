type IconProps = {
  className?: string;
};

export function FlameIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M13.6 1.7c.5 3.1 2 5 3.6 6.8 1.7 1.9 3.1 3.8 3.1 6.6 0 4.1-3.3 7.2-7.8 7.2-4.8 0-8.3-3.3-8.3-7.7 0-2.5 1.1-4.5 2.5-6.2.8-1 1.8-2.1 2.6-3.2 1.2-1.2 2.2-2.2 4.3-3.5Z" />
      <path d="M12.2 9.3c1.2 1.4 2.7 2.8 3.1 4.5.4 2-1.1 3.8-3.1 3.8-1.9 0-3.3-1.4-3.3-3.2 0-1.2.7-2.2 1.4-3 .6-.7 1.2-1.3 1.9-2.1Z" fill="#ff9fd8" fillOpacity="0.82" />
    </svg>
  );
}

export function YieldIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h16" />
      <path d="M6.5 16v-4" />
      <path d="M11.5 16V8.5" />
      <path d="M16.5 16v-6" />
      <path d="m5 9 5.5-5 3.5 3L19.5 3" />
      <path d="M15.5 3h4v4" />
    </svg>
  );
}

export function TeamIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <circle cx="12" cy="7.2" r="3.4" />
      <circle cx="4.9" cy="9.4" r="2.6" opacity="0.86" />
      <circle cx="19.1" cy="9.4" r="2.6" opacity="0.86" />
      <path d="M5.6 21.5c.7-4.5 3-6.8 6.4-6.8s5.7 2.3 6.4 6.8h-12.8Z" />
      <path d="M1.2 20.5c.5-3 2-4.7 4.2-4.7.7 0 1.4.2 2 .5-1.1 1.1-1.9 2.5-2.3 4.2H1.2Z" opacity="0.86" />
      <path d="M22.8 20.5c-.5-3-2-4.7-4.2-4.7-.7 0-1.4.2-2 .5 1.1 1.1 1.9 2.5 2.3 4.2h3.9Z" opacity="0.86" />
    </svg>
  );
}

export function MegaphoneIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M3.2 9.1c0-1 .8-1.8 1.8-1.8h3.3l8.6-4.5c.8-.4 1.8.1 1.8 1v12.4c0 .9-1 1.4-1.8 1l-8.6-4.5H5c-1 0-1.8-.8-1.8-1.8V9.1Z" />
      <path d="M8.5 13.2 10 19c.2.9 1.2 1.4 2 .9l1.1-.7c.7-.4 1-1.3.7-2l-1.3-4.6-4 0.6Z" opacity="0.88" />
      <path d="M21 8.3c1.2 1.1 1.2 3 0 4.1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ClockIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 8.8V13l3 2" />
      <path d="M9 3h6" />
    </svg>
  );
}

export function BankCardIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 40 32" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="36" height="24" rx="4" fill="rgba(77,42,190,0.48)" />
      <path d="M4 10h32" />
      <path d="M7 21h8" />
      <path d="M26 21h7" />
      <rect x="7" y="13.5" width="6" height="4" rx="1" />
    </svg>
  );
}

export function GemIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 3h10l4 5.5-9 12.5L3 8.5 7 3Z" />
      <path d="M3 8.5h18" />
      <path d="m8 8.5 4 12 4-12" />
      <path d="M7 3l1 5.5M17 3l-1 5.5" />
    </svg>
  );
}

export function ShieldIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2.8 19.5 5.5v6c0 4.8-3 7.8-7.5 9.7-4.5-1.9-7.5-4.9-7.5-9.7v-6L12 2.8Z" />
      <path d="m8.5 11.8 2.3 2.3 4.7-4.8" />
    </svg>
  );
}

export function TrophyIcon({ className = "" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 4h10v5.2a5 5 0 0 1-10 0V4Z" />
      <path d="M7 5.5H4.2a3.2 3.2 0 0 0 3.1 4.5" />
      <path d="M17 5.5h2.8a3.2 3.2 0 0 1-3.1 4.5" />
      <path d="M12 14v3" />
      <path d="M8.5 20h7" />
      <path d="M10 17h4l.7 3H9.3L10 17Z" />
    </svg>
  );
}
