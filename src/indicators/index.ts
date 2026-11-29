/**
 * Indicator math. Every function returns an array aligned with its input;
 * positions without enough history are NaN.
 */

export function sma(values: ArrayLike<number>, period: number): Float64Array {
  const n = values.length;
  const out = new Float64Array(n).fill(NaN);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** EMA seeded with the SMA of the first `period` values. NaN inputs are skipped until data starts. */
export function ema(values: ArrayLike<number>, period: number): Float64Array {
  const n = values.length;
  const out = new Float64Array(n).fill(NaN);
  if (period <= 0) return out;
  const k = 2 / (period + 1);
  let start = 0;
  while (start < n && Number.isNaN(values[start])) start++;
  if (n - start < period) return out;
  let seed = 0;
  for (let i = start; i < start + period; i++) seed += values[i];
  let prev = seed / period;
  out[start + period - 1] = prev;
  for (let i = start + period; i < n; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export interface Bands {
  mid: Float64Array;
  upper: Float64Array;
  lower: Float64Array;
}

/** Bollinger Bands using the population standard deviation (same as Binance / TradingView). */
export function bollinger(values: ArrayLike<number>, period: number, mult: number): Bands {
  const n = values.length;
  const mid = sma(values, period);
  const upper = new Float64Array(n).fill(NaN);
  const lower = new Float64Array(n).fill(NaN);
  for (let i = period - 1; i < n; i++) {
    const m = mid[i];
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = values[j] - m;
      v += d * d;
    }
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

export interface Macd {
  dif: Float64Array;
  dea: Float64Array;
  hist: Float64Array;
}

export function macd(values: ArrayLike<number>, fast: number, slow: number, signal: number): Macd {
  const n = values.length;
  const ef = ema(values, fast);
  const es = ema(values, slow);
  const dif = new Float64Array(n);
  for (let i = 0; i < n; i++) dif[i] = ef[i] - es[i];
  const dea = ema(dif, signal);
  const hist = new Float64Array(n);
  for (let i = 0; i < n; i++) hist[i] = dif[i] - dea[i];
  return { dif, dea, hist };
}

/** RSI with Wilder's smoothing. */
export function rsi(values: ArrayLike<number>, period: number): Float64Array {
  const n = values.length;
  const out = new Float64Array(n).fill(NaN);
  if (n <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < n; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + (d > 0 ? d : 0)) / period;
    loss = (loss * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}
