import { For, type JSX } from 'solid-js';

interface Props<T extends string> {
  value: T;
  options: readonly { value: T; label: JSX.Element; title?: string }[];
  onChange: (v: T) => void;
  size?: 'md' | 'sm';
  class?: string;
}

/** QuantVPS-style segmented pill; the active option is filled lime. */
export function Seg<T extends string>(p: Props<T>) {
  return (
    <div class={`seg seg-${p.size ?? 'md'} ${p.class ?? ''}`} role="tablist">
      <For each={p.options}>
        {(o) => (
          <button
            type="button"
            role="tab"
            title={o.title}
            aria-selected={p.value === o.value}
            classList={{ active: p.value === o.value }}
            onClick={() => p.onChange(o.value)}
          >
            {o.label}
          </button>
        )}
      </For>
    </div>
  );
}
