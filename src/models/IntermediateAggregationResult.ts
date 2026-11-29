import { BucketResult } from './BucketResult.ts';

export class IntermediateAggregationResult {
  public results: Record<string, BucketResult[]>;

  public rest: BucketResult[];

  constructor() {
    this.results = {};
    this.rest = [];
  }
}
