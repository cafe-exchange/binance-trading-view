import type { DepthSnapshot } from '@/api/binance';

export interface DepthEvent {
  U: number;
  u: number;
  /** Futures only: `u` of the previous event. */
  pu?: number;
  b: [string, string][];
  a: [string, string][];
}

export type Level = [price: number, qty: number];

const MAX_LEVELS = 2500;

/**
 * Local order book built from a REST snapshot plus the `@depth@100ms` diff stream,
 * following Binance's documented sync rules for spot and USDⓈ-M futures.
 */
export class OrderBook {
  readonly bids = new Map<number, number>();
  readonly asks = new Map<number, number>();
  /** Increments whenever the book changes, so readers can skip unchanged frames. */
  version = 0;
  synced = false;
  private lastId = -1;
  private first = true;
  private buffer: DepthEvent[] = [];
  private sinceTrim = 0;

  constructor(private readonly rule: 'spot' | 'futures') {}

  reset(): void {
    this.bids.clear();
    this.asks.clear();
    this.buffer = [];
    this.synced = false;
    this.lastId = -1;
    this.first = true;
    this.version++;
  }

  /** @returns false when a sequence gap was found and a new snapshot is needed. */
  push(ev: DepthEvent): boolean {
    if (!this.synced) {
      this.buffer.push(ev);
      if (this.buffer.length > 3000) this.buffer.shift();
      return true;
    }
    if (!this.applyEvent(ev)) {
      this.synced = false;
      this.buffer = [];
      return false;
    }
    return true;
  }

  /** @returns false when buffered events do not line up with the snapshot. */
  applySnapshot(snap: DepthSnapshot): boolean {
    this.bids.clear();
    this.asks.clear();
    for (const [p, q] of snap.bids) this.bids.set(+p, +q);
    for (const [p, q] of snap.asks) this.asks.set(+p, +q);
    this.lastId = snap.lastUpdateId;
    this.first = true;
    this.synced = true;
    const buffered = this.buffer;
    this.buffer = [];
    for (const ev of buffered) {
      if (!this.applyEvent(ev)) {
        this.synced = false;
        return false;
      }
    }
    this.version++;
    return true;
  }

  private applyEvent(ev: DepthEvent): boolean {
    if (this.rule === 'spot') {
      if (ev.u <= this.lastId) return true;
      if (this.first ? ev.U > this.lastId + 1 : ev.U !== this.lastId + 1) return false;
    } else {
      if (ev.u < this.lastId) return true;
      if (this.first ? ev.U > this.lastId : ev.pu !== this.lastId) return false;
    }
    for (const [p, q] of ev.b) {
      const qty = +q;
      if (qty === 0) this.bids.delete(+p);
      else this.bids.set(+p, qty);
    }
    for (const [p, q] of ev.a) {
      const qty = +q;
      if (qty === 0) this.asks.delete(+p);
      else this.asks.set(+p, qty);
    }
    this.lastId = ev.u;
    this.first = false;
    this.version++;
    if (++this.sinceTrim > 200) {
      this.sinceTrim = 0;
      this.trim();
    }
    return true;
  }

  /** Drop the levels furthest from the spread so the maps cannot grow forever. */
  private trim(): void {
    if (this.bids.size > MAX_LEVELS) {
      const keep = this.sortedBids(MAX_LEVELS);
      this.bids.clear();
      for (const [p, q] of keep) this.bids.set(p, q);
    }
    if (this.asks.size > MAX_LEVELS) {
      const keep = this.sortedAsks(MAX_LEVELS);
      this.asks.clear();
      for (const [p, q] of keep) this.asks.set(p, q);
    }
  }

  /** Highest price first. */
  sortedBids(limit = Infinity): Level[] {
    const keys = [...this.bids.keys()].sort((a, b) => b - a);
    const n = Math.min(limit, keys.length);
    const out: Level[] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = [keys[i], this.bids.get(keys[i])!];
    return out;
  }

  /** Lowest price first. */
  sortedAsks(limit = Infinity): Level[] {
    const keys = [...this.asks.keys()].sort((a, b) => a - b);
    const n = Math.min(limit, keys.length);
    const out: Level[] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = [keys[i], this.asks.get(keys[i])!];
    return out;
  }
}

/**
 * Aggregate sorted levels into price buckets of `step`.
 * Bids floor to the bucket, asks ceil to it, as exchanges do.
 */
export function groupLevels(levels: Level[], step: number, side: 'bid' | 'ask', limit: number): Level[] {
  const out: Level[] = [];
  const inv = 1 / step;
  for (const [p, q] of levels) {
    // The epsilon keeps prices that already sit on a bucket from rounding into the next one.
    const bucket = side === 'bid' ? Math.floor(p * inv + 1e-9) / inv : Math.ceil(p * inv - 1e-9) / inv;
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - bucket) < step / 2) last[1] += q;
    else {
      if (out.length === limit) break;
      out.push([bucket, q]);
    }
  }
  return out;
}
