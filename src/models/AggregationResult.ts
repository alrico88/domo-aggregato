import { BucketResult } from './BucketResult.js';

export class AggregationResult {
  public results: Record<string, BucketResult>;

  public rest: BucketResult;

  constructor() {
    this.results = {};
    this.rest = new BucketResult();
  }
}
