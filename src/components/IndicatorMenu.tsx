import { For, Show, createSignal, onCleanup, onMount, type JSX } from 'solid-js';
import { Icon } from '@/components/icons';
import { setSettings, settings, type IndicatorSettings } from '@/store';

type Key = keyof IndicatorSettings;

const NumIn = (p: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void }) => (
  <input
    type="number"
    class="num-in"
    value={p.value}
    min={p.min ?? 1}
    max={p.max ?? 500}
    step={p.step ?? 1}
    onChange={(e) => {
      const v = Number(e.currentTarget.value);
      if (Number.isFinite(v) && v >= (p.min ?? 1)) p.onChange(v);
      else e.currentTarget.value = String(p.value);
    }}
  />
);

const PeriodList = (p: { key: 'ma' | 'ema' }) => (
  <div class="period-list">
    <For each={settings.indicators[p.key].periods}>
      {(v, i) => (
        <NumIn
          value={v}
          onChange={(n) => setSettings('indicators', p.key, 'periods', i(), n)}
        />
      )}
    </For>
    <Show when={settings.indicators[p.key].periods.length < 5}>
      <button type="button" class="mini" onClick={() => setSettings('indicators', p.key, 'periods', (a) => [...a, 50])}>+</button>
    </Show>
    <Show when={settings.indicators[p.key].periods.length > 1}>
      <button type="button" class="mini" onClick={() => setSettings('indicators', p.key, 'periods', (a) => a.slice(0, -1))}>−</button>
    </Show>
  </div>
);

const ROWS: { key: Key; name: string; kind: string; params: () => JSX.Element }[] = [
  { key: 'ma', name: 'MA', kind: 'Overlay', params: () => <PeriodList key="ma" /> },
  { key: 'ema', name: 'EMA', kind: 'Overlay', params: () => <PeriodList key="ema" /> },
  {
    key: 'boll', name: 'BOLL', kind: 'Overlay', params: () => (
      <div class="period-list">
        <NumIn value={settings.indicators.boll.period} onChange={(v) => setSettings('indicators', 'boll', 'period', v)} />
        <NumIn value={settings.indicators.boll.mult} step={0.5} min={0.5} max={10} onChange={(v) => setSettings('indicators', 'boll', 'mult', v)} />
      </div>
    ),
  },
  {
    key: 'vol', name: 'VOL', kind: 'Pane', params: () => (
      <div class="period-list">
        <NumIn value={settings.indicators.vol.maPeriod} onChange={(v) => setSettings('indicators', 'vol', 'maPeriod', v)} />
      </div>
    ),
  },
  {
    key: 'macd', name: 'MACD', kind: 'Pane', params: () => (
      <div class="period-list">
        <NumIn value={settings.indicators.macd.fast} onChange={(v) => setSettings('indicators', 'macd', 'fast', v)} />
        <NumIn value={settings.indicators.macd.slow} onChange={(v) => setSettings('indicators', 'macd', 'slow', v)} />
        <NumIn value={settings.indicators.macd.signal} onChange={(v) => setSettings('indicators', 'macd', 'signal', v)} />
      </div>
    ),
  },
  {
    key: 'rsi', name: 'RSI', kind: 'Pane', params: () => (
      <div class="period-list">
        <NumIn value={settings.indicators.rsi.period} onChange={(v) => setSettings('indicators', 'rsi', 'period', v)} />
      </div>
    ),
  },
];

export function IndicatorMenu() {
  const [open, setOpen] = createSignal(false);
  let root!: HTMLDivElement;
  const count = () => ROWS.filter((r) => settings.indicators[r.key].on).length;

  onMount(() => {
    const away = (e: PointerEvent) => {
      if (open() && !root.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    onCleanup(() => document.removeEventListener('pointerdown', away));
  });

  return (
    <div class="ind-menu" ref={root}>
      <button type="button" class="tool-btn" classList={{ on: open() }} onClick={() => setOpen(!open())}>
        <span class="btn-label">Indicators</span><span class="btn-label-short">Ind</span> <span class="count">{count()}</span> <Icon.chevron />
      </button>
      <Show when={open()}>
        <div class="sheet-backdrop" onClick={() => setOpen(false)} />
        <div class="popover ind-pop sheet" role="dialog" aria-label="Indicators">
          <div class="sheet-head">
            <span class="sheet-title">Indicators</span>
            <button type="button" class="sheet-close" aria-label="Close" onClick={() => setOpen(false)}>
              <Icon.close />
            </button>
          </div>
          <For each={ROWS}>
            {(r) => (
              <div class="ind-row">
                <label class="switch">
                  <input
                    type="checkbox"
                    checked={settings.indicators[r.key].on}
                    onChange={(e) => setSettings('indicators', r.key, 'on', e.currentTarget.checked)}
                  />
                  <span class="knob" />
                </label>
                <span class="ind-label">
                  <span class="ind-name">{r.name}</span>
                  <span class="ind-kind">{r.kind}</span>
                </span>
                {r.params()}
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
