import { decimalsOf, toChartTime } from '@/format';
import type { Candle, Interval, Market, MarkInfo, SymbolInfo, SymbolListItem, Ticker, Trade } from '@/types';

interface MarketCfg {
  rest: string[];
  prefix: string;
  /**
   * WebSocket socket groups. Futures splits streams across two endpoints:
   * `/market` (kline, aggTrade, ticker, markPrice) and `/public` (depth).
   */
  ws: { market: string[]; depth: string[] };
  /** Spot and futures order-book diff streams use different sequencing rules. */
  bookRule: 'spot' | 'futures';
}

export const MARKETS: Record<Market, MarketCfg> = {
  spot: {
    rest: ['https://api.binance.com', 'https://data-api.binance.vision'],
    prefix: '/api/v3',
    ws: {
      market: ['wss://stream.binance.com:9443/stream', 'wss://data-stream.binance.vision/stream'],
      depth: ['wss://stream.binance.com:9443/stream', 'wss://data-stream.binance.vision/stream'],
    },
    bookRule: 'spot',
  },
  futures: {
    rest: ['https://fapi.binance.com'],
    prefix: '/fapi/v1',
    ws: {
      market: ['wss://fstream.binance.com/market/stream'],
      depth: ['wss://fstream.binance.com/public/stream'],
    },
    bookRule: 'futures',
  },
};

export class ApiError extends Error {
  constructor(message: string, readonly fatal: boolean) {
    super(message);
  }
}

const hostIdx: Record<Market, number> = { spot: 0, futures: 0 };
/** The futures exchangeInfo is ~1.2 MB, so allow slow links some room. */
const REQUEST_TIMEOUT_MS = 12_000;

export function restHost(market: Market): string {
  return MARKETS[market].rest[hostIdx[market]];
}

async function get<T>(market: Market, path: string, signal?: AbortSignal): Promise<T> {
  const cfg = MARKETS[market];
  let lastErr: unknown;
  for (let k = 0; k < cfg.rest.length; k++) {
    const idx = (hostIdx[market] + k) % cfg.rest.length;
    try {
      // A hung host must not block the fallback, so every request has its own timeout.
      const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      const res = await fetch(cfg.rest[idx] + cfg.prefix + path, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (res.status === 400) {
        const body = (await res.json().catch(() => ({}))) as { msg?: string };
        throw new ApiError(body.msg ?? 'Bad request', true);
      }
      if (!res.ok) throw new ApiError(`HTTP ${res.status}`, false);
      hostIdx[market] = idx;
      return (await res.json()) as T;
    } catch (e) {
      // The caller cancelled (session disposed); a TimeoutError falls through to the next host.
      if ((e as Error).name === 'AbortError' && signal?.aborted) throw e;
      if (e instanceof ApiError && e.fatal) throw e;
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

type RawKline = [number, string, string, string, string, string, ...unknown[]];

export const parseKline = (k: RawKline): Candle => ({
  time: toChartTime(k[0]),
  t: k[0],
  o: +k[1],
  h: +k[2],
  l: +k[3],
  c: +k[4],
  v: +k[5],
});

export async function fetchKlines(
  market: Market, symbol: string, interval: Interval, endTime?: number, signal?: AbortSignal,
): Promise<Candle[]> {
  const end = endTime ? `&endTime=${endTime}` : '';
  const raw = await get<RawKline[]>(market, `/klines?symbol=${symbol}&interval=${interval}&limit=1000${end}`, signal);
  return raw.map(parseKline);
}

export interface DepthSnapshot {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
}

export const fetchDepth = (market: Market, symbol: string, signal?: AbortSignal) =>
  get<DepthSnapshot>(market, `/depth?symbol=${symbol}&limit=1000`, signal);

interface RawAggTrade { a: number; p: string; q: string; T: number; m: boolean }

export async function fetchTrades(market: Market, symbol: string, signal?: AbortSignal): Promise<Trade[]> {
  const raw = await get<RawAggTrade[]>(market, `/aggTrades?symbol=${symbol}&limit=60`, signal);
  return raw.map((t) => ({ id: t.a, p: +t.p, q: +t.q, t: t.T, buy: !t.m })).reverse();
}

interface RawTicker {
  symbol: string; lastPrice: string; openPrice: string; highPrice: string; lowPrice: string;
  volume: string; quoteVolume: string; priceChange: string; priceChangePercent: string;
}

const parseTicker = (t: RawTicker): Ticker => ({
  last: +t.lastPrice,
  open: +t.openPrice,
  high: +t.highPrice,
  low: +t.lowPrice,
  vol: +t.volume,
  quoteVol: +t.quoteVolume,
  change: +t.priceChange,
  changePct: +t.priceChangePercent,
});

export async function fetchTicker(market: Market, symbol: string, signal?: AbortSignal): Promise<Ticker> {
  return parseTicker(await get<RawTicker>(market, `/ticker/24hr?symbol=${symbol}`, signal));
}

/** All symbols of a market with 24h stats; used by the symbol search. */
export async function fetchSymbolList(market: Market): Promise<SymbolListItem[]> {
  const raw = await get<RawTicker[]>(market, `/ticker/24hr`);
  return raw
    .filter((t) => +t.quoteVolume > 0)
    .map((t) => ({ symbol: t.symbol, last: +t.lastPrice, changePct: +t.priceChangePercent, quoteVol: +t.quoteVolume }));
}

interface RawFilter { filterType: string; tickSize?: string; stepSize?: string }
interface RawSymbol { symbol: string; baseAsset: string; quoteAsset: string; status: string; filters: RawFilter[] }

let futuresInfoCache: Promise<Record<string, SymbolInfo>> | null = null;

function toInfo(sym: RawSymbol): SymbolInfo {
  const pf = sym.filters.find((f) => f.filterType === 'PRICE_FILTER');
  const ls = sym.filters.find((f) => f.filterType === 'LOT_SIZE');
  const tick = pf?.tickSize ?? '0.01';
  const step = ls?.stepSize ?? '0.001';
  return {
    symbol: sym.symbol,
    base: sym.baseAsset,
    quote: sym.quoteAsset,
    tickSize: +tick,
    stepSize: +step,
    priceDec: decimalsOf(tick),
    qtyDec: decimalsOf(step),
  };
}

const FUT_INFO_KEY = 'tv:futures-info:v1';
const FUT_INFO_TTL = 6 * 3600_000;

/**
 * Futures exchangeInfo has no per-symbol filter and weighs ~1.2 MB, so the parsed symbol table
 * is kept in memory and in localStorage for a few hours.
 */
function futuresInfoTable(): Promise<Record<string, SymbolInfo>> {
  if (!futuresInfoCache) {
    try {
      const saved = JSON.parse(localStorage.getItem(FUT_INFO_KEY) ?? 'null') as { at: number; table: Record<string, SymbolInfo> } | null;
      if (saved && Date.now() - saved.at < FUT_INFO_TTL) futuresInfoCache = Promise.resolve(saved.table);
    } catch {
      /* ignore corrupt cache */
    }
  }
  futuresInfoCache ??= get<{ symbols: RawSymbol[] }>('futures', `/exchangeInfo`).then((r) => {
    const table: Record<string, SymbolInfo> = {};
    for (const s of r.symbols) table[s.symbol] = toInfo(s);
    try {
      localStorage.setItem(FUT_INFO_KEY, JSON.stringify({ at: Date.now(), table }));
    } catch {
      /* storage full: keep the in-memory copy only */
    }
    return table;
  });
  return futuresInfoCache;
}

export async function fetchSymbolInfo(market: Market, symbol: string, signal?: AbortSignal): Promise<SymbolInfo> {
  if (market === 'spot') {
    const info = await get<{ symbols: RawSymbol[] }>(market, `/exchangeInfo?symbol=${symbol}`, signal);
    if (!info.symbols[0]) throw new ApiError(`Không tìm thấy symbol ${symbol}`, true);
    return toInfo(info.symbols[0]);
  }
  let table: Record<string, SymbolInfo>;
  try {
    table = await futuresInfoTable();
  } catch (e) {
    futuresInfoCache = null;
    throw e;
  }
  const info = table[symbol];
  if (!info) throw new ApiError(`Không tìm thấy symbol ${symbol} trên Futures`, true);
  return info;
}

const QUOTE_GUESS = ['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'BTC', 'ETH', 'BNB', 'EUR', 'TRY'];

/** Display precision guessed from the price, used until the real exchangeInfo arrives. */
export function provisionalInfo(symbol: string, price: number): SymbolInfo {
  const priceDec = price >= 1000 ? 2 : price >= 10 ? 3 : price >= 1 ? 4 : price >= 0.01 ? 6 : 8;
  const quote = QUOTE_GUESS.find((q) => symbol.endsWith(q) && symbol.length > q.length) ?? '';
  return {
    symbol,
    base: quote ? symbol.slice(0, -quote.length) : symbol,
    quote,
    tickSize: 10 ** -priceDec,
    stepSize: 0.001,
    priceDec,
    qtyDec: 3,
  };
}

interface RawPremium { markPrice: string; indexPrice: string; lastFundingRate: string; nextFundingTime: number }

export async function fetchMark(symbol: string, signal?: AbortSignal): Promise<MarkInfo> {
  const r = await get<RawPremium>('futures', `/premiumIndex?symbol=${symbol}`, signal);
  return { mark: +r.markPrice, index: +r.indexPrice, funding: +r.lastFundingRate, nextFunding: r.nextFundingTime };
}

export async function fetchOpenInterest(symbol: string, signal?: AbortSignal): Promise<number> {
  const r = await get<{ openInterest: string }>('futures', `/openInterest?symbol=${symbol}`, signal);
  return +r.openInterest;
}

/** Round-trip time of the REST ping endpoint in ms. */
export async function ping(market: Market): Promise<number> {
  const t0 = performance.now();
  await fetch(restHost(market) + MARKETS[market].prefix + '/ping', { cache: 'no-store' });
  return performance.now() - t0;
}
