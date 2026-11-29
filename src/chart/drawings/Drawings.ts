import type { IPrimitivePaneView } from 'lightweight-charts';
import { fmtNum, fmtPct } from '@/format';
import type { DrawingTool } from '@/store';
import { C, FONT_MONO, alpha } from '@/theme';
import { BasePrimitive, MediaView, roundRect, type MediaScope } from '@/chart/primitives/base';

export type DrawingType = Exclude<DrawingTool, 'cursor'>;

export interface Pt {
  /** Chart time in seconds. */
  time: number;
  price: number;
}

export interface Drawing {
  id: string;
  type: DrawingType;
  a: Pt;
  b: Pt;
}

export interface Coords {
  toX(time: number): number | null;
  toY(price: number): number | null;
  toPt(x: number, y: number): Pt | null;
  /** Number of bars between two chart times (may be fractional). */
  bars(t1: number, t2: number): number;
  priceDec(): number;
}

type Handle = 'a' | 'b' | 'body';
interface Hit { id: string; handle: Handle }

const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const TOL = 6;
const SINGLE_POINT: DrawingType[] = ['hline', 'vline'];

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Extend the segment a→b past b to the pane edge. */
function rayEnd(x1: number, y1: number, x2: number, y2: number, w: number, h: number): [number, number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (!dx && !dy) return [x2, y2];
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (w - x1) / dx);
  if (dx < 0) t = Math.min(t, -x1 / dx);
  if (dy > 0) t = Math.min(t, (h - y1) / dy);
  if (dy < 0) t = Math.min(t, -y1 / dy);
  return [x1 + dx * t, y1 + dy * t];
}

/**
 * Renders and edits user drawings on the main pane. Creation supports both drag-to-draw and
 * click–move–click. Drawings persist per market+symbol in localStorage.
 */
export class DrawingLayer extends BasePrimitive {
  drawings: Drawing[] = [];
  selected: string | null = null;
  private draft: Drawing | null = null;
  private draftMoved = false;
  private drag: { hit: Hit; start: Pt; orig: Drawing } | null = null;
  private hovered: Hit | null = null;
  private storageKey = '';
  private size = { w: 0, h: 0 };
  private readonly views: IPrimitivePaneView[];

  constructor(
    private readonly coords: Coords,
    private readonly getTool: () => DrawingTool,
    private readonly setTool: (t: DrawingTool) => void,
    private readonly lockChart: (locked: boolean) => void,
  ) {
    super();
    this.views = [new MediaView((s) => this.draw(s), 'top')];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  load(key: string): void {
    this.storageKey = key;
    this.selected = null;
    this.draft = null;
    try {
      this.drawings = JSON.parse(localStorage.getItem(key) ?? '[]') as Drawing[];
    } catch {
      this.drawings = [];
    }
    this.requestUpdate();
  }

  private save(): void {
    if (!this.storageKey) return;
    const keep = this.drawings.filter((d) => d.type !== 'measure');
    localStorage.setItem(this.storageKey, JSON.stringify(keep));
  }

  clearAll(): void {
    this.drawings = [];
    this.selected = null;
    this.draft = null;
    this.save();
    this.requestUpdate();
  }

  deleteSelected(): boolean {
    if (!this.selected) return false;
    this.drawings = this.drawings.filter((d) => d.id !== this.selected);
    this.selected = null;
    this.save();
    this.requestUpdate();
    return true;
  }

  cancel(): void {
    if (this.draft) {
      this.draft = null;
      this.setTool('cursor');
    }
    this.select(null);
  }

  private select(id: string | null): void {
    // A measurement disappears once it is no longer selected, as in TradingView.
    if (this.selected !== id) {
      this.drawings = this.drawings.filter((d) => d.type !== 'measure' || d.id === id);
    }
    this.selected = id;
    this.requestUpdate();
  }

  // ---- pointer handling (coordinates relative to the main pane) ----

  /** @returns true when the event was consumed. */
  pointerDown(x: number, y: number): boolean {
    const tool = this.getTool();
    const pt = this.coords.toPt(x, y);
    if (!pt) return false;
    if (this.draft) {
      this.finishDraft();
      return true;
    }
    if (tool !== 'cursor') {
      const d: Drawing = { id: crypto.randomUUID(), type: tool, a: pt, b: { ...pt } };
      if (SINGLE_POINT.includes(tool)) {
        this.drawings.push(d);
        this.setTool('cursor');
        this.select(d.id);
        this.save();
        return true;
      }
      this.draft = d;
      this.draftMoved = false;
      this.select(null);
      return true;
    }
    const hit = this.hitAt(x, y);
    if (hit) {
      // Touch has no hover, so lock panning here before the chart sees the drag.
      this.lockChart(true);
      this.select(hit.id);
      const orig = this.drawings.find((d) => d.id === hit.id)!;
      this.drag = { hit, start: pt, orig: structuredClone(orig) };
      return true;
    }
    this.select(null);
    return false;
  }

  pointerMove(x: number, y: number, buttons: number): string | null {
    const pt = this.coords.toPt(x, y);
    if (this.draft && pt) {
      if (buttons) this.draftMoved = true;
      this.draft.b = pt;
      this.requestUpdate();
      return 'crosshair';
    }
    if (this.drag && pt) {
      const { hit, start, orig } = this.drag;
      const d = this.drawings.find((v) => v.id === hit.id);
      if (!d) return null;
      if (hit.handle === 'a') d.a = pt;
      else if (hit.handle === 'b') d.b = pt;
      else {
        const dt = pt.time - start.time;
        const dp = pt.price - start.price;
        d.a = { time: orig.a.time + dt, price: orig.a.price + dp };
        d.b = { time: orig.b.time + dt, price: orig.b.price + dp };
      }
      this.requestUpdate();
      return 'grabbing';
    }
    if (this.getTool() !== 'cursor') {
      this.lockChart(true);
      return 'crosshair';
    }
    const hit = this.hitAt(x, y);
    const changed = hit?.id !== this.hovered?.id || hit?.handle !== this.hovered?.handle;
    this.hovered = hit;
    this.lockChart(!!hit);
    if (changed) this.requestUpdate();
    return hit ? (hit.handle === 'body' ? 'move' : 'pointer') : null;
  }

  pointerUp(): void {
    if (this.draft && this.draftMoved) this.finishDraft();
    if (this.drag) {
      this.drag = null;
      this.save();
    }
  }

  pointerLeave(): void {
    if (this.hovered) {
      this.hovered = null;
      this.requestUpdate();
    }
    if (!this.draft && !this.drag) this.lockChart(this.getTool() !== 'cursor');
  }

  private finishDraft(): void {
    const d = this.draft!;
    this.draft = null;
    this.drawings.push(d);
    this.setTool('cursor');
    this.select(d.id);
    this.save();
  }

  private screen(d: Drawing) {
    const { toX, toY } = this.coords;
    return { x1: toX(d.a.time), y1: toY(d.a.price), x2: toX(d.b.time), y2: toY(d.b.price) };
  }

  private hitAt(x: number, y: number): Hit | null {
    const { w, h } = this.size;
    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const d = this.drawings[i];
      const { x1, y1, x2, y2 } = this.screen(d);
      if (d.type === 'hline') {
        if (y1 !== null && Math.abs(y - y1) <= TOL) return { id: d.id, handle: 'body' };
        continue;
      }
      if (d.type === 'vline') {
        if (x1 !== null && Math.abs(x - x1) <= TOL) return { id: d.id, handle: 'body' };
        continue;
      }
      if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
      if (Math.hypot(x - x1, y - y1) <= TOL + 2) return { id: d.id, handle: 'a' };
      if (Math.hypot(x - x2, y - y2) <= TOL + 2) return { id: d.id, handle: 'b' };
      let near = false;
      switch (d.type) {
        case 'trend':
          near = distToSegment(x, y, x1, y1, x2, y2) <= TOL;
          break;
        case 'ray': {
          const [ex, ey] = rayEnd(x1, y1, x2, y2, w, h);
          near = distToSegment(x, y, x1, y1, ex, ey) <= TOL;
          break;
        }
        case 'rect':
        case 'measure': {
          const l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), b = Math.max(y1, y2);
          near = x >= l - TOL && x <= r + TOL && y >= t - TOL && y <= b + TOL;
          break;
        }
        case 'fib': {
          const l = Math.min(x1, x2), r = Math.max(x1, x2);
          if (x >= l - TOL && x <= r + TOL) {
            near = FIB.some((f) => {
              const ly = this.coords.toY(d.b.price + (d.a.price - d.b.price) * f);
              return ly !== null && Math.abs(y - ly) <= TOL;
            });
          }
          break;
        }
      }
      if (near) return { id: d.id, handle: 'body' };
    }
    return null;
  }

  // ---- rendering ----

  private draw({ context: ctx, mediaSize }: MediaScope): void {
    this.size = { w: mediaSize.width, h: mediaSize.height };
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.font = `500 11px ${FONT_MONO}`;
    ctx.textBaseline = 'middle';
    for (const d of this.drawings) this.drawOne(ctx, d, d.id === this.selected || d.id === this.hovered?.id);
    if (this.draft) this.drawOne(ctx, this.draft, true);
    ctx.restore();
  }

  private label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, ink: string): void {
    const w = ctx.measureText(text).width + 12;
    roundRect(ctx, x, y - 10, w, 20, 5);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(text, x + 6, y + 0.5);
  }

  private handle(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = C.panel;
    ctx.fill();
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  private drawOne(ctx: CanvasRenderingContext2D, d: Drawing, active: boolean): void {
    const { w, h } = this.size;
    const dec = this.coords.priceDec();
    const { x1, y1, x2, y2 } = this.screen(d);
    const stroke = active ? C.accent : alpha(C.accent, 0.85);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);

    if (d.type === 'hline') {
      if (y1 === null) return;
      ctx.beginPath();
      ctx.moveTo(0, y1);
      ctx.lineTo(w, y1);
      ctx.stroke();
      this.label(ctx, fmtNum(d.a.price, dec), 8, y1, alpha(C.accent, 0.18), C.accent);
      if (active && x1 !== null) this.handle(ctx, x1, y1);
      return;
    }
    if (d.type === 'vline') {
      if (x1 === null) return;
      ctx.beginPath();
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, h);
      ctx.stroke();
      if (active && y1 !== null) this.handle(ctx, x1, y1);
      return;
    }
    if (x1 === null || y1 === null || x2 === null || y2 === null) return;

    switch (d.type) {
      case 'trend':
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        break;
      case 'ray': {
        const [ex, ey] = rayEnd(x1, y1, x2, y2, w, h);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        break;
      }
      case 'rect':
        ctx.fillStyle = alpha(C.accent, 0.08);
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        break;
      case 'fib': {
        const l = Math.min(x1, x2);
        const r = Math.max(x1, x2);
        let prevY: number | null = null;
        FIB.forEach((f, i) => {
          const price = d.b.price + (d.a.price - d.b.price) * f;
          const y = this.coords.toY(price);
          if (y === null) return;
          if (prevY !== null) {
            ctx.fillStyle = alpha(i % 2 ? C.accent : C.text, 0.05);
            ctx.fillRect(l, Math.min(prevY, y), r - l, Math.abs(y - prevY));
          }
          prevY = y;
          ctx.strokeStyle = f === 0 || f === 1 ? C.accent : alpha(C.accent, 0.55);
          ctx.beginPath();
          ctx.moveTo(l, y);
          ctx.lineTo(r, y);
          ctx.stroke();
          ctx.fillStyle = C.muted;
          ctx.fillText(`${f} (${fmtNum(price, dec)})`, r + 6, y);
        });
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = alpha(C.accent, 0.4);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        break;
      }
      case 'measure': {
        const up = d.b.price >= d.a.price;
        const col = up ? C.accent : C.down;
        ctx.fillStyle = alpha(col, 0.12);
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        ctx.strokeStyle = alpha(col, 0.8);
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1, y2);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const dp = d.b.price - d.a.price;
        const bars = Math.round(this.coords.bars(d.a.time, d.b.time));
        const text = `${dp >= 0 ? '+' : '−'}${fmtNum(Math.abs(dp), dec)} (${fmtPct((dp / d.a.price) * 100)}) · ${bars} bars`;
        const tw = ctx.measureText(text).width + 12;
        const lx = (x1 + x2) / 2 - tw / 2;
        const ly = up ? Math.min(y1, y2) - 16 : Math.max(y1, y2) + 16;
        this.label(ctx, text, lx, ly, col, C.accentInk);
        break;
      }
    }
    if (active) {
      this.handle(ctx, x1, y1);
      this.handle(ctx, x2, y2);
    }
  }
}
