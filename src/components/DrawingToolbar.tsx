import { For, type JSX } from 'solid-js';
import { Icon } from '@/components/icons';
import { setTool, tool, type DrawingTool } from '@/store';

const TOOLS: { id: DrawingTool; title: string; icon: () => JSX.Element }[] = [
  { id: 'cursor', title: 'Cursor (Esc)', icon: Icon.cursor },
  { id: 'trend', title: 'Trend line', icon: Icon.trend },
  { id: 'ray', title: 'Ray', icon: Icon.ray },
  { id: 'hline', title: 'Horizontal line', icon: Icon.hline },
  { id: 'vline', title: 'Vertical line', icon: Icon.vline },
  { id: 'rect', title: 'Rectangle', icon: Icon.rect },
  { id: 'fib', title: 'Fibonacci retracement', icon: Icon.fib },
  { id: 'measure', title: 'Measure price / time', icon: Icon.measure },
];

export function DrawingToolbar(p: { onClear: () => void }) {
  return (
    <div class="draw-bar" role="toolbar" aria-label="Drawing tools">
      <For each={TOOLS}>
        {(t) => (
          <button
            type="button"
            title={t.title}
            aria-label={t.title}
            classList={{ active: tool() === t.id }}
            onClick={() => setTool(tool() === t.id && t.id !== 'cursor' ? 'cursor' : t.id)}
          >
            {t.icon()}
          </button>
        )}
      </For>
      <div class="draw-sep" />
      <button type="button" title="Remove all drawings" aria-label="Remove all drawings" onClick={p.onClear}>
        <Icon.trash />
      </button>
    </div>
  );
}
