import { onCleanup, onMount } from 'solid-js';
import { current } from '@/data/session';
import { fmtCompact, fmtNum } from '@/format';
import { live } from '@/store';
import { C, FONT_MONO, alpha } from '@/theme';

/** Cumulative depth chart of the live order book within ±RANGE of the mid price. */
const RANGE = 0.02;

export function DepthChart() {
  let canvas!: HTMLCanvasElement;
  let wrap!: HTMLDivElement;

  onMount(() => {
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let lastVer = -1;
    let lastAt = 0;
    let hover: { x: number; y: number } | null = null;
    let size = { w: 0, h: 0 };

    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      const dpr = devicePixelRatio || 1;
      size = { w: r.width, h: r.height };
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastVer = -1;
    });
    ro.observe(wrap);

    const draw = () => {
      const book = current.book;
      const { w, h } = size;
      ctx.clearRect(0, 0, w, h);
      if (!book?.synced || w < 50) return;
      const bids = book.sortedBids(4000);
      const asks = book.sortedAsks(4000);
      if (!bids.length || !asks.length) return;
      const mid = (bids[0][0] + asks[0][0]) / 2;
      const lo = mid * (1 - RANGE);
      const hi = mid * (1 + RANGE);
      const padB = 26;
      const padR = 70;
      const pw = w - padR;
      const ph = h - padB;

      const cumB: [number, number][] = [];
      let s = 0;
      for (const [p, q] of bids) {
        if (p < lo) break;
        s += q;
        cumB.push([p, s]);
      }
      const cumA: [number, number][] = [];
      s = 0;
      for (const [p, q] of asks) {
        if (p > hi) break;
        s += q;
        cumA.push([p, s]);
      }
      const maxQ = Math.max(cumB[cumB.length - 1]?.[1] ?? 0, cumA[cumA.length - 1]?.[1] ?? 0) * 1.08 || 1;
      const X = (p: number) => ((p - lo) / (hi - lo)) * pw;
      const Y = (q: number) => ph - (q / maxQ) * (ph - 12);

      // grid
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.font = `11px ${FONT_MONO}`;
      ctx.fillStyle = C.muted;
      ctx.textBaseline = 'middle';
      for (let k = 1; k <= 4; k++) {
        const q = (maxQ * k) / 4;
        const y = Math.round(Y(q)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(pw, y);
        ctx.stroke();
        ctx.fillText(fmtCompact(q), pw + 8, y);
      }
      const dec = live.info?.priceDec ?? 2;
      ctx.textAlign = 'center';
      for (let k = 0; k <= 4; k++) {
        const p = lo + ((hi - lo) * k) / 4;
        ctx.fillText(fmtNum(p, dec), Math.min(pw - 40, Math.max(40, X(p))), h - 12);
      }
      ctx.textAlign = 'left';

      const area = (pts: [number, number][], color: string, side: 'bid' | 'ask') => {
        if (!pts.length) return;
        ctx.beginPath();
        ctx.moveTo(X(pts[0][0]), ph);
        let prevY = ph;
        for (const [p, q] of pts) {
          const x = X(p);
          ctx.lineTo(x, prevY);
          prevY = Y(q);
          ctx.lineTo(x, prevY);
        }
        const endX = side === 'bid' ? 0 : pw;
        ctx.lineTo(endX, prevY);
        ctx.lineTo(endX, ph);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, 0, 0, ph);
        g.addColorStop(0, alpha(color, 0.35));
        g.addColorStop(1, alpha(color, 0.04));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      };
      area(cumB, C.up, 'bid');
      area(cumA, C.down, 'ask');

      // mid marker
      const mx = Math.round(X(mid)) + 0.5;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = alpha(C.accent, 0.6);
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, ph);
      ctx.stroke();
      ctx.setLineDash([]);

      if (hover && hover.x < pw && hover.y < ph) {
        const p = lo + (hover.x / pw) * (hi - lo);
        const side = p <= mid ? cumB : cumA;
        let q = 0;
        for (const [lp, lq] of side) {
          if (p <= mid ? lp >= p : lp <= p) q = lq;
          else break;
        }
        const text = `${fmtNum(p, dec)} · Σ ${fmtCompact(q)}`;
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.moveTo(hover.x + 0.5, 0);
        ctx.lineTo(hover.x + 0.5, ph);
        ctx.stroke();
        ctx.font = `500 12px ${FONT_MONO}`;
        const tw = ctx.measureText(text).width + 20;
        const bx = hover.x + tw + 14 > pw ? hover.x - tw - 10 : hover.x + 10;
        const by = Math.max(4, hover.y - 30);
        ctx.beginPath();
        ctx.roundRect(bx, by, tw, 24, 7);
        ctx.fillStyle = 'rgba(14,22,6,0.92)';
        ctx.fill();
        ctx.strokeStyle = C.accent;
        ctx.stroke();
        ctx.fillStyle = C.accent;
        ctx.fillText(text, bx + 10, by + 12.5);
      }
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const ver = current.book?.version ?? -1;
      if (ver === lastVer || t - lastAt < 150) return;
      lastVer = ver;
      lastAt = t;
      draw();
    };
    raf = requestAnimationFrame(loop);

    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      hover = { x: e.clientX - r.left, y: e.clientY - r.top };
      lastVer = -1;
    };
    const leave = () => {
      hover = null;
      lastVer = -1;
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);
    onCleanup(() => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    });
  });

  return (
    <div class="depth-wrap" ref={wrap}>
      <canvas ref={canvas} />
    </div>
  );
}
