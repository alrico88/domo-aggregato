import { describe, expect, it } from 'vite-plus/test';

import {
  AggregationResult,
  aggregateByNumberBuckets,
  aggregateByStringBuckets,
  aggregationResultAsArray,
  BucketResult,
  CountResult,
  countByNumberBuckets,
  countByStringBuckets,
  IntermediateAggregationResult,
  Operations,
} from '../src/index.ts';
import type { NumberBucket } from '../src/index.ts';
import { performOperation } from '../src/helpers/operations.ts';

interface Sale {
  country: string;
  price: number;
  units: number;
  meta: { score: number };
}

const sales: Sale[] = [
  { country: 'ES', price: 10, units: 1, meta: { score: 1 } },
  { country: 'ES', price: 30, units: 3, meta: { score: 2 } },
  { country: 'FR', price: 20, units: 2, meta: { score: 3 } },
  { country: 'DE', price: 5, units: 4, meta: { score: 4 } },
  { country: 'IT', price: 50, units: 1, meta: { score: 5 } },
];

const priceBuckets: NumberBucket[] = [
  { id: 'cheap', from: 0, to: 10 },
  { id: 'mid', from: 11, to: 30 },
];

describe('models', () => {
  it('BucketResult defaults to zero value and events', () => {
    expect(new BucketResult()).toStrictEqual(new BucketResult(0, 0));
    expect(new BucketResult(3, 2)).toMatchObject({ value: 3, events: 2 });
  });

  it('CountResult starts empty', () => {
    expect(new CountResult()).toMatchObject({ result: {}, rest: 0 });
  });

  it('AggregationResult starts with an empty rest bucket', () => {
    const result = new AggregationResult();
    expect(result.results).toStrictEqual({});
    expect(result.rest).toStrictEqual(new BucketResult());
  });

  it('IntermediateAggregationResult starts empty', () => {
    expect(new IntermediateAggregationResult()).toMatchObject({ results: {}, rest: [] });
  });
});

describe('countByStringBuckets', () => {
  it('initialises every bucket, even when nothing falls into it', () => {
    const result = countByStringBuckets(sales, [['ES'], ['PT', 'GB']], 'country');
    expect(result.result).toStrictEqual({ ES: 2, 'PT, GB': 0 });
    expect(result.rest).toBe(3);
  });

  it('accepts a function iteratee', () => {
    const result = countByStringBuckets(sales, [['es', 'fr']], (d) => d.country.toLowerCase());
    expect(result.result).toStrictEqual({ 'es, fr': 3 });
    expect(result.rest).toBe(2);
  });

  it('puts an item only in the first matching bucket', () => {
    const result = countByStringBuckets(sales, [['ES'], ['ES', 'FR']], 'country');
    expect(result.result).toStrictEqual({ ES: 2, 'ES, FR': 1 });
  });

  it('counts everything as rest when there are no buckets', () => {
    const result = countByStringBuckets(sales, [], 'country');
    expect(result.result).toStrictEqual({});
    expect(result.rest).toBe(sales.length);
  });

  it('handles an empty array', () => {
    expect(countByStringBuckets([], [['A']], 'country' as never)).toMatchObject({
      result: { A: 0 },
      rest: 0,
    });
  });
});

describe('countByNumberBuckets', () => {
  it('uses inclusive bucket limits', () => {
    const result = countByNumberBuckets(sales, priceBuckets, 'price');
    expect(result.result).toStrictEqual({ cheap: 2, mid: 2 });
    expect(result.rest).toBe(1);
  });

  it('accepts a nested property path', () => {
    const result = countByNumberBuckets(
      sales,
      [{ id: 'low', from: 1, to: 2 }],
      'meta.score' as never,
    );
    expect(result.result).toStrictEqual({ low: 2 });
    expect(result.rest).toBe(3);
  });

  it('accepts a function iteratee', () => {
    const result = countByNumberBuckets(sales, priceBuckets, (d) => d.price * d.units);
    // 10, 90, 40, 20, 50 -> cheap: 10 / mid: 20 / rest: 90, 40, 50
    expect(result.result).toStrictEqual({ cheap: 1, mid: 1 });
    expect(result.rest).toBe(3);
  });
});

describe('aggregateByStringBuckets', () => {
  const buckets = [['ES'], ['FR', 'DE']];
  const base = { keyGetter: 'country', valueGetter: 'price', eventsGetter: 'units' } as const;

  it.each([
    [Operations.SUM, { ES: [40, 4], 'FR, DE': [25, 6] }, [50, 1]],
    [Operations.MAX, { ES: [30, 4], 'FR, DE': [20, 6] }, [50, 1]],
    [Operations.MIN, { ES: [10, 4], 'FR, DE': [5, 6] }, [50, 1]],
    [Operations.MEAN, { ES: [20, 4], 'FR, DE': [12.5, 6] }, [50, 1]],
    [Operations.WEIGHTED_MEAN, { ES: [25, 4], 'FR, DE': [10, 6] }, [50, 1]],
    [Operations.MEDIAN, { ES: [20, 4], 'FR, DE': [12.5, 6] }, [50, 1]],
  ] as const)('operation %s', (operation, expected, [restValue, restEvents]) => {
    const result = aggregateByStringBuckets(sales, buckets, { ...base, operation });

    expect(result).toBeInstanceOf(AggregationResult);
    expect(result.results).toStrictEqual(
      Object.fromEntries(
        Object.entries(expected).map(([k, [value, events]]) => [
          k,
          new BucketResult(value, events),
        ]),
      ),
    );
    expect(result.rest).toStrictEqual(new BucketResult(restValue, restEvents));
  });

  it('counts one event per item when eventsGetter is omitted', () => {
    const result = aggregateByStringBuckets(sales, buckets, {
      keyGetter: (d) => d.country,
      valueGetter: (d) => d.price,
      operation: Operations.SUM,
    });

    expect(result.results).toStrictEqual({
      ES: new BucketResult(40, 2),
      'FR, DE': new BucketResult(25, 2),
    });
    expect(result.rest).toStrictEqual(new BucketResult(50, 1));
  });

  it('returns zeroed buckets for an empty array', () => {
    const result = aggregateByStringBuckets([] as Sale[], buckets, {
      ...base,
      operation: Operations.MEAN,
    });

    expect(result.results).toStrictEqual({
      ES: new BucketResult(0, 0),
      'FR, DE': new BucketResult(0, 0),
    });
    expect(result.rest).toStrictEqual(new BucketResult(0, 0));
  });
});

describe('aggregateByNumberBuckets', () => {
  it('places items by value and aggregates them', () => {
    const result = aggregateByNumberBuckets(sales, priceBuckets, {
      valueGetter: 'price',
      eventsGetter: 'units',
      operation: Operations.WEIGHTED_MEAN,
    });

    // cheap: 10 (1), 5 (4) -> (10 + 20) / 5 = 6; mid: 30 (3), 20 (2) -> (90 + 40) / 5 = 26
    expect(result.results).toStrictEqual({
      cheap: new BucketResult(6, 5),
      mid: new BucketResult(26, 5),
    });
    expect(result.rest).toStrictEqual(new BucketResult(50, 1));
  });

  it('supports the weighted median', () => {
    const result = aggregateByNumberBuckets(sales, priceBuckets, {
      valueGetter: 'price',
      eventsGetter: 'units',
      operation: Operations.WEIGHTED_MEDIAN,
    });

    expect(result.results.cheap).toStrictEqual(new BucketResult(5, 5));
    expect(result.results.mid).toStrictEqual(new BucketResult(30, 5));
  });

  it('counts one event per item when eventsGetter is omitted', () => {
    const result = aggregateByNumberBuckets(sales, priceBuckets, {
      valueGetter: 'price',
      operation: Operations.MEDIAN,
    });

    expect(result.results).toStrictEqual({
      cheap: new BucketResult(7.5, 2),
      mid: new BucketResult(25, 2),
    });
    expect(result.rest).toStrictEqual(new BucketResult(50, 1));
  });
});

describe('aggregationResultAsArray', () => {
  it('converts the results record into an array, keeping the rest', () => {
    const result = aggregateByStringBuckets(sales, [['ES'], ['FR']], {
      keyGetter: 'country',
      valueGetter: 'price',
      operation: Operations.SUM,
    });

    expect(aggregationResultAsArray(result)).toStrictEqual({
      results: [
        { bucket: 'ES', value: 40, events: 2 },
        { bucket: 'FR', value: 20, events: 1 },
      ],
      rest: new BucketResult(55, 2),
    });
  });

  it('returns an empty list when there are no buckets', () => {
    expect(aggregationResultAsArray(new AggregationResult())).toStrictEqual({
      results: [],
      rest: new BucketResult(),
    });
  });
});

describe('performOperation', () => {
  it('throws on an unknown operation', () => {
    expect(() => performOperation([new BucketResult(1, 1)], 99 as Operations)).toThrow(
      'unknown operation',
    );
  });
});
