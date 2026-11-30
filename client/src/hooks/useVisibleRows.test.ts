import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVisibleRows } from './useVisibleRows';

const rows = Array.from({ length: 60 }, (_, i) => ({ id: i }));

describe('useVisibleRows', () => {
  it('mounts one page initially and grows on demand', () => {
    const { result } = renderHook(() => useVisibleRows(rows, 25));
    expect(result.current.shown).toHaveLength(25);
    expect(result.current.remaining).toBe(35);
    expect(result.current.hasMore).toBe(true);

    act(() => result.current.loadMore());
    expect(result.current.shown).toHaveLength(50);
    expect(result.current.remaining).toBe(10);

    act(() => result.current.loadMore());
    expect(result.current.shown).toHaveLength(60);
    expect(result.current.hasMore).toBe(false);
  });

  it('resets to the first page when the result set changes', () => {
    const { result, rerender } = renderHook(({ data }) => useVisibleRows(data, 10), {
      initialProps: { data: rows },
    });
    act(() => result.current.loadMore());
    expect(result.current.shown).toHaveLength(20);

    rerender({ data: rows.slice(0, 5) });
    expect(result.current.shown).toHaveLength(5);
    expect(result.current.hasMore).toBe(false);
  });
});
