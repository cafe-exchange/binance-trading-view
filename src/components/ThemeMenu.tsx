import { For, Show, createSignal, onCleanup, onMount } from 'solid-js';
import { Icon } from '@/components/icons';
import { setSettings, settings } from '@/store';
import { THEMES, type ThemeId, type UpDown } from '@/theme';

const DIRS: { value: UpDown; label: string }[] = [
  { value: 'green-up', label: 'Green up / Red down' },
  { value: 'red-up', label: 'Red up / Green down' },
];

/** Two little candles showing a palette's up and down colours. */
const Candles = (p: { up: string; down: string }) => (
  <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
    <path d="M7 3v16" stroke={p.up} stroke-width="1.5" />
    <rect x="4" y="6" width="6" height="9" rx="1" fill={p.up} />
    <path d="M15 4v15" stroke={p.down} stroke-width="1.5" />
    <rect x="12" y="8" width="6" height="8" rx="1" fill={p.down} />
  </svg>
);

export function ThemeMenu() {
  const [open, setOpen] = createSignal(false);
  let root!: HTMLDivElement;

  onMount(() => {
    const away = (e: PointerEvent) => {
      if (open() && !root.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    onCleanup(() => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    });
  });

  const dirColors = (d: UpDown) => {
    const { pos, neg } = THEMES[settings.theme].palette;
    return d === 'red-up' ? { up: neg, down: pos } : { up: pos, down: neg };
  };

  return (
    <div class="theme-menu" ref={root}>
      <button
        type="button"
        class="icon-btn"
        classList={{ on: open() }}
        aria-label="Colours"
        title="Colours"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <Icon.palette />
      </button>
      <Show when={open()}>
        <div class="sheet-backdrop" onClick={() => setOpen(false)} />
        <div class="popover theme-pop sheet" role="dialog" aria-label="Colours">
          <div class="sheet-head">
            <span class="sheet-title">Colours</span>
            <button type="button" class="sheet-close" aria-label="Close" onClick={() => setOpen(false)}>
              <Icon.close />
            </button>
          </div>

          <div class="theme-section">Theme</div>
          <div class="theme-grid" role="radiogroup" aria-label="Theme">
            <For each={Object.entries(THEMES) as [ThemeId, (typeof THEMES)[ThemeId]][]}>
              {([id, t]) => (
                <button
                  type="button"
                  role="radio"
                  class="theme-card"
                  aria-checked={settings.theme === id}
                  classList={{ active: settings.theme === id }}
                  style={{ background: t.palette.panel, color: t.palette.text, 'border-color': settings.theme === id ? t.palette.accent : undefined }}
                  onClick={() => setSettings('theme', id)}
                >
                  <span class="theme-swatch">
                    <i style={{ background: t.palette.accent }} />
                    <Candles up={t.palette.pos} down={t.palette.neg} />
                  </span>
                  <span>{t.label}</span>
                </button>
              )}
            </For>
          </div>

          <div class="theme-section">Up / down colour</div>
          <div class="theme-dirs" role="radiogroup" aria-label="Up and down colours">
            <For each={DIRS}>
              {(d) => (
                <button
                  type="button"
                  role="radio"
                  class="theme-dir"
                  aria-checked={settings.upDown === d.value}
                  classList={{ active: settings.upDown === d.value }}
                  onClick={() => setSettings('upDown', d.value)}
                >
                  <Candles {...dirColors(d.value)} />
                  <span>{d.label}</span>
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}
