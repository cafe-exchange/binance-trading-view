import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from 'solid-js';
import { ChartController, type Legend } from '@/chart/ChartController';
import { DepthChart } from '@/components/DepthChart';
import { DrawingToolbar } from '@/components/DrawingToolbar';
import { Icon } from '@/components/icons';
import { IndicatorMenu } from '@/components/IndicatorMenu';
import { PriceLadder } from '@/components/PriceLadder';
import { Seg } from '@/components/Seg';
import { startSession, type Session } from '@/data/session';
import { INTERVALS, fmtNum, fmtPct, intervalLabel, intervalShort } from '@/format';
import { live, setSettings, setTool, settings, tool } from '@/store';
import { applyTheme } from '@/theme';
import type { Interval } from '@/types';

export function ChartCard() {
  let host!: HTMLDivElement;
  let card!: HTMLElement;
  const [legend, setLegend] = createSignal<Legend | null>(null);
  const [full, setFull] = createSignal(false);
  const [splitY, setSplitY] = createSignal<number | null>(null);
  let ctl: ChartController | undefined;

  // Native Fullscreen API where supported; iPhone Safari has no element fullscreen, so fall back to
  // pinning the card over the viewport with CSS.
  const native = () => typeof card.requestFullscreen === 'function' && document.fullscreenEnabled;
  const toggleFull = () => {
    if (native()) {
      if (document.fullscreenElement) void document.exitFullscreen();
      else card.requestFullscreen().catch(() => setFull(true));
    } else {
      setFull(!full());
    }
  };

  onMount(() => {
    const onFsChange = () => setFull(document.fullscreenElement === card);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && full() && !document.fullscreenElement) setFull(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('keydown', onKey);
    onCleanup(() => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('keydown', onKey);
    });
  });

  onMount(() => {
    let session: Session | null = null;
    const c = new ChartController(host, {
      onNeedHistory: () => void session?.loadMoreHistory(),
      onLegend: setLegend,
      getTool: tool,
      setTool,
    });
    ctl = c;
    if (import.meta.env.DEV) (window as unknown as { __tv: ChartController }).__tv = c;

    createEffect(() => c.setIndicators(JSON.parse(JSON.stringify(settings.indicators))));
    createEffect(() => c.heatmap.setEnabled(settings.heatmap));
    createEffect(() => c.setTool(tool()));
    createEffect(
      on(
        () => [settings.theme, settings.upDown] as const,
        ([theme, dir]) => {
          applyTheme(theme, dir); // idempotent; guarantees C is current before the chart re-reads it
          c.applyColors();
        },
        { defer: true },
      ),
    );

    createEffect(
      on(
        () => [settings.market, settings.symbol, settings.interval] as const,
        ([market, symbol, interval]) => {
          c.drawings.load(`tv:drawings:${market}:${symbol}`);
          const s = startSession(market, symbol, interval, c);
          session = s;
          onCleanup(() => s.dispose());
        },
      ),
    );

    // Track where the last price sits on the chart so the ladder's ask/bid split follows it through
    // ticks, scrolls, zooms and autoscale. One coordinate lookup per frame; the signal dedupes.
    let raf = 0;
    const track = () => {
      raf = requestAnimationFrame(track);
      if (!settings.ladder || settings.view !== 'candles') return;
      const p = live.lastPrice;
      const y = p === null ? null : c.candleSeries.priceToCoordinate(p);
      setSplitY(y === null ? null : Math.round(y));
    };
    raf = requestAnimationFrame(track);

    onCleanup(() => {
      cancelAnimationFrame(raf);
      c.destroy();
    });
  });

  const dec = () => live.info?.priceDec ?? 2;
  const ohlc = () => {
    const l = legend();
    if (!l?.candle) return null;
    const c = l.candle;
    const base = l.prevClose ?? c.o;
    return { c, chg: ((c.c - base) / base) * 100, amp: ((c.h - c.l) / c.l) * 100, up: c.c >= c.o };
  };

  return (
    <section class="card chart-card" classList={{ full: full() }} ref={card}>
      <header class="card-head">
        <div class="card-title">
          <Icon.logo />
          <span class="card-brand">Binance</span>
          <span class="card-meta">
            {settings.symbol}
            {settings.market === 'futures' ? ' Perp' : ''} · {intervalLabel(settings.interval)}
          </span>
        </div>
        <span
          class="badge"
          classList={{ off: live.status !== 'live', err: live.status === 'error' }}
          title={live.error ?? undefined}
        >
          {live.status === 'live' ? 'Live' : live.status === 'error' ? 'Error' : 'Connecting'}
        </span>
      </header>

      <div class="chart-toolbar">
        <Seg<Interval>
          size="sm"
          class="intervals"
          value={settings.interval}
          onChange={(v) => setSettings('interval', v)}
          options={INTERVALS.map((i) => ({ value: i, label: intervalShort(i), title: intervalLabel(i) }))}
        />
        <div class="toolbar-right">
          <IndicatorMenu />
          <button
            type="button"
            class="tool-btn"
            classList={{ on: settings.heatmap }}
            onClick={() => setSettings('heatmap', !settings.heatmap)}
            title="Order-book liquidity heatmap"
          >
            <span class="dot" classList={{ lit: settings.heatmap }} /> <span class="btn-label">Heatmap</span><span class="btn-label-short">Heat</span>
          </button>
          <button
            type="button"
            class="tool-btn ladder-btn"
            classList={{ on: settings.ladder }}
            onClick={() => setSettings('ladder', !settings.ladder)}
            title="Price ladder beside the chart"
            aria-pressed={settings.ladder}
          >
            <span class="dot" classList={{ lit: settings.ladder }} /> DOM
          </button>
          <Seg
            size="sm"
            value={settings.view}
            onChange={(v) => setSettings('view', v)}
            options={[
              { value: 'candles', label: 'Candles' },
              { value: 'depth', label: 'Depth' },
            ]}
          />
          <button type="button" class="tool-btn icon" title="Back to latest price" onClick={() => ctl?.resetView()}>
            <Icon.reset />
          </button>
          <button
            type="button"
            class="tool-btn icon"
            classList={{ on: full() }}
            title={full() ? 'Exit full screen (Esc)' : 'Full screen'}
            aria-label={full() ? 'Exit full screen' : 'Full screen'}
            aria-pressed={full()}
            onClick={toggleFull}
          >
            <Show when={full()} fallback={<Icon.expand />}>
              <Icon.collapse />
            </Show>
          </button>
        </div>
      </div>

      <div class="chart-body">
        <Show when={settings.view === 'candles'}>
          <DrawingToolbar onClear={() => ctl?.drawings.clearAll()} />
        </Show>
        <div class="chart-stage">
          <div class="chart-host" ref={host} classList={{ hidden: settings.view !== 'candles' }} />
          <Show when={settings.view === 'candles'}>
            <div class="legend">
              <Show when={ohlc()}>
                {(o) => (
                  <div class="legend-row">
                    <span>O <b classList={{ up: o().up, down: !o().up }}>{fmtNum(o().c.o, dec())}</b></span>
                    <span>H <b classList={{ up: o().up, down: !o().up }}>{fmtNum(o().c.h, dec())}</b></span>
                    <span>L <b classList={{ up: o().up, down: !o().up }}>{fmtNum(o().c.l, dec())}</b></span>
                    <span>C <b classList={{ up: o().up, down: !o().up }}>{fmtNum(o().c.c, dec())}</b></span>
                    <span>Change <b classList={{ up: o().chg >= 0, down: o().chg < 0 }}>{fmtPct(o().chg)}</b></span>
                    <span>Range <b>{fmtPct(o().amp).replace('+', '')}</b></span>
                  </div>
                )}
              </Show>
              <div class="legend-row">
                <For each={legend()?.main ?? []}>
                  {(it) => (
                    <span style={{ color: it.color }}>
                      {it.label} <b>{it.value}</b>
                    </span>
                  )}
                </For>
              </div>
            </div>
            <For each={legend()?.panes ?? []}>
              {(p) => (
                <div class="legend pane-legend" style={{ top: `${p.top + 4}px` }}>
                  <div class="legend-row">
                    <For each={p.items}>
                      {(it) => (
                        <span style={{ color: it.color }}>
                          {it.label} <b>{it.value}</b>
                        </span>
                      )}
                    </For>
                  </div>
                </div>
              )}
            </For>
          </Show>
          <Show when={settings.view === 'depth'}>
            <DepthChart />
          </Show>
          <Show when={live.status === 'error'}>
            <div class="stage-msg err">
              <b>Could not load {settings.symbol}</b>
              <span>{live.error}</span>
            </div>
          </Show>
          <Show when={live.status !== 'error' && !live.info}>
            <div class="stage-msg">Loading {settings.symbol}…</div>
          </Show>
        </div>
        <Show when={settings.view === 'candles' && settings.ladder}>
          <PriceLadder splitY={splitY()} />
        </Show>
      </div>
    </section>
  );
}
