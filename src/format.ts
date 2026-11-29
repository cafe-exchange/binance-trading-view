import type { Interval } from '@/types';

const nfCache = new Map<number, Intl.NumberFormat>();
function nf(dec: number): Intl.NumberFormat {
  let f = nfCache.get(dec);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    nfCache.set(dec, f);
  }
  return f;
}

/** Number of decimals in a Binance step string such as "0.01000000". */
export function decimalsOf(step: string | number): number {
  const s = typeof step === 'number' ? step.toFixed(12) : step;
  if (!s.includes('.')) return 0;
  const frac = s.split('.')[1].replace(/0+$/, '');
  return frac.length;
}

export const fmtNum = (v: number, dec: number) => (Number.isFinite(v) ? nf(dec).format(v) : '—');

export function fmtQty(q: number, maxDec = 4): string {
  if (!Number.isFinite(q)) return '—';
  const a = Math.abs(q);
  if (a >= 1e6) return nf(2).format(q / 1e6) + 'M';
  if (a >= 1e4) return nf(1).format(q / 1e3) + 'K';
  if (a >= 100) return nf(0).format(q);
  if (a >= 1) return nf(Math.min(2, maxDec)).format(q);
  return nf(Math.min(4, Math.max(maxDec, 2))).format(q);
}

export function fmtCompact(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return nf(2).format(v / 1e9) + 'B';
  if (a >= 1e6) return nf(2).format(v / 1e6) + 'M';
  if (a >= 1e3) return nf(2).format(v / 1e3) + 'K';
  return nf(2).format(v);
}

export function fmtPct(v: number, dec = 2): string {
  if (!Number.isFinite(v)) return '—';
  return (v > 0 ? '+' : v < 0 ? '−' : '') + nf(dec).format(Math.abs(v)) + '%';
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function fmtClock(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function fmtCountdown(ms: number): string {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
}

/**
 * lightweight-charts renders times as UTC. Shifting by the local offset makes the axis show local time.
 */
export function toChartTime(ms: number): number {
  return Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60;
}

export const INTERVALS: Interval[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d', '1w'];

export const INTERVAL_SEC: Record<Interval, number> = {
  '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
  '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '12h': 43200,
  '1d': 86400, '1w': 604800,
};

export function intervalLabel(i: Interval): string {
  const n = parseInt(i, 10);
  const u = i.slice(-1);
  const unit = u === 'm' ? 'Min' : u === 'h' ? 'Hour' : u === 'd' ? 'Day' : 'Week';
  return `${n} ${unit}`;
}

export function intervalShort(i: Interval): string {
  return i.endsWith('d') || i.endsWith('w') ? i.toUpperCase() : i;
}
