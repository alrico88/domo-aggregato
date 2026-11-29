import { BucketResult } from './BucketResult.js';

export class IntermediateAggregationResult {
  public results: Record<string, BucketResult[]>;

  public rest: BucketResult[];

  constructor() {
    this.results = {};
    this.rest = [];
  }
}
