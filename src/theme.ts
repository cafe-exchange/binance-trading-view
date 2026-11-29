export const C = {
  bg: '#050505',
  panel: '#0c0c0c',
  line: '#1f1f1f',
  line2: '#2a2a2a',
  text: '#e8e8e8',
  muted: '#8a8a8a',
  dim: '#5a5a5a',
  accent: '#a3f05a',
  accentInk: '#0b1400',
  up: '#a3f05a',
  down: '#d6d6d6',
  /** Indicator line palette, in the order periods are listed. */
  series: ['#f5c451', '#d68cf5', '#5ec8f0', '#f08a5e', '#7ee0b8'],
} as const;

export const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
