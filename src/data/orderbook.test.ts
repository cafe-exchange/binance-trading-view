import { describe, expect, it } from 'vitest';
import { groupLevels, OrderBook } from '@/data/orderbook';

const snap = (id: number) => ({ lastUpdateId: id, bids: [['10', '1']] as [string, string][], asks: [['11', '1']] as [string, string][] });

describe('OrderBook spot sync', () => {
  it('buffers events until the snapshot, drops stale ones and applies the rest', () => {
    const b = new OrderBook('spot');
    b.push({ U: 90, u: 99, b: [['9', '5']], a: [] }); // stale: u <= 100
    b.push({ U: 100, u: 105, b: [['10', '0']], a: [['12', '2']] });
    expect(b.applySnapshot(snap(100))).toBe(true);
    expect(b.bids.has(9)).toBe(false);
    expect(b.bids.has(10)).toBe(false);
    expect(b.asks.get(12)).toBe(2);
    expect(b.push({ U: 106, u: 107, b: [['10.5', '3']], a: [] })).toBe(true);
    expect(b.sortedBids()[0]).toEqual([10.5, 3]);
  });

  it('reports a gap', () => {
    const b = new OrderBook('spot');
    b.applySnapshot(snap(100));
    expect(b.push({ U: 101, u: 102, b: [], a: [] })).toBe(true);
    expect(b.push({ U: 110, u: 111, b: [], a: [] })).toBe(false);
    expect(b.synced).toBe(false);
  });
});

describe('OrderBook futures sync', () => {
  it('chains events with pu', () => {
    const b = new OrderBook('futures');
    b.push({ U: 95, u: 102, pu: 94, b: [['10', '2']], a: [] });
    expect(b.applySnapshot(snap(100))).toBe(true);
    expect(b.bids.get(10)).toBe(2);
    expect(b.push({ U: 103, u: 104, pu: 102, b: [], a: [] })).toBe(true);
    expect(b.push({ U: 106, u: 107, pu: 105, b: [], a: [] })).toBe(false);
  });
});

describe('groupLevels', () => {
  it('floors bids and ceils asks into buckets', () => {
    expect(groupLevels([[10.07, 1], [10.02, 2], [9.98, 4]], 0.1, 'bid', 10)).toEqual([[10, 3], [9.9, 4]]);
    expect(groupLevels([[10.01, 1], [10.1, 2], [10.11, 4]], 0.1, 'ask', 10)).toEqual([[10.1, 3], [10.2, 4]]);
  });

  it('stops at the limit', () => {
    expect(groupLevels([[3, 1], [2, 1], [1, 1]], 1, 'bid', 2)).toHaveLength(2);
  });
});
