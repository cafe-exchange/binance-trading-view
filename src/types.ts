export type Market = 'spot' | 'futures';

export type Interval =
  | '1m' | '3m' | '5m' | '15m' | '30m'
  | '1h' | '2h' | '4h' | '6h' | '12h'
  | '1d' | '1w';

export interface Candle {
  /** Chart time in seconds, shifted to the browser's local time zone. */
  time: number;
  /** Open time in ms (UTC epoch, as Binance returns it). */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface Trade {
  id: number;
  p: number;
  q: number;
  t: number;
  /** Taker side was buy. */
  buy: boolean;
}

export interface SymbolInfo {
  symbol: string;
  base: string;
  quote: string;
  tickSize: number;
  stepSize: number;
  priceDec: number;
  qtyDec: number;
}

export interface Ticker {
  last: number;
  open: number;
  high: number;
  low: number;
  vol: number;
  quoteVol: number;
  change: number;
  changePct: number;
}

export interface MarkInfo {
  mark: number;
  index: number;
  funding: number;
  nextFunding: number;
}

export interface SymbolListItem {
  symbol: string;
  last: number;
  changePct: number;
  quoteVol: number;
}

export type Status = 'connecting' | 'live' | 'error';

export interface BookRow {
  price: number;
  qty: number;
  /** cumulative size from the spread, used for depth bars */
  cum: number;
}
