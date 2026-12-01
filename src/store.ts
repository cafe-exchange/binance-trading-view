import { createEffect, createRoot, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import { INTERVALS } from '@/format';
import { applyTheme, type ThemeId, type UpDown } from '@/theme';
import type { BookRow, Interval, Market, MarkInfo, Status, SymbolInfo, Ticker, Trade } from '@/types';

export interface IndicatorSettings {
  ma: { on: boolean; periods: number[] };
  ema: { on: boolean; periods: number[] };
  boll: { on: boolean; period: number; mult: number };
  vol: { on: boolean; maPeriod: number };
  macd: { on: boolean; fast: number; slow: number; signal: number };
  rsi: { on: boolean; period: number };
}

export type DrawingTool = 'cursor' | 'trend' | 'ray' | 'hline' | 'vline' | 'rect' | 'fib' | 'measure';

export interface Settings {
  market: Market;
  symbol: string;
  interval: Interval;
  view: 'candles' | 'depth';
  heatmap: boolean;
  /** Price ladder (DOM) docked to the right of the chart. */
  ladder: boolean;
  indicators: IndicatorSettings;
  bookMode: 'both' | 'bids' | 'asks';
  /** Book grouping as a multiple of the symbol's tick size. */
  bookGroup: number;
  favorites: string[];
  theme: ThemeId;
  upDown: UpDown;
}

const SETTINGS_KEY = 'tv:settings:v1';

const defaults: Settings = {
  market: 'futures',
  symbol: 'BNBUSDT',
  interval: '1m',
  view: 'candles',
  heatmap: true,
  ladder: true,
  indicators: {
    ma: { on: true, periods: [7, 25, 99] },
    ema: { on: false, periods: [12, 26] },
    boll: { on: false, period: 20, mult: 2 },
    vol: { on: true, maPeriod: 20 },
    macd: { on: false, fast: 12, slow: 26, signal: 9 },
    rsi: { on: false, period: 14 },
  },
  bookMode: 'both',
  bookGroup: 1,
  favorites: ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT'],
  theme: 'lime',
  upDown: 'green-up',
};

function loadSettings(): Settings {
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
  } catch {
    /* ignore corrupt storage */
  }
  const s: Settings = {
    ...defaults,
    ...saved,
    indicators: { ...defaults.indicators, ...(saved.indicators ?? {}) },
  };
  // The URL hash (#futures/BNBUSDT/1m) wins so links can be shared.
  const [m, sym, iv] = location.hash.replace(/^#\/?/, '').split('/');
  if (m === 'spot' || m === 'futures') s.market = m;
  if (sym && /^[A-Z0-9]{2,20}$/i.test(sym)) s.symbol = sym.toUpperCase();
  if (iv && (INTERVALS as string[]).includes(iv)) s.interval = iv as Interval;
  return s;
}

export const [settings, setSettings] = createStore<Settings>(loadSettings());

export const [tool, setTool] = createSignal<DrawingTool>('cursor');

export interface LiveState {
  status: Status;
  error: string | null;
  info: SymbolInfo | null;
  ticker: Ticker | null;
  mark: MarkInfo | null;
  openInterest: number | null;
  latency: number | null;
  host: string;
  lastPrice: number | null;
  lastDir: 1 | -1 | 0;
}

export const [live, setLive] = createStore<LiveState>({
  status: 'connecting',
  error: null,
  info: null,
  ticker: null,
  mark: null,
  openInterest: null,
  latency: null,
  host: '',
  lastPrice: null,
  lastDir: 0,
});

export interface BookView {
  asks: BookRow[];
  bids: BookRow[];
  maxCum: number;
  spread: number;
}

export const [bookView, setBookView] = createSignal<BookView>({ asks: [], bids: [], maxCum: 0, spread: 0 });

export interface LadderLevel {
  price: number;
  qty: number;
}
/** Raw tick levels nearest the touch for the in-chart price ladder; asks ascending, bids descending. */
export const [ladderView, setLadderView] = createSignal<{ asks: LadderLevel[]; bids: LadderLevel[] }>({ asks: [], bids: [] });
export const [trades, setTrades] = createSignal<Trade[]>([]);

/** A one-second clock for countdowns. */
export const [now, setNow] = createSignal(Date.now());
setInterval(() => setNow(Date.now()), 1000);

createRoot(() => {
  // Runs synchronously on creation, so the first paint already has the saved colours.
  createEffect(() => applyTheme(settings.theme, settings.upDown));
  createEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  });
  createEffect(() => {
    const h = `#${settings.market}/${settings.symbol}/${settings.interval}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  });
});

export function selectSymbol(symbol: string, market: Market = settings.market): void {
  setSettings({ symbol: symbol.toUpperCase(), market, bookGroup: 1 });
}

export function toggleFavorite(symbol: string): void {
  setSettings('favorites', (f) => (f.includes(symbol) ? f.filter((s) => s !== symbol) : [...f, symbol]));
}
