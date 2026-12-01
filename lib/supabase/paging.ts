/**
 * PostgREST caps every response at the project's "Max rows" setting (1000 on CpLore),
 * silently truncating larger result sets. fetchAllPages reads a query page by page
 * with .range() until a short page arrives.
 *
 * The caller's query MUST have a deterministic .order(...) so offset paging neither
 * skips nor repeats rows.
 */

export const POSTGREST_PAGE_SIZE = 1000;

export interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * @param fetchPage builds and runs the ordered query for rows [from, to] (inclusive).
 * @param pageSize rows per request; must not exceed the PostgREST max-rows setting.
 * @param maxPages safety stop against runaway loops.
 * @throws Error if any page returns an error, or if maxPages is exceeded.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = POSTGREST_PAGE_SIZE,
  maxPages = 200
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) {
      throw new Error(`Paged query failed at rows ${from}-${to}: ${error.message}`);
    }
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) {
      return rows;
    }
  }
  throw new Error(`Paged query exceeded ${maxPages} pages of ${pageSize} rows`);
}
