import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from './prisma';
import { resolveBranchDepot, buildBranchCustomerWhere } from './branch';

describe('branch helpers', () => {
  it('returns null when branch is omitted or ALL', async () => {
    assert.equal(await resolveBranchDepot(undefined), null);
    assert.equal(await resolveBranchDepot(null), null);
    assert.equal(await resolveBranchDepot('ALL'), null);
    assert.equal(await resolveBranchDepot('all'), null);
  });

  it('resolves a branch depot by code or city and builds area customer filter', async (t) => {
    const origFindFirst = prisma.depot.findFirst;
    t.after(() => {
      prisma.depot.findFirst = origFindFirst;
    });

    prisma.depot.findFirst = (async () => ({
      id: 'dep_tvl',
      code: 'TVL-01',
      name: 'Tirunelveli Branch Hub',
      city: 'Tirunelveli',
    })) as unknown as typeof prisma.depot.findFirst;

    const depot = await resolveBranchDepot('Tirunelveli');
    assert.ok(depot);
    assert.equal(depot.code, 'TVL-01');
    assert.equal(depot.city, 'Tirunelveli');

    const where = buildBranchCustomerWhere(depot);
    assert.ok(Array.isArray(where.OR));
    assert.equal(where.OR.length, 3);
  });
});
