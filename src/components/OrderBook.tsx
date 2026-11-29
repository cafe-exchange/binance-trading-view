import { For, Index, Show, createMemo, onCleanup, onMount } from 'solid-js';
import { Icon } from '@/components/icons';
import { bookLayout } from '@/data/session';
import { decimalsOf, fmtNum, fmtQty } from '@/format';
import { bookView, live, setSettings, settings } from '@/store';
import type { BookRow } from '@/types';

const ROW_H = 21;
const GROUPS = [1, 10, 100, 1000];

function Row(p: { row: BookRow; side: 'ask' | 'bid'; maxQty: number; maxCum: number; pDec: number; qDec: number }) {
  return (
    <div class={`ob-row ${p.side}`}>
      <i class="ob-depth" style={{ width: `${p.maxCum ? (p.row.cum / p.maxCum) * 100 : 0}%` }} />
      <span class="ob-p">{fmtNum(p.row.price, p.pDec)}</span>
      <span class="ob-q">
        <i style={{ width: `${p.maxQty ? Math.max(6, (p.row.qty / p.maxQty) * 100) : 0}%` }} />
        <span>{fmtQty(p.row.qty, p.qDec)}</span>
      </span>
      <span class="ob-t">{fmtQty(p.row.cum, p.qDec)}</span>
    </div>
  );
}

export function OrderBook() {
  let body!: HTMLDivElement;

  onMount(() => {
    const ro = new ResizeObserver(() => {
      const h = body.clientHeight;
      bookLayout.rows = Math.max(4, Math.floor((h - 44) / ROW_H / 2));
    });
    ro.observe(body);
    onCleanup(() => ro.disconnect());
  });

  const pDec = () => {
    const tick = live.info?.tickSize ?? 0.01;
    return Math.max(0, decimalsOf(tick * settings.bookGroup));
  };
  const qDec = () => live.info?.qtyDec ?? 3;

  const view = createMemo(() => {
    const v = bookView();
    const maxQty = Math.max(0, ...v.asks.map((r) => r.qty), ...v.bids.map((r) => r.qty));
    return { ...v, asksTop: v.asks.slice().reverse(), maxQty };
  });

  const groups = () => {
    const tick = live.info?.tickSize ?? 0.01;
    return GROUPS.map((g) => ({ g, label: fmtNum(tick * g, Math.max(0, decimalsOf(tick * g))) }));
  };

  return (
    <section class="card side-card book-card">
      <header class="card-head small">
        <span class="card-brand">Order Book</span>
        <div class="ob-controls">
          <button type="button" classList={{ active: settings.bookMode === 'both' }} title="Bids and asks" onClick={() => setSettings('bookMode', 'both')}><Icon.bookBoth /></button>
          <button type="button" classList={{ active: settings.bookMode === 'bids' }} title="Bids only" onClick={() => setSettings('bookMode', 'bids')}><Icon.bookBids /></button>
          <button type="button" classList={{ active: settings.bookMode === 'asks' }} title="Asks only" onClick={() => setSettings('bookMode', 'asks')}><Icon.bookAsks /></button>
          <select
            class="ob-group"
            value={settings.bookGroup}
            onChange={(e) => setSettings('bookGroup', Number(e.currentTarget.value))}
            aria-label="Price grouping"
          >
            <For each={groups()}>{(o) => <option value={o.g} selected={settings.bookGroup === o.g}>{o.label}</option>}</For>
          </select>
        </div>
      </header>
      <div class="ob-head">
        <span>Price ({live.info?.quote ?? '—'})</span>
        <span>Size ({live.info?.base ?? '—'})</span>
        <span>Total</span>
      </div>
      <div class="ob-body" ref={body} classList={{ [`mode-${settings.bookMode}`]: true }}>
        <Show when={settings.bookMode !== 'bids'}>
          <div class="ob-side asks">
            <Index each={view().asksTop}>
              {(r) => <Row row={r()} side="ask" maxQty={view().maxQty} maxCum={view().maxCum} pDec={pDec()} qDec={qDec()} />}
            </Index>
          </div>
        </Show>
        <div class="ob-mid" classList={{ up: live.lastDir >= 0, down: live.lastDir < 0 }}>
          <span class="ob-last">
            {live.lastPrice !== null ? fmtNum(live.lastPrice, live.info?.priceDec ?? 2) : '—'}
            <span class="arrow">{live.lastDir < 0 ? '↓' : '↑'}</span>
          </span>
          <Show
            when={settings.market === 'futures' && live.mark}
            fallback={<span class="ob-spread">Spread {fmtNum(view().spread, live.info?.priceDec ?? 2)}</span>}
          >
            <span class="ob-spread" title="Mark price">Mark {fmtNum(live.mark!.mark, live.info?.priceDec ?? 2)}</span>
          </Show>
        </div>
        <Show when={settings.bookMode !== 'asks'}>
          <div class="ob-side bids">
            <Index each={view().bids}>
              {(r) => <Row row={r()} side="bid" maxQty={view().maxQty} maxCum={view().maxCum} pDec={pDec()} qDec={qDec()} />}
            </Index>
          </div>
        </Show>
      </div>
    </section>
  );
}
