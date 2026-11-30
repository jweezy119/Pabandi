import { useCallback, useEffect, useState } from 'react';

/**
 * Progressive list rendering for unbounded CRM arrays.
 *
 * Rendering hundreds of rows on a phone is the largest source of scroll jank
 * in the CRM. This keeps the original array intact (search/filter/sort still
 * work on all records) but only mounts the first page until the user asks for
 * more. Mirrors the existing TaskList/InvoiceList "Load more" pattern so the
 * behaviour is familiar.
 */
export function useVisibleRows<T>(rows: T[], pageSize = 25) {
  const [limit, setLimit] = useState(pageSize);

  // A new result set starts at page one. Using the length alone would leave a
  // filtered list showing 100 empty slots after narrowing from a large query.
  useEffect(() => setLimit(pageSize), [rows, pageSize]);

  const loadMore = useCallback(() => setLimit((current) => current + pageSize), [pageSize]);
  const shown = rows.slice(0, limit);

  return {
    shown,
    visible: limit,
    hasMore: rows.length > limit,
    remaining: Math.max(0, rows.length - limit),
    loadMore,
    reset: () => setLimit(pageSize),
  };
}
