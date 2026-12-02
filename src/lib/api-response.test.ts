import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { normalizeDecimals, successResponse } from './api-response';

describe('normalizeDecimals & successResponse', () => {
  it('converts nested Prisma.Decimal instances to numbers while preserving Date and primitives', async () => {
    const now = new Date('2026-12-02T05:00:00Z');
    const input = {
      id: 'cust_1',
      currentBalance: new Prisma.Decimal('2250.50'),
      creditLimit: new Prisma.Decimal('25000'),
      createdAt: now,
      nested: [
        { amount: new Prisma.Decimal('270'), label: 'entry' },
        { amount: new Prisma.Decimal('2550') },
      ],
    };

    const normalized = normalizeDecimals(input);
    assert.equal(normalized.currentBalance, 2250.5);
    assert.equal(typeof normalized.currentBalance, 'number');
    assert.equal(normalized.creditLimit, 25000);
    assert.equal(normalized.createdAt, now);
    assert.equal(normalized.nested[0].amount, 270);
    assert.equal(normalized.nested[1].amount, 2550);

    const res = successResponse(input);
    const json = await res.json();
    assert.equal(json.data.currentBalance, 2250.5);
    assert.equal(typeof json.data.currentBalance, 'number');
    assert.equal(json.data.nested[0].amount, 270);
  });
});
