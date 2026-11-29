import { Show, createSignal } from 'solid-js';
import { Icon } from '@/components/icons';
import { Seg } from '@/components/Seg';
import { SymbolSearch } from '@/components/SymbolSearch';
import { ThemeMenu } from '@/components/ThemeMenu';
import { fmtCompact, fmtCountdown, fmtNum, fmtPct } from '@/format';
import { live, now, setSettings, settings } from '@/store';
import type { Market } from '@/types';

const Stat = (p: { label: string; value: string; class?: string; title?: string }) => (
  <div class="stat" title={p.title}>
    <span class="stat-label">{p.label}</span>
    <span class={`stat-value ${p.class ?? ''}`}>{p.value}</span>
  </div>
);

export function TopBar() {
  const [open, setOpen] = createSignal(false);
  const dec = () => live.info?.priceDec ?? 2;
  const t = () => live.ticker;
  const m = () => live.mark;

  return (
    <header class="topbar">
      <div class="brand-mark">
        <Icon.logo />
        <span>Trading&nbsp;View</span>
      </div>

      <Seg<Market>
        value={settings.market}
        onChange={(v) => setSettings({ market: v, bookGroup: 1 })}
        options={[
          { value: 'spot', label: 'Spot' },
          { value: 'futures', label: 'Futures' },
        ]}
      />

      <div class="symbol-picker">
        <button type="button" class="symbol-btn" onClick={() => setOpen(!open())} aria-expanded={open()}>
          <span class="symbol-name">{settings.symbol}</span>
          <Show when={settings.market === 'futures'}><span class="tagline">Perp</span></Show>
          <Icon.chevron />
        </button>
        <Show when={open()}>
          <SymbolSearch onClose={() => setOpen(false)} />
        </Show>
      </div>

      <div class="last-price" classList={{ up: live.lastDir >= 0, down: live.lastDir < 0 }}>
        {live.lastPrice !== null ? fmtNum(live.lastPrice, dec()) : '—'}
      </div>

      <div class="stats">
        <Stat
          label="24h Change"
          value={t() ? `${fmtNum(t()!.change, dec())} ${fmtPct(t()!.changePct)}` : '—'}
          class={t() ? (t()!.changePct >= 0 ? 'up' : 'down') : ''}
        />
        <Show when={settings.market === 'futures'}>
          <Stat label="Mark" value={m() ? fmtNum(m()!.mark, dec()) : '—'} />
          <Stat label="Index" value={m() ? fmtNum(m()!.index, dec()) : '—'} />
          <Stat
            label="Funding / Countdown"
            value={m() ? `${(m()!.funding * 100).toFixed(4)}% · ${fmtCountdown(m()!.nextFunding - now())}` : '—'}
            class={m() && m()!.funding < 0 ? 'down' : 'up'}
          />
        </Show>
        <Stat label="24h High" value={t() ? fmtNum(t()!.high, dec()) : '—'} />
        <Stat label="24h Low" value={t() ? fmtNum(t()!.low, dec()) : '—'} />
        <Stat label={`24h Vol (${live.info?.base ?? ''})`} value={t() ? fmtCompact(t()!.vol) : '—'} />
        <Stat label={`24h Vol (${live.info?.quote ?? ''})`} value={t() ? fmtCompact(t()!.quoteVol) : '—'} />
        <Show when={settings.market === 'futures'}>
          <Stat
            label={`Open Interest (${live.info?.base ?? ''})`}
            value={live.openInterest !== null ? fmtCompact(live.openInterest) : '—'}
          />
        </Show>
      </div>

      <ThemeMenu />
    </header>
  );
}
