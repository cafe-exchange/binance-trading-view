import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { fetchSymbolList } from '@/api/binance';
import { Icon } from '@/components/icons';
import { fmtCompact, fmtNum, fmtPct } from '@/format';
import { selectSymbol, settings, toggleFavorite } from '@/store';
import type { Market, SymbolListItem } from '@/types';

const cache = new Map<Market, { at: number; list: SymbolListItem[] }>();

async function loadList(market: Market): Promise<SymbolListItem[]> {
  const hit = cache.get(market);
  if (hit && Date.now() - hit.at < 60_000) return hit.list;
  const list = await fetchSymbolList(market);
  list.sort((a, b) => b.quoteVol - a.quoteVol);
  cache.set(market, { at: Date.now(), list });
  return list;
}

const QUOTES = ['USDT', 'USDC', 'FDUSD', 'BTC', 'ETH', 'BNB'];

function decOf(p: number): number {
  if (p >= 1000) return 2;
  if (p >= 1) return 4;
  if (p >= 0.01) return 5;
  return 8;
}

export function SymbolSearch(p: { onClose: () => void }) {
  const [q, setQ] = createSignal('');
  const [tab, setTab] = createSignal<string>('USDT');
  const [list] = createResource(() => settings.market, loadList);
  let input!: HTMLInputElement;
  let root!: HTMLDivElement;

  onMount(() => {
    // On touch devices, don't pop the keyboard over the list straight away.
    if (!matchMedia('(pointer: coarse)').matches) input.focus();
    const away = (e: PointerEvent) => {
      if (!root.contains(e.target as Node)) p.onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    setTimeout(() => document.addEventListener('pointerdown', away), 0);
    document.addEventListener('keydown', esc);
    onCleanup(() => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    });
  });

  const rows = createMemo(() => {
    const all = list() ?? [];
    const query = q().trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    let out: SymbolListItem[];
    if (query) out = all.filter((s) => s.symbol.includes(query));
    else if (tab() === '★') out = all.filter((s) => settings.favorites.includes(s.symbol));
    else out = all.filter((s) => s.symbol.endsWith(tab()));
    return out.slice(0, 200);
  });

  const choose = (symbol: string) => {
    selectSymbol(symbol);
    p.onClose();
  };

  return (
    <>
    <div class="sheet-backdrop" />
    <div class="search-pop sheet" ref={root} role="dialog" aria-label="Select symbol">
      <div class="search-top">
      <label class="search-input">
        <Icon.search />
        <input
          ref={input}
          value={q()}
          placeholder="Search symbol, e.g. BTC, PEPE…"
          spellcheck={false}
          autocomplete="off"
          onInput={(e) => setQ(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const first = rows()[0];
              const typed = q().trim().toUpperCase();
              if (first) choose(first.symbol);
              else if (typed) choose(typed);
            }
          }}
        />
      </label>
        <button type="button" class="sheet-close" aria-label="Close" onClick={p.onClose}>
          <Icon.close />
        </button>
      </div>
      <div class="search-tabs">
        <For each={['★', ...QUOTES]}>
          {(t) => (
            <button type="button" classList={{ active: tab() === t && !q() }} onClick={() => { setTab(t); setQ(''); }}>
              {t}
            </button>
          )}
        </For>
      </div>
      <div class="search-head">
        <span>Symbol</span>
        <span>Price</span>
        <span>24h</span>
        <span>Vol</span>
      </div>
      <div class="search-list">
        <Show when={!list.loading} fallback={<div class="search-empty">Loading symbols…</div>}>
          <Show when={!list.error} fallback={<div class="search-empty">Could not load the symbol list</div>}>
            <Show when={rows().length} fallback={<div class="search-empty">No results</div>}>
              <For each={rows()}>
                {(s) => (
                  <div
                    class="search-row"
                    classList={{ current: s.symbol === settings.symbol }}
                    onClick={() => choose(s.symbol)}
                  >
                    <span class="sym">
                      <button
                        type="button"
                        class="fav"
                        aria-label="Favorite"
                        onClick={(e) => { e.stopPropagation(); toggleFavorite(s.symbol); }}
                      >
                        <Icon.star on={settings.favorites.includes(s.symbol)} />
                      </button>
                      {s.symbol}
                      <Show when={settings.market === 'futures'}><em>Perp</em></Show>
                    </span>
                    <span class="num">{fmtNum(s.last, decOf(s.last))}</span>
                    <span class="num" classList={{ up: s.changePct >= 0, down: s.changePct < 0 }}>{fmtPct(s.changePct)}</span>
                    <span class="num dim">{fmtCompact(s.quoteVol)}</span>
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </Show>
      </div>
    </div>
    </>
  );
}
