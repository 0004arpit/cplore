import { AnalyzerResponse } from "@/lib/providers/codeforces/classify";

export interface LRUEntry {
  response: AnalyzerResponse;
  fetchedAt: number;
}

export class ServerLRUCache {
  private cache = new Map<string, LRUEntry>();
  private readonly maxEntries: number;

  constructor(maxEntries = 20) {
    this.maxEntries = maxEntries;
  }

  /**
   * Generates cache key: `${handle}:${fetchedAt}:${catalogVersion}`
   */
  public makeKey(
    handle: string,
    fetchedAt: string | number,
    catalogVersion: string | number
  ): string {
    return `${handle.toLowerCase()}:${fetchedAt}:${catalogVersion}`;
  }

  /**
   * Retrieves memoized response if present.
   * If row is aged (now - fetchedAt >= 10 min), returns null and evicts entry ( compliance).
   */
  public get(key: string, now: number = Date.now()): AnalyzerResponse | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    // Strict  freshness check: aged entry must NEVER be served from memoized cache
    if (now - entry.fetchedAt >= 10 * 60 * 1000) {
      this.cache.delete(key);
      return null;
    }

    // Refresh LRU order (delete and re-insert at end of Map iterator)
    this.cache.delete(key);
    this.cache.set(key, entry);

    const ageMinutes = Math.floor((now - entry.fetchedAt) / 60000);
    return {
      ...entry.response,
      ageMinutes,
    };
  }

  /**
   * Stores response in LRU. Maintains maxEntries limit.
   */
  public set(key: string, response: AnalyzerResponse, fetchedAt: number): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxEntries) {
      // Evict oldest entry (first item in Map iterator)
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { response, fetchedAt });
  }

  public size(): number {
    return this.cache.size;
  }

  public clear(): void {
    this.cache.clear();
  }
}

export const serverLRU = new ServerLRUCache(20);

