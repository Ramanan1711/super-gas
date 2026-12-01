export interface PaginationResult<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
  startIndex: number;
  endIndex: number;
}

/**
 * Slices an array for client-side pagination and clamps the current page
 * within [1, totalPages] so filter/search changes never strand the view.
 */
export function paginateItems<T>(
  allItems: T[],
  requestedPage: number,
  pageSize = 10
): PaginationResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = allItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, requestedPage), totalPages);
  const startOffset = (currentPage - 1) * safePageSize;
  const items = allItems.slice(startOffset, startOffset + safePageSize);
  const startIndex = totalItems === 0 ? 0 : startOffset + 1;
  const endIndex = totalItems === 0 ? 0 : startOffset + items.length;

  return {
    items,
    totalItems,
    totalPages,
    currentPage,
    startIndex,
    endIndex,
  };
}

/**
 * Returns visible page numbers with `'ellipsis'` markers when totalPages > 5.
 */
export function getVisiblePageNumbers(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}
