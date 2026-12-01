import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { paginateItems, getVisiblePageNumbers } from './pagination';

describe('pagination helpers', () => {
  it('slices items accurately and clamps out-of-range pages', () => {
    const data = Array.from({ length: 23 }, (_, i) => i + 1);

    const page1 = paginateItems(data, 1, 10);
    assert.deepEqual(page1.items, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(page1.startIndex, 1);
    assert.equal(page1.endIndex, 10);
    assert.equal(page1.totalPages, 3);

    const page3 = paginateItems(data, 99, 10);
    assert.deepEqual(page3.items, [21, 22, 23]);
    assert.equal(page3.currentPage, 3);
    assert.equal(page3.startIndex, 21);
    assert.equal(page3.endIndex, 23);

    const empty = paginateItems([], 2, 10);
    assert.deepEqual(empty.items, []);
    assert.equal(empty.currentPage, 1);
    assert.equal(empty.totalPages, 1);
    assert.equal(empty.startIndex, 0);
    assert.equal(empty.endIndex, 0);
  });

  it('generates compact visible page numbers with ellipsis', () => {
    assert.deepEqual(getVisiblePageNumbers(1, 3), [1, 2, 3]);
    assert.deepEqual(getVisiblePageNumbers(1, 10), [1, 2, 'ellipsis', 10]);
    assert.deepEqual(getVisiblePageNumbers(5, 10), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
  });
});
