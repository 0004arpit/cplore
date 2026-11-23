export interface PaginatedResult<T> {
  items: T[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}

/**
 * Pure pagination helper (20 items per page).
 */
export function paginateItems<T>(
  items: T[],
  page = 1,
  pageSize = 20
): PaginatedResult<T> {
  const totalCount = items.length;
  const safePageSize = pageSize > 0 ? pageSize : 20;
  const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);

  const startIdx = (currentPage - 1) * safePageSize;
  const endIdx = startIdx + safePageSize;

  const paginatedItems = items.slice(startIdx, endIdx);

  return {
    items: paginatedItems,
    totalCount,
    totalPages,
    currentPage,
    pageSize: safePageSize,
  };
}

