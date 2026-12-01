import { Index, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import { ladderLayout } from '@/data/session';
import { fmtNum, fmtQty } from '@/format';
import { ladderView, live } from '@/store';

const ROW_H = 24;

/**
 * QuantVPS-style price ladder docked beside the chart: asks above, bids below, one row per tick
 * level. Each size sits in a box whose width tracks the level's size; the row trading at the last
 * price is highlighted. The ask/bid split follows `splitY`, the last price's y on the chart (the
 * ladder and the chart share the same top edge), so the touch lines up with the price tag.
 */
export function PriceLadder(p: { splitY: number | null }) {
  let el!: HTMLDivElement;
  const [height, setHeight] = createSignal(0);

  onMount(() => {
    const ro = new ResizeObserver(() => {
      const h = el.clientHeight;
      setHeight(h);
      // Either side may need to fill almost the whole height when the price nears an edge.
      ladderLayout.rows = Math.max(3, Math.ceil(h / ROW_H) + 1);
    });
    ro.observe(el);
    onCleanup(() => {
      ro.disconnect();
      ladderLayout.rows = 0;
    });
  });

  /** Height of the ask half, kept at least one row on each side. */
  const askH = () => {
    const h = height();
    const y = p.splitY ?? h / 2;
    return Math.round(Math.min(Math.max(y, ROW_H), Math.max(ROW_H, h - ROW_H)));
  };

  const view = createMemo(() => {
    const v = ladderView();
    const max = Math.max(0, ...v.asks.map((r) => r.qty), ...v.bids.map((r) => r.qty));
    return { asks: v.asks.slice().reverse(), bids: v.bids, max };
  });
  const pDec = () => live.info?.priceDec ?? 2;
  const qDec = () => live.info?.qtyDec ?? 3;

  const row = (side: 'ask' | 'bid') => (r: () => { price: number; qty: number }) => (
    <div class={`lad-row ${side}`} classList={{ last: live.lastPrice === r().price }}>
      <span class="lad-p">{fmtNum(r().price, pDec())}</span>
      <span class="lad-q">
        <i style={{ width: `${view().max ? Math.max(28, (r().qty / view().max) * 100) : 0}%` }} />
        <span>{fmtQty(r().qty, qDec())}</span>
      </span>
    </div>
  );

  return (
    <div class="ladder" ref={el} aria-label="Price ladder">
      <div class="lad-side asks" style={{ height: `${askH()}px` }}>
        <Index each={view().asks}>{row('ask')}</Index>
      </div>
      <div class="lad-side bids">
        <Index each={view().bids}>{row('bid')}</Index>
      </div>
    </div>
  );
}
