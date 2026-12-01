import type { IPrimitivePaneView } from 'lightweight-charts';
import type { Candle } from '@/types';
import { BasePrimitive, MediaView, type MediaScope } from '@/chart/primitives/base';
import { C, alpha } from '@/theme';

/** Order-book liquidity captured at one moment; prices and sizes as parallel arrays. */
export interface HeatSnapshot {
  bp: Float64Array;
  bq: Float64Array;
  ap: Float64Array;
  aq: Float64Array;
}

const CELL = 12;
const GAP = 2;
const LEVELS = 10;
const MAX_SNAPSHOTS = 1500;

interface Cache {
  key: string;
  base: Path2D;
  ask: Path2D[];
  bid: Path2D[];
}

/**
 * Draws the QuantVPS-style pixel grid behind the candles. Each 12px cell is shaded by the resting
 * size inside its price band: asks grey, bids lime. Columns use the book recorded during that
 * candle when one exists, otherwise the latest book at low opacity.
 */
export class HeatmapPrimitive extends BasePrimitive {
  enabled = true;
  private snapshots = new Map<number, HeatSnapshot>();
  private latest: HeatSnapshot | null = null;
  private version = 0;
  private cache: Cache | null = null;
  private readonly views: IPrimitivePaneView[];

  constructor(private readonly candles: () => Candle[]) {
    super();
    this.views = [new MediaView((s) => this.draw(s), 'bottom')];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  record(candleTime: number, snap: HeatSnapshot): void {
    this.latest = snap;
    this.snapshots.delete(candleTime);
    this.snapshots.set(candleTime, snap);
    if (this.snapshots.size > MAX_SNAPSHOTS) {
      this.snapshots.delete(this.snapshots.keys().next().value!);
    }
    this.version++;
    this.requestUpdate();
  }

  clear(): void {
    this.snapshots.clear();
    this.latest = null;
    this.cache = null;
    this.version++;
    this.requestUpdate();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.requestUpdate();
  }

  private draw({ context: ctx, mediaSize }: MediaScope): void {
    if (!this.enabled || !this.chart || !this.series) return;
    const { width, height } = mediaSize;
    const ts = this.chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    const pTop = this.series.coordinateToPrice(0);
    const pBot = this.series.coordinateToPrice(height);
    if (!range || pTop === null || pBot === null) return;

    const key = [this.version, width, height, range.from.toFixed(3), range.to.toFixed(3), pTop, pBot].join('|');
    if (this.cache?.key !== key) this.cache = this.build(key, width, height);

    const c = this.cache;
    ctx.fillStyle = alpha(C.text, 0.045);
    ctx.fill(c.base);
    for (let l = 0; l < LEVELS; l++) {
      const t = (l + 1) / LEVELS;
      // Lime is far more luminous than grey, so bids get a lower ceiling to match asks visually;
      // both stay well under the candles' own brightness.
      ctx.fillStyle = alpha(C.down, +(0.06 + t * 0.55).toFixed(3));
      ctx.fill(c.ask[l]);
      ctx.fillStyle = alpha(C.up, +(0.05 + t * 0.35).toFixed(3));
      ctx.fill(c.bid[l]);
    }
  }

  private build(key: string, width: number, height: number): Cache {
    const base = new Path2D();
    const ask = Array.from({ length: LEVELS }, () => new Path2D());
    const bid = Array.from({ length: LEVELS }, () => new Path2D());
    const cols = Math.ceil(width / CELL);
    const rows = Math.ceil(height / CELL);
    const inner = CELL - GAP;
    for (let c = 0; c < cols; c++) {
      const x = width - (c + 1) * CELL + GAP / 2;
      for (let r = 0; r < rows; r++) base.rect(x, r * CELL + GAP / 2, inner, inner);
    }
    const out: Cache = { key, base, ask, bid };
    const latest = this.latest;
    const series = this.series!;
    const ts = this.chart!.timeScale();
    if (!latest) return out;

    const binCache = new Map<HeatSnapshot, { a: Float64Array; b: Float64Array }>();
    const bins = (s: HeatSnapshot) => {
      let v = binCache.get(s);
      if (v) return v;
      const a = new Float64Array(rows);
      const b = new Float64Array(rows);
      for (let i = 0; i < s.ap.length; i++) {
        const y = series.priceToCoordinate(s.ap[i]);
        if (y === null) continue;
        const r = Math.floor(y / CELL);
        if (r < 0) break; // asks ascend, so everything after is above the pane
        if (r < rows) a[r] += s.aq[i];
      }
      for (let i = 0; i < s.bp.length; i++) {
        const y = series.priceToCoordinate(s.bp[i]);
        if (y === null) continue;
        const r = Math.floor(y / CELL);
        if (r >= rows) break; // bids descend
        if (r >= 0) b[r] += s.bq[i];
      }
      v = { a, b };
      binCache.set(s, v);
      return v;
    };

    // Normalise by a high percentile of the current book so one wall does not wash out the rest.
    const lb = bins(latest);
    const vals: number[] = [];
    for (let r = 0; r < rows; r++) {
      if (lb.a[r] > 0) vals.push(lb.a[r]);
      if (lb.b[r] > 0) vals.push(lb.b[r]);
    }
    if (!vals.length) return out;
    vals.sort((x, y) => x - y);
    // Log-scale between the median and the 98th percentile: rows at or below a typical size stay
    // dark, so only real liquidity walls light up.
    const q = (f: number) => vals[Math.floor((vals.length - 1) * f)];
    const lnLo = Math.log(q(0.5));
    const lnHi = Math.max(Math.log(q(0.98)), lnLo + 1e-6);
    const level = (v: number) => Math.min(1, Math.max(0, (Math.log(v) - lnLo) / (lnHi - lnLo)));

    const candles = this.candles();
    const n = candles.length;
    for (let c = 0; c < cols; c++) {
      const x = width - (c + 1) * CELL;
      const logical = ts.coordinateToLogical(x + CELL / 2);
      if (logical === null) continue;
      const i = Math.round(logical);
      if (i < 0) continue;
      let snap: HeatSnapshot;
      let f: number;
      if (i >= n) {
        snap = latest;
        f = 0.6;
      } else {
        const s = this.snapshots.get(candles[i].time);
        snap = s ?? latest;
        f = s ? 1 : 0.4;
      }
      // Leave a dark halo one cell around the candle's high-low range so bodies and wicks never sit
      // on a lit cell.
      let hTop = -1;
      let hBot = -1;
      if (i < n) {
        const yh = series.priceToCoordinate(candles[i].h);
        const yl = series.priceToCoordinate(candles[i].l);
        if (yh !== null && yl !== null) {
          hTop = Math.floor(yh / CELL) - 1;
          hBot = Math.floor(yl / CELL) + 1;
        }
      }
      const { a, b } = bins(snap);
      for (let r = 0; r < rows; r++) {
        if (r >= hTop && r <= hBot) continue;
        const y = r * CELL + GAP / 2;
        if (a[r] > 0) {
          const k = level(a[r]) * f;
          if (k >= 0.08) ask[Math.min(LEVELS - 1, Math.floor(k * LEVELS))].rect(x + GAP / 2, y, inner, inner);
        }
        if (b[r] > 0) {
          const k = level(b[r]) * f;
          if (k >= 0.08) bid[Math.min(LEVELS - 1, Math.floor(k * LEVELS))].rect(x + GAP / 2, y, inner, inner);
        }
      }
    }
    return out;
  }
}
