import { Index } from 'solid-js';
import { fmtClock, fmtNum, fmtQty } from '@/format';
import { live, trades } from '@/store';

export function Trades() {
  return (
    <section class="card side-card trades-card">
      <header class="card-head small">
        <span class="card-brand">Trades</span>
        <span class="card-meta">aggTrade</span>
      </header>
      <div class="tr-head">
        <span>Price ({live.info?.quote ?? '—'})</span>
        <span>Size ({live.info?.base ?? '—'})</span>
        <span>Time</span>
      </div>
      <div class="tr-body">
        <Index each={trades()}>
          {(t) => (
            <div class="tr-row" classList={{ buy: t().buy, sell: !t().buy }}>
              <span class="tr-p">{fmtNum(t().p, live.info?.priceDec ?? 2)}</span>
              <span>{fmtQty(t().q, live.info?.qtyDec ?? 3)}</span>
              <span class="dim">{fmtClock(t().t)}</span>
            </div>
          )}
        </Index>
      </div>
    </section>
  );
}
