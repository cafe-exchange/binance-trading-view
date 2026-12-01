export type ThemeId = 'lime' | 'binance' | 'binance-cvd';
/** Which way the up/down colours point, like Binance's "Green Up / Red Down" preference. */
export type UpDown = 'green-up' | 'red-up';

interface Palette {
  bg: string;
  frame: string;
  panel: string;
  /** Popovers and sheets. */
  pop: string;
  /** Inputs, pills and buttons sitting on a panel. */
  field: string;
  hover: string;
  line: string;
  line2: string;
  text: string;
  muted: string;
  dim: string;
  accent: string;
  accentInk: string;
  /** The "positive" colour; swapped with `neg` when red-up is chosen. */
  pos: string;
  neg: string;
}

export const THEMES: Record<ThemeId, { label: string; palette: Palette }> = {
  lime: {
    label: 'Lime',
    palette: {
      bg: '#080808',
      frame: '#0a0a0a',
      panel: '#0f0f0f',
      pop: '#121212',
      field: '#0e0e0e',
      hover: '#1a1a1a',
      line: '#1f1f1f',
      line2: '#2b2b2b',
      text: '#ececec',
      muted: '#9a9a9a',
      dim: '#5e5e5e',
      accent: '#78ef29',
      accentInk: '#0b1400',
      pos: '#78ef29',
      neg: '#e2e2e2',
    },
  },
  binance: {
    label: 'Binance',
    palette: {
      bg: '#0b0e11',
      frame: '#0b0e11',
      panel: '#181a20',
      pop: '#1e2329',
      field: '#1e2329',
      hover: '#2b3139',
      line: '#252930',
      line2: '#2b3139',
      text: '#eaecef',
      muted: '#848e9c',
      dim: '#5e6673',
      accent: '#f0b90b',
      accentInk: '#181a20',
      pos: '#0ecb81',
      neg: '#f6465d',
    },
  },
  'binance-cvd': {
    label: 'Colour-blind',
    palette: {
      bg: '#0b0e11',
      frame: '#0b0e11',
      panel: '#181a20',
      pop: '#1e2329',
      field: '#1e2329',
      hover: '#2b3139',
      line: '#252930',
      line2: '#2b3139',
      text: '#eaecef',
      muted: '#848e9c',
      dim: '#5e6673',
      accent: '#f0b90b',
      accentInk: '#181a20',
      pos: '#3d8bff',
      neg: '#f0883e',
    },
  },
};

type Colors = Omit<Palette, 'pos' | 'neg'> & { up: string; down: string; series: readonly string[] };

/** Live colours. Mutated in place by applyTheme so canvas code always reads the current theme. */
export const C: Colors = {
  ...THEMES.lime.palette,
  up: THEMES.lime.palette.pos,
  down: THEMES.lime.palette.neg,
  /** Indicator line palette, in the order periods are listed. */
  series: ['#f5c451', '#d68cf5', '#5ec8f0', '#f08a5e', '#7ee0b8'],
};

const CSS_VARS: Record<string, keyof Colors> = {
  '--bg': 'bg',
  '--frame': 'frame',
  '--panel': 'panel',
  '--pop': 'pop',
  '--field': 'field',
  '--hover': 'hover',
  '--line': 'line',
  '--line-2': 'line2',
  '--text': 'text',
  '--muted': 'muted',
  '--dim': 'dim',
  '--accent': 'accent',
  '--accent-ink': 'accentInk',
  '--up': 'up',
  '--down': 'down',
};

export function applyTheme(id: ThemeId, dir: UpDown): void {
  const { pos, neg, ...rest } = (THEMES[id] ?? THEMES.lime).palette;
  Object.assign(C, rest, dir === 'red-up' ? { up: neg, down: pos } : { up: pos, down: neg });
  const root = document.documentElement.style;
  for (const [v, k] of Object.entries(CSS_VARS)) root.setProperty(v, C[k] as string);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', C.bg);
}

export const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
