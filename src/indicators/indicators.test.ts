import { describe, expect, it } from 'vitest';
import { bollinger, ema, macd, rsi, sma } from '@/indicators';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('sma', () => {
  it('averages a sliding window and leaves warm-up as NaN', () => {
    const out = sma([1, 2, 3, 4, 5], 3);
    expect(Number.isNaN(out[0])).toBe(true);
    expect(Number.isNaN(out[1])).toBe(true);
    close(out[2], 2);
    close(out[3], 3);
    close(out[4], 4);
  });
});

describe('ema', () => {
  it('seeds with the SMA and then smooths with k = 2/(p+1)', () => {
    const out = ema([2, 4, 6, 8], 3);
    close(out[2], 4); // (2+4+6)/3
    close(out[3], 8 * 0.5 + 4 * 0.5); // k = 0.5
  });

  it('skips leading NaN values', () => {
    const out = ema([NaN, NaN, 1, 2, 3], 2);
    close(out[3], 1.5);
    close(out[4], 3 * (2 / 3) + 1.5 / 3);
  });
});

describe('bollinger', () => {
  it('uses the population standard deviation', () => {
    const { mid, upper, lower } = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2);
    close(mid[7], 5);
    close(upper[7], 9); // sd = 2
    close(lower[7], 1);
  });
});

describe('rsi', () => {
  it('is 100 when price only rises', () => {
    expect(rsi([1, 2, 3, 4, 5], 3)[4]).toBe(100);
  });

  it('matches a hand-computed Wilder value', () => {
    // changes: +1, -1, +2, then -1 → seed gain=(1+2)/3=1, loss=1/3; next gain=2/3, loss=(2/3+1)/3=5/9
    const out = rsi([10, 11, 10, 12, 11], 3);
    close(out[3], 100 - 100 / (1 + 1 / (1 / 3)));
    close(out[4], 100 - 100 / (1 + (2 / 3) / (5 / 9)));
  });
});

describe('macd', () => {
  it('hist equals dif minus dea', () => {
    const values = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 3) * 5 + i * 0.1);
    const { dif, dea, hist } = macd(values, 12, 26, 9);
    const i = 59;
    close(hist[i], dif[i] - dea[i]);
    expect(Number.isNaN(dea[30])).toBe(true); // needs 26 + 9 - 1 values
    expect(Number.isFinite(dea[33])).toBe(true);
  });
});
