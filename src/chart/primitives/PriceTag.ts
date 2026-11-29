import type { IPrimitivePaneView } from 'lightweight-charts';
import { fmtCountdown, fmtNum, fmtPct } from '@/format';
import { C, FONT_MONO, alpha } from '@/theme';
import { BasePrimitive, MediaView, roundRect, type MediaScope } from '@/chart/primitives/base';

/**
 * Last-price pill on the price axis (price plus time left in the candle), a dashed line across
 * the pane, and the crosshair pill "+0.12% · 612.35" in QuantVPS style.
 */
export class PriceTagPrimitive extends BasePrimitive {
  price: number | null = null;
  closeAt = 0;
  priceDec = 2;
  hover: { x: number; y: number } | null = null;
  private readonly pane: IPrimitivePaneView[];
  private readonly axis: IPrimitivePaneView[];

  constructor() {
    super();
    this.pane = [new MediaView((s) => this.drawPane(s), 'top')];
    this.axis = [new MediaView((s) => this.drawAxis(s), 'top')];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.pane;
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this.axis;
  }

  private y(): number | null {
    if (this.price === null || !this.series) return null;
    return this.series.priceToCoordinate(this.price);
  }

  private drawPane({ context: ctx, mediaSize }: MediaScope): void {
    const y = this.y();
    ctx.font = `500 12px ${FONT_MONO}`;
    if (y !== null && y >= 0 && y <= mediaSize.height) {
      ctx.save();
      ctx.strokeStyle = alpha(C.accent, 0.7);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(mediaSize.width, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.restore();
    }

    const h = this.hover;
    if (!h || !this.series || this.price === null) return;
    const p = this.series.coordinateToPrice(h.y);
    if (p === null) return;
    const pct = ((p - this.price) / this.price) * 100;
    const text = `${fmtPct(pct)} · ${fmtNum(p, this.priceDec)}`;
    const w = ctx.measureText(text).width + 20;
    const ph = 24;
    // Sit left of the cursor; flip right when there is no room.
    let x = h.x - w - 14;
    if (x < 6) x = h.x + 14;
    const top = Math.max(2, Math.min(mediaSize.height - ph - 2, h.y - ph / 2));
    roundRect(ctx, x, top, w, ph, 7);
    ctx.fillStyle = alpha(C.panel, 0.92);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = C.accent;
    ctx.stroke();
    ctx.fillStyle = C.accent;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 10, top + ph / 2 + 0.5);
  }

  private drawAxis({ context: ctx, mediaSize }: MediaScope): void {
    const y = this.y();
    if (y === null || this.price === null) return;
    const left = Date.now() < this.closeAt ? fmtCountdown(this.closeAt - Date.now()) : '';
    const short = left.startsWith('00:') ? left.slice(3) : left;
    const h = short ? 36 : 22;
    const w = mediaSize.width - 6;
    const top = Math.max(0, Math.min(mediaSize.height - h, y - 11));
    roundRect(ctx, 3, top, w, h, 6);
    ctx.fillStyle = C.accent;
    ctx.fill();
    ctx.fillStyle = C.accentInk;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.fillText(fmtNum(this.price, this.priceDec), 3 + w / 2, top + 11.5);
    if (short) {
      ctx.font = `500 11px ${FONT_MONO}`;
      ctx.fillStyle = alpha(C.accentInk, 0.7);
      ctx.fillText(short, 3 + w / 2, top + 26);
    }
    ctx.textAlign = 'left';
  }
}
