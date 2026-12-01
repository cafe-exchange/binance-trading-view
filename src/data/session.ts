import { batch } from 'solid-js';
import {
  ApiError,
  MARKETS,
  fetchDepth,
  fetchKlines,
  fetchMark,
  fetchOpenInterest,
  fetchSymbolInfo,
  fetchTicker,
  fetchTrades,
  ping,
  provisionalInfo,
  restHost,
} from '@/api/binance';
import { Stream } from '@/api/stream';
import type { ChartController } from '@/chart/ChartController';
import type { HeatSnapshot } from '@/chart/primitives/Heatmap';
import { OrderBook, groupLevels, type DepthEvent, type Level } from '@/data/orderbook';
import { INTERVAL_SEC, toChartTime } from '@/format';
import { setBookView, setLadderView, setLive, setTrades, settings } from '@/store';
import type { BookRow, Candle, Interval, Market, SymbolInfo, Trade } from '@/types';

/** Rows per side the order-book panel can fit; set by the panel from its size. */
export const bookLayout = { rows: 12 };
/** Rows per side the in-chart price ladder can fit; set by the ladder from its size. */
export const ladderLayout = { rows: 0 };

/** The live book, read by the depth chart. */
export const current: { book: OrderBook | null } = { book: null };

const HEAT_LEVELS = 600;
const BOOK_FRAME_MS = 100;
const MAX_TRADES = 60;

/**
 * One data session per (market, symbol, interval). Owns the sockets, the local order book and
 * the timers; `dispose()` tears everything down so a stale session can never write state.
 */
export function startSession(market: Market, symbol: string, interval: Interval, chart: ChartController) {
  const abort = new AbortController();
  const { signal } = abort;
  let disposed = false;
  const book = new OrderBook(MARKETS[market].bookRule);
  current.book = book;
  const timers: ReturnType<typeof setInterval>[] = [];
  const streams: Stream[] = [];
  const open = { market: false, depth: false };
  let ready = false;
  let loadingHistory = false;
  let historyDone = false;
  let pendingKlines: Candle[] = [];

  setLive({
    status: 'connecting', error: null, info: null, ticker: null, mark: null, openInterest: null,
    lastPrice: null, lastDir: 0, host: new URL(restHost(market)).host,
  });
  setTrades([]);
  setBookView({ asks: [], bids: [], maxCum: 0, spread: 0 });
  setLadderView({ asks: [], bids: [] });

  const fail = (e: unknown) => {
    if (disposed || (e as Error).name === 'AbortError') return;
    setLive({ status: 'error', error: (e as Error).message || String(e) });
  };

  const updateStatus = () => {
    if (disposed) return;
    setLive('status', ready && open.market && open.depth ? 'live' : 'connecting');
  };

  // ------------------------------------------------------------ trades (rAF-batched)
  let tradeBuf: Trade[] = [];
  let tradesDirty = false;
  const pushTrade = (t: Trade) => {
    tradeBuf.unshift(t);
    if (tradeBuf.length > MAX_TRADES) tradeBuf.length = MAX_TRADES;
    tradesDirty = true;
  };

  // ------------------------------------------------------------ order book
  let resyncing = false;
  const resync = async () => {
    if (resyncing || disposed) return;
    resyncing = true;
    book.reset();
    // Keep trying until the book syncs: a failed snapshot only affects the book panel,
    // so it must not put the whole session into the error state.
    for (let attempt = 0; !disposed; attempt++) {
      try {
        const snap = await fetchDepth(market, symbol, signal);
        if (disposed) break;
        if (book.applySnapshot(snap)) break;
      } catch (e) {
        if ((e as Error).name === 'AbortError') break;
        console.warn('order book snapshot failed, retrying', e);
      }
      await new Promise((r) => setTimeout(r, Math.min(500 * 2 ** attempt, 10000)));
    }
    resyncing = false;
  };

  const onDepth = (_s: string, d: DepthEvent) => {
    if (!book.push(d)) void resync();
  };

  let lastBookVer = -1;
  let lastBookAt = 0;
  const renderBook = (now: number) => {
    if (!book.synced || book.version === lastBookVer || now - lastBookAt < BOOK_FRAME_MS) return;
    lastBookVer = book.version;
    lastBookAt = now;
    const info = chartInfo();
    const step = (info?.tickSize ?? 0) * settings.bookGroup;
    const rows = settings.bookMode === 'both' ? bookLayout.rows : bookLayout.rows * 2 + 1;
    let bids = book.sortedBids(step ? 4000 : rows);
    let asks = book.sortedAsks(step ? 4000 : rows);
    const spread = asks.length && bids.length ? asks[0][0] - bids[0][0] : 0;
    if (step && settings.bookGroup > 1) {
      bids = groupLevels(bids, step, 'bid', rows);
      asks = groupLevels(asks, step, 'ask', rows);
    } else {
      bids = bids.slice(0, rows);
      asks = asks.slice(0, rows);
    }
    const cumRows = (lv: Level[]): BookRow[] => {
      let cum = 0;
      return lv.map(([price, qty]) => ({ price, qty, cum: (cum += qty) }));
    };
    const b = cumRows(bids);
    const a = cumRows(asks);
    const maxCum = Math.max(b[b.length - 1]?.cum ?? 0, a[a.length - 1]?.cum ?? 0);
    // The ladder always shows raw tick levels, independent of the panel's grouping and mode.
    const lr = settings.ladder ? ladderLayout.rows : 0;
    setLadderView({
      asks: lr ? book.sortedAsks(lr).map(([price, qty]) => ({ price, qty })) : [],
      bids: lr ? book.sortedBids(lr).map(([price, qty]) => ({ price, qty })) : [],
    });
    setBookView({ asks: a, bids: b, maxCum, spread });
  };

  const snapshotHeat = (): HeatSnapshot => {
    const bids = book.sortedBids(HEAT_LEVELS);
    const asks = book.sortedAsks(HEAT_LEVELS);
    const s: HeatSnapshot = {
      bp: new Float64Array(bids.length), bq: new Float64Array(bids.length),
      ap: new Float64Array(asks.length), aq: new Float64Array(asks.length),
    };
    bids.forEach(([p, q], i) => { s.bp[i] = p; s.bq[i] = q; });
    asks.forEach(([p, q], i) => { s.ap[i] = p; s.aq[i] = q; });
    return s;
  };

  let infoRef: Awaited<ReturnType<typeof fetchSymbolInfo>> | null = null;
  const chartInfo = () => infoRef;

  let raf = 0;
  let lastHeat = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    renderBook(now);
    if (tradesDirty) {
      tradesDirty = false;
      setTrades(tradeBuf.slice());
    }
    if (ready && book.synced && now - lastHeat > 1000) {
      lastHeat = now;
      chart.recordBook(snapshotHeat());
    }
  };
  raf = requestAnimationFrame(frame);

  // ------------------------------------------------------------ market stream handler
  let prevPrice: number | null = null;
  const onMarket = (stream: string, d: any) => {
    if (stream.includes('@kline')) {
      const k = d.k;
      const c: Candle = { time: toChartTime(k.t), t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v };
      if (!ready) pendingKlines.push(c);
      else chart.update(c);
    } else if (stream.includes('@aggTrade')) {
      const t: Trade = { id: d.a, p: +d.p, q: +d.q, t: d.T, buy: !d.m };
      pushTrade(t);
      if (prevPrice === null || t.p !== prevPrice) {
        const dir = prevPrice === null ? 0 : t.p > prevPrice ? 1 : -1;
        prevPrice = t.p;
        batch(() => {
          setLive('lastPrice', t.p);
          if (dir) setLive('lastDir', dir);
        });
      }
    } else if (stream.includes('@ticker')) {
      setLive('ticker', {
        last: +d.c, open: +d.o, high: +d.h, low: +d.l, vol: +d.v, quoteVol: +d.q,
        change: +d.p, changePct: +d.P,
      });
    } else if (stream.includes('@markPrice')) {
      setLive('mark', { mark: +d.p, index: +d.i, funding: +d.r, nextFunding: d.T });
    }
  };

  // ------------------------------------------------------------ boot
  const s = symbol.toLowerCase();
  const cfg = MARKETS[market];
  const marketStreams = [`${s}@kline_${interval}`, `${s}@aggTrade`, `${s}@ticker`];
  if (market === 'futures') marketStreams.push(`${s}@markPrice@1s`);
  streams.push(
    new Stream(cfg.ws.market, marketStreams, onMarket, (o) => { open.market = o; updateStatus(); }),
    new Stream(cfg.ws.depth, [`${s}@depth@100ms`], onDepth, (o) => { open.depth = o; updateStatus(); }, () => void resync()),
  );

  const applyInfo = (info: SymbolInfo) => {
    infoRef = info;
    chart.setInfo(info, INTERVAL_SEC[interval]);
    setLive('info', info);
    lastBookVer = -1;
  };

  if (market === 'futures') {
    fetchMark(symbol, signal).then((m) => !disposed && setLive('mark', m)).catch(() => {});
    const oi = () => fetchOpenInterest(symbol, signal).then((v) => !disposed && setLive('openInterest', v)).catch(() => {});
    void oi();
    timers.push(setInterval(oi, 15000));
  }

  const boot = async (attempt: number): Promise<void> => {
    try {
      // exchangeInfo can be slow (futures: ~1.2 MB), so candles render first with a guessed
      // precision and the real tick size is applied when it lands.
      const got: { info: SymbolInfo | null } = { info: null };
      const infoP = fetchSymbolInfo(market, symbol, signal).then((i) => (got.info = i));
      infoP.catch(() => {});
      const [candles, ticker, recent] = await Promise.all([
        fetchKlines(market, symbol, interval, undefined, signal),
        fetchTicker(market, symbol, signal),
        fetchTrades(market, symbol, signal).catch(() => [] as Trade[]),
      ]);
      if (disposed) return;
      const info: SymbolInfo = got.info ?? provisionalInfo(symbol, ticker.last);
      infoRef = info;
      chart.setInfo(info, INTERVAL_SEC[interval]);
      chart.setCandles(candles);
      for (const c of pendingKlines) chart.update(c);
      pendingKlines = [];
      ready = true;
      // Merge REST trades under any that already arrived over the socket.
      const seen = new Set(tradeBuf.map((t) => t.id));
      tradeBuf = tradeBuf.concat(recent.filter((t) => !seen.has(t.id))).slice(0, MAX_TRADES);
      tradesDirty = true;
      batch(() => {
        setLive({ info, ticker, lastPrice: tradeBuf[0]?.p ?? candles[candles.length - 1]?.c ?? null, error: null });
        updateStatus();
      });
      if (!got.info) {
        infoP.then((i) => !disposed && applyInfo(i)).catch(fail);
      }
    } catch (e) {
      if (disposed || (e as Error).name === 'AbortError') return;
      // A bad symbol will never load; network hiccups are retried with backoff.
      if (e instanceof ApiError && e.fatal) return fail(e);
      const delay = Math.min(1000 * 2 ** attempt, 15000);
      setLive('error', `${(e as Error).message || String(e)} · retrying in ${Math.round(delay / 1000)}s`);
      setTimeout(() => void boot(attempt + 1), delay);
    }
  };
  void boot(0);

  const doPing = () => ping(market).then((ms) => !disposed && setLive('latency', ms)).catch(() => !disposed && setLive('latency', null));
  void doPing();
  timers.push(setInterval(doPing, 5000));

  return {
    async loadMoreHistory() {
      if (loadingHistory || historyDone || !ready || disposed) return;
      const first = chart.candles[0];
      if (!first) return;
      loadingHistory = true;
      try {
        const older = await fetchKlines(market, symbol, interval, first.t - 1, signal);
        if (disposed) return;
        if (!older.length) historyDone = true;
        else chart.prepend(older);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') console.warn('history load failed', e);
      } finally {
        loadingHistory = false;
      }
    },
    /** Force the book panel to re-render, e.g. after grouping changes. */
    refreshBook() {
      lastBookVer = -1;
    },
    dispose() {
      disposed = true;
      abort.abort();
      cancelAnimationFrame(raf);
      for (const t of timers) clearInterval(t);
      for (const st of streams) st.close();
      if (current.book === book) current.book = null;
    },
  };
}

export type Session = ReturnType<typeof startSession>;
