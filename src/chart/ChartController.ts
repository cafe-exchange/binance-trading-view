import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts';
import { DrawingLayer, type Coords } from '@/chart/drawings/Drawings';
import { HeatmapPrimitive, type HeatSnapshot } from '@/chart/primitives/Heatmap';
import { PriceTagPrimitive } from '@/chart/primitives/PriceTag';
import { fmtCompact, fmtNum } from '@/format';
import { bollinger, ema, macd, rsi, sma } from '@/indicators';
import type { DrawingTool, IndicatorSettings } from '@/store';
import { C, FONT_MONO, alpha } from '@/theme';
import type { Candle, SymbolInfo } from '@/types';

export interface LegendItem {
  label: string;
  value: string;
  color: string;
}

export interface PaneLegend {
  top: number;
  title: string;
  items: LegendItem[];
}

export interface Legend {
  candle: Candle | null;
  prevClose: number | null;
  main: LegendItem[];
  panes: PaneLegend[];
}

interface IndDef {
  series: ISeriesApi<SeriesType>;
  pane: number;
  label: string;
  color: string;
  values: () => Float64Array;
  barColor?: (i: number) => string;
  fmt: (v: number) => string;
}

interface Callbacks {
  onNeedHistory: () => void;
  onLegend: (l: Legend) => void;
  getTool: () => DrawingTool;
  setTool: (t: DrawingTool) => void;
}

const ts = (t: number) => t as UTCTimestamp;

export class ChartController {
  readonly chart: IChartApi;
  readonly candleSeries: ISeriesApi<'Candlestick'>;
  readonly heatmap: HeatmapPrimitive;
  readonly tag: PriceTagPrimitive;
  readonly drawings: DrawingLayer;
  candles: Candle[] = [];
  private info: SymbolInfo | null = null;
  private intervalSec = 60;
  private ind: IndicatorSettings | null = null;
  private defs: IndDef[] = [];
  private paneTitles: string[] = [];
  private calc: Record<string, Float64Array> = {};
  private hoverIdx: number | null = null;
  private locked = false;
  private timer: ReturnType<typeof setInterval>;
  private cleanup: (() => void)[] = [];

  constructor(private readonly el: HTMLElement, private readonly cb: Callbacks) {
    this.chart = createChart(el, {
      autoSize: true,
      ...chartColors(),
      layout: { ...chartColors().layout, fontFamily: FONT_MONO, fontSize: 11, attributionLogo: false },
      rightPriceScale: { ...chartColors().rightPriceScale, scaleMargins: { top: 0.1, bottom: 0.08 } },
      timeScale: { ...chartColors().timeScale, timeVisible: true, secondsVisible: false, rightOffset: 8, barSpacing: 9 },
    });

    this.candleSeries = this.chart.addSeries(CandlestickSeries, {
      ...candleColors(),
      borderVisible: false,
      lastValueVisible: false,
      priceLineVisible: false,
    });

    this.heatmap = new HeatmapPrimitive(() => this.candles);
    this.tag = new PriceTagPrimitive();
    this.drawings = new DrawingLayer(this.coords(), cb.getTool, cb.setTool, (l) => this.lock(l));
    this.candleSeries.attachPrimitive(this.heatmap);
    this.candleSeries.attachPrimitive(this.drawings);
    this.candleSeries.attachPrimitive(this.tag);

    this.chart.subscribeCrosshairMove(this.onCrosshair);
    this.chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (r && r.from < 40 && this.candles.length) this.cb.onNeedHistory();
    });
    this.timer = setInterval(() => this.tag.requestUpdate(), 1000);
    this.bindPointer();
  }

  destroy(): void {
    clearInterval(this.timer);
    for (const fn of this.cleanup) fn();
    this.chart.remove();
  }

  // ---------------------------------------------------------------- data

  setInfo(info: SymbolInfo, intervalSec: number): void {
    this.info = info;
    this.intervalSec = intervalSec;
    this.tag.priceDec = info.priceDec;
    this.candleSeries.applyOptions({
      priceFormat: { type: 'price', precision: info.priceDec, minMove: info.tickSize },
    });
  }

  setCandles(candles: Candle[]): void {
    this.candles = candles;
    this.heatmap.clear();
    this.candleSeries.setData(candles.map(toBar));
    this.recompute();
    this.setAllIndicatorData();
    this.updateTag();
    this.chart.timeScale().resetTimeScale();
    this.chart.timeScale().applyOptions({ rightOffset: 8, barSpacing: 9 });
    this.chart.timeScale().scrollToRealTime();
    this.emitLegend();
  }

  prepend(older: Candle[]): void {
    const first = this.candles[0];
    const add = first ? older.filter((c) => c.t < first.t) : older;
    if (!add.length) return;
    const range = this.chart.timeScale().getVisibleLogicalRange();
    this.candles = add.concat(this.candles);
    this.candleSeries.setData(this.candles.map(toBar));
    this.recompute();
    this.setAllIndicatorData();
    if (range) this.chart.timeScale().setVisibleLogicalRange({ from: range.from + add.length, to: range.to + add.length });
  }

  update(c: Candle): void {
    const arr = this.candles;
    const last = arr[arr.length - 1];
    if (!last) return;
    if (c.t === last.t) arr[arr.length - 1] = c;
    else if (c.t > last.t) arr.push(c);
    else return;
    this.candleSeries.update(toBar(c));
    this.recompute();
    const i = arr.length - 1;
    for (const d of this.defs) d.series.update(this.point(d, i));
    this.updateTag();
    if (this.hoverIdx === null) this.emitLegend();
  }

  recordBook(snap: HeatSnapshot): void {
    const last = this.candles[this.candles.length - 1];
    if (last) this.heatmap.record(last.time, snap);
  }

  private updateTag(): void {
    const last = this.candles[this.candles.length - 1];
    if (!last) return;
    this.tag.price = last.c;
    this.tag.closeAt = last.t + this.intervalSec * 1000;
    this.tag.requestUpdate();
  }

  /** Re-reads the live theme colours (see applyTheme) into the chart. */
  applyColors(): void {
    const c = chartColors();
    this.chart.applyOptions({ ...c, layout: { ...c.layout } });
    this.candleSeries.applyOptions(candleColors());
    if (this.ind) this.setIndicators(this.ind);
    this.heatmap.requestUpdate();
    this.tag.requestUpdate();
    this.drawings.requestUpdate();
  }

  resetView(): void {
    this.chart.timeScale().applyOptions({ rightOffset: 8, barSpacing: 9 });
    this.chart.timeScale().scrollToRealTime();
    this.chart.priceScale('right').applyOptions({ autoScale: true });
  }

  // ---------------------------------------------------------------- indicators

  setIndicators(cfg: IndicatorSettings): void {
    this.ind = cfg;
    for (const d of this.defs) this.chart.removeSeries(d.series);
    this.defs = [];
    this.paneTitles = [];
    const dec = () => this.info?.priceDec ?? 2;
    const priceFmt = { type: 'price' as const, precision: this.info?.priceDec ?? 2, minMove: this.info?.tickSize ?? 0.01 };
    const line = (pane: number, color: string, width: 1 | 2 = 1) =>
      this.chart.addSeries(LineSeries, {
        color,
        lineWidth: width,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: priceFmt,
      }, pane);
    const add = (d: Omit<IndDef, 'fmt'> & { fmt?: IndDef['fmt'] }) => this.defs.push({ fmt: (v) => fmtNum(v, dec()), ...d });

    cfg.ma.on && cfg.ma.periods.forEach((p, k) => {
      const color = C.series[k % C.series.length];
      add({ series: line(0, color), pane: 0, label: `MA(${p})`, color, values: () => this.calc[`ma${p}`] });
    });
    cfg.ema.on && cfg.ema.periods.forEach((p, k) => {
      const color = C.series[(k + 2) % C.series.length];
      add({ series: line(0, color), pane: 0, label: `EMA(${p})`, color, values: () => this.calc[`ema${p}`] });
    });
    if (cfg.boll.on) {
      const { period: p, mult: m } = cfg.boll;
      add({ series: line(0, '#5ec8f0'), pane: 0, label: `BOLL(${p},${m}) UP`, color: '#5ec8f0', values: () => this.calc.bollUp });
      add({ series: line(0, '#f5c451'), pane: 0, label: 'MB', color: '#f5c451', values: () => this.calc.bollMid });
      add({ series: line(0, '#d68cf5'), pane: 0, label: 'DN', color: '#d68cf5', values: () => this.calc.bollLo });
    }

    let pane = 0;
    if (cfg.vol.on) {
      pane++;
      this.paneTitles.push('VOL');
      const vol = this.chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceLineVisible: false,
        lastValueVisible: false,
      }, pane);
      add({
        series: vol, pane, label: 'VOL', color: C.muted, values: () => this.calc.vol, fmt: fmtCompact,
        barColor: (i) => (this.candles[i].c >= this.candles[i].o ? alpha(C.up, 0.5) : alpha(C.down, 0.35)),
      });
      const ma = this.chart.addSeries(LineSeries, {
        color: C.series[0], lineWidth: 1, priceLineVisible: false, lastValueVisible: false,
        crosshairMarkerVisible: false, priceFormat: { type: 'volume' },
      }, pane);
      add({ series: ma, pane, label: `MA(${cfg.vol.maPeriod})`, color: C.series[0], values: () => this.calc.volMa, fmt: fmtCompact });
    }
    if (cfg.macd.on) {
      pane++;
      const { fast, slow, signal } = cfg.macd;
      this.paneTitles.push(`MACD(${fast},${slow},${signal})`);
      const fmt4 = (v: number) => fmtNum(v, Math.min(8, dec() + 2));
      const mf = { type: 'price' as const, precision: Math.min(8, dec() + 2), minMove: 10 ** -Math.min(8, dec() + 2) };
      const hist = this.chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: mf }, pane);
      add({
        series: hist, pane, label: 'MACD', color: C.muted, values: () => this.calc.hist, fmt: fmt4,
        barColor: (i) => (this.calc.hist[i] >= 0 ? alpha(C.up, 0.6) : alpha(C.down, 0.45)),
      });
      const mk = (color: string) => this.chart.addSeries(LineSeries, {
        color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: mf,
      }, pane);
      add({ series: mk(C.series[0]), pane, label: 'DIF', color: C.series[0], values: () => this.calc.dif, fmt: fmt4 });
      add({ series: mk(C.series[1]), pane, label: 'DEA', color: C.series[1], values: () => this.calc.dea, fmt: fmt4 });
    }
    if (cfg.rsi.on) {
      pane++;
      this.paneTitles.push('RSI');
      const s = this.chart.addSeries(LineSeries, {
        color: C.series[1], lineWidth: 1, priceLineVisible: false, lastValueVisible: false,
        crosshairMarkerVisible: false, priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      }, pane);
      for (const lvl of [70, 30]) {
        s.createPriceLine({ price: lvl, color: alpha(C.text, 0.18), lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: '' });
      }
      add({ series: s, pane, label: `RSI(${cfg.rsi.period})`, color: C.series[1], values: () => this.calc.rsi, fmt: (v) => fmtNum(v, 2) });
    }

    const panes = this.chart.panes();
    panes[0]?.setStretchFactor(pane === 0 ? 1 : pane === 1 ? 3.2 : 2.6);
    for (let k = 1; k < panes.length; k++) panes[k].setStretchFactor(1);

    this.recompute();
    this.setAllIndicatorData();
    this.emitLegend();
  }

  private recompute(): void {
    const cfg = this.ind;
    const n = this.candles.length;
    if (!cfg || !n) return;
    const close = new Float64Array(n);
    const vol = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      close[i] = this.candles[i].c;
      vol[i] = this.candles[i].v;
    }
    const calc: Record<string, Float64Array> = { vol };
    if (cfg.ma.on) for (const p of cfg.ma.periods) calc[`ma${p}`] = sma(close, p);
    if (cfg.ema.on) for (const p of cfg.ema.periods) calc[`ema${p}`] = ema(close, p);
    if (cfg.boll.on) {
      const b = bollinger(close, cfg.boll.period, cfg.boll.mult);
      calc.bollUp = b.upper;
      calc.bollMid = b.mid;
      calc.bollLo = b.lower;
    }
    if (cfg.vol.on) calc.volMa = sma(vol, cfg.vol.maPeriod);
    if (cfg.macd.on) Object.assign(calc, macd(close, cfg.macd.fast, cfg.macd.slow, cfg.macd.signal));
    if (cfg.rsi.on) calc.rsi = rsi(close, cfg.rsi.period);
    this.calc = calc;
  }

  private point(d: IndDef, i: number): { time: UTCTimestamp; value: number; color?: string } | WhitespaceData<Time> {
    const time = ts(this.candles[i].time);
    const v = d.values()?.[i];
    if (v === undefined || !Number.isFinite(v)) return { time };
    return d.barColor ? { time, value: v, color: d.barColor(i) } : { time, value: v };
  }

  private setAllIndicatorData(): void {
    const n = this.candles.length;
    for (const d of this.defs) {
      const data = new Array(n);
      for (let i = 0; i < n; i++) data[i] = this.point(d, i);
      d.series.setData(data);
    }
  }

  // ---------------------------------------------------------------- legend / crosshair

  private onCrosshair = (p: MouseEventParams<Time>): void => {
    const inMain = p.point && p.paneIndex === 0 && this.cb.getTool() === 'cursor';
    this.tag.hover = inMain ? { x: p.point!.x, y: p.point!.y } : null;
    this.tag.requestUpdate();
    const idx = p.logical !== undefined ? Math.round(p.logical) : null;
    this.hoverIdx = idx !== null && idx >= 0 && idx < this.candles.length ? idx : null;
    this.emitLegend();
  };

  private emitLegend(): void {
    const n = this.candles.length;
    const i = this.hoverIdx ?? n - 1;
    const candle = this.candles[i] ?? null;
    const item = (d: IndDef): LegendItem => {
      const v = d.values()?.[i];
      return { label: d.label, color: d.color, value: v !== undefined && Number.isFinite(v) ? d.fmt(v) : '—' };
    };
    const panes = this.chart.panes();
    let top = 0;
    const paneLegends: PaneLegend[] = [];
    for (let k = 0; k < panes.length; k++) {
      if (k > 0) {
        paneLegends.push({
          top,
          title: this.paneTitles[k - 1] ?? '',
          items: this.defs.filter((d) => d.pane === k).map(item),
        });
      }
      top += panes[k].getHeight() + 1;
    }
    this.cb.onLegend({
      candle,
      prevClose: i > 0 ? this.candles[i - 1].c : null,
      main: this.defs.filter((d) => d.pane === 0).map(item),
      panes: paneLegends,
    });
  }

  // ---------------------------------------------------------------- drawings

  private logicalOfTime(t: number): number | null {
    const a = this.candles;
    const n = a.length;
    if (!n) return null;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (a[m].time < t) lo = m + 1;
      else hi = m;
    }
    if (lo < n && a[lo].time === t) return lo;
    if (lo === n) return n - 1 + (t - a[n - 1].time) / this.intervalSec;
    if (lo === 0) return (t - a[0].time) / this.intervalSec;
    return lo - 1 + (t - a[lo - 1].time) / (a[lo].time - a[lo - 1].time);
  }

  private timeOfLogical(l: number): number | null {
    const a = this.candles;
    const n = a.length;
    if (!n) return null;
    if (l >= 0 && l <= n - 1) return a[Math.round(l)].time;
    if (l > n - 1) return a[n - 1].time + Math.round(l - (n - 1)) * this.intervalSec;
    return a[0].time + Math.round(l) * this.intervalSec;
  }

  private coords(): Coords {
    return {
      toX: (time) => {
        const l = this.logicalOfTime(time);
        return l === null ? null : this.chart.timeScale().logicalToCoordinate(l as never);
      },
      toY: (price) => this.candleSeries.priceToCoordinate(price),
      toPt: (x, y) => {
        const l = this.chart.timeScale().coordinateToLogical(x);
        const price = this.candleSeries.coordinateToPrice(y);
        if (l === null || price === null) return null;
        const time = this.timeOfLogical(Math.round(l));
        return time === null ? null : { time, price };
      },
      bars: (t1, t2) => (this.logicalOfTime(t2) ?? 0) - (this.logicalOfTime(t1) ?? 0),
      priceDec: () => this.info?.priceDec ?? 2,
    };
  }

  lock(locked: boolean): void {
    if (locked === this.locked) return;
    this.locked = locked;
    this.chart.applyOptions({ handleScroll: !locked, handleScale: !locked });
  }

  setTool(tool: DrawingTool): void {
    this.lock(tool !== 'cursor');
    this.el.style.cursor = tool === 'cursor' ? '' : 'crosshair';
    // While drawing, a finger on the chart must draw instead of scrolling the page.
    this.el.style.touchAction = tool === 'cursor' ? '' : 'none';
  }

  private bindPointer(): void {
    const el = this.el;
    const local = (e: PointerEvent) => {
      const r = this.chart.chartElement().getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const inPane = x >= 0 && x <= this.chart.timeScale().width() && y >= 0 && y <= (this.chart.panes()[0]?.getHeight() ?? 0);
      return { x, y, inPane };
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const p = local(e);
      if (!p.inPane) return;
      if (this.drawings.pointerDown(p.x, p.y)) {
        el.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      const cursor = this.drawings.pointerMove(p.x, p.y, e.buttons);
      el.style.cursor = cursor ?? (this.cb.getTool() === 'cursor' ? '' : 'crosshair');
    };
    const up = (e: PointerEvent) => {
      this.drawings.pointerUp();
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    const leave = () => this.drawings.pointerLeave();
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.drawings.deleteSelected()) e.preventDefault();
      } else if (e.key === 'Escape') {
        this.drawings.cancel();
      }
    };
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointerleave', leave);
    window.addEventListener('keydown', key);
    this.cleanup.push(() => {
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointerleave', leave);
      window.removeEventListener('keydown', key);
    });
  }
}

function chartColors() {
  const crossLabel = alpha(C.accent, 0.18);
  return {
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: C.muted,
      panes: { separatorColor: C.line2, separatorHoverColor: alpha(C.accent, 0.25), enableResize: true },
    },
    grid: { vertLines: { visible: false }, horzLines: { color: alpha(C.text, 0.055) } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: alpha(C.text, 0.22), style: LineStyle.Dashed, labelBackgroundColor: mix(C.panel, crossLabel) },
      horzLine: { color: alpha(C.accent, 0.45), style: LineStyle.Dashed, labelBackgroundColor: mix(C.panel, crossLabel) },
    },
    rightPriceScale: { borderColor: C.line },
    timeScale: { borderColor: C.line },
  };
}

function candleColors() {
  return { upColor: C.up, downColor: C.down, wickUpColor: C.up, wickDownColor: C.down };
}

/** Flattens a translucent rgba() over a solid hex into a solid hex (crosshair labels must be opaque). */
function mix(base: string, over: string): string {
  const b = parseInt(base.slice(1), 16);
  const [r, g, bl, a] = over.slice(5, -1).split(',').map(Number);
  const ch = (shift: number, v: number) => Math.round(((b >> shift) & 255) * (1 - a) + v * a);
  return `#${[ch(16, r), ch(8, g), ch(0, bl)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function toBar(c: Candle) {
  return { time: ts(c.time), open: c.o, high: c.h, low: c.l, close: c.c };
}
