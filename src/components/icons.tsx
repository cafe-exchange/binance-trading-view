import type { JSX } from 'solid-js';

const Svg = (p: { children: JSX.Element; size?: number }) => (
  <svg
    width={p.size ?? 18}
    height={p.size ?? 18}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {p.children}
  </svg>
);

export const Icon = {
  logo: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="2" width="9" height="9" rx="2" fill="#78ef29" />
      <rect x="13" y="2" width="9" height="9" rx="2" fill="#e8e8e8" opacity="0.9" />
      <rect x="2" y="13" width="9" height="9" rx="2" fill="#e8e8e8" opacity="0.5" />
      <rect x="13" y="13" width="9" height="9" rx="2" fill="#78ef29" opacity="0.55" />
    </svg>
  ),
  palette: () => (
    <Svg>
      <path d="M12 3a9 9 0 100 18c1.1 0 1.6-.9 1.2-1.8l-.4-.9c-.4-.9.2-1.8 1.2-1.8H17a4 4 0 004-4c0-5-4-9.5-9-9.5z" />
      <circle cx="7.5" cy="11" r="1.2" />
      <circle cx="10" cy="7" r="1.2" />
      <circle cx="15" cy="7.5" r="1.2" />
    </Svg>
  ),
  close: () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>,
  cursor: () => <Svg><path d="M5 3l14 8-6 2-2 6z" /></Svg>,
  trend: () => <Svg><path d="M4 19L20 5" /><circle cx="4" cy="19" r="1.8" /><circle cx="20" cy="5" r="1.8" /></Svg>,
  ray: () => <Svg><path d="M4 18L21 6" /><circle cx="4" cy="18" r="1.8" /><path d="M17 6h4v4" /></Svg>,
  hline: () => <Svg><path d="M3 12h18" /><circle cx="12" cy="12" r="1.8" /></Svg>,
  vline: () => <Svg><path d="M12 3v18" /><circle cx="12" cy="12" r="1.8" /></Svg>,
  rect: () => <Svg><rect x="4" y="6" width="16" height="12" rx="1" /></Svg>,
  fib: () => <Svg><path d="M3 5h18M3 9.5h18M3 13h18M3 19h18" /></Svg>,
  measure: () => <Svg><path d="M4 20V8M4 20h12" /><path d="M8 16l10-10M14 6h4v4" /></Svg>,
  trash: () => <Svg><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>,
  reset: () => <Svg><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" /></Svg>,
  expand: () => <Svg><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Svg>,
  collapse: () => <Svg><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></Svg>,
  star: (p: { on: boolean }) => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill={p.on ? '#f5c451' : 'none'} stroke={p.on ? '#f5c451' : 'currentColor'} stroke-width="1.8" aria-hidden="true">
      <path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4 6.5 20.3l1-6.2L3 9.7l6.2-.9z" />
    </svg>
  ),
  search: () => <Svg size={16}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Svg>,
  chevron: () => <Svg size={14}><path d="M6 9l6 6 6-6" /></Svg>,
  bookBoth: () => (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="1" width="6" height="6.5" rx="1" fill="#d6d6d6" opacity=".7" />
      <rect x="1" y="8.5" width="6" height="6.5" rx="1" fill="#78ef29" />
      <rect x="9" y="1" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="5" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="9" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="13" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
    </svg>
  ),
  bookBids: () => (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="1" width="6" height="14" rx="1" fill="#78ef29" />
      <rect x="9" y="1" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="5" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="9" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="13" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
    </svg>
  ),
  bookAsks: () => (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="1" width="6" height="14" rx="1" fill="#d6d6d6" opacity=".7" />
      <rect x="9" y="1" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="5" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="9" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
      <rect x="9" y="13" width="6" height="2" rx="1" fill="currentColor" opacity=".5" />
    </svg>
  ),
};
