import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET as getTodaySettlement } from '@/app/api/settlements/today/route';
import { GET as getSettlementHistory } from '@/app/api/settlements/history/route';
import { GET as getExpenses } from '@/app/api/expenses/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('Strict Partner Lookup (No Wrong-Partner Fallback)', () => {
  it('returns 404 / empty results when partnerCode does not match instead of falling back to another partner', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origPartnerFindUnique = prisma.deliveryPartner.findUnique;
    const origPartnerFindFirst = prisma.deliveryPartner.findFirst;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryPartner.findUnique = origPartnerFindUnique;
      prisma.deliveryPartner.findFirst = origPartnerFindFirst;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;
    prisma.deliveryPartner.findUnique = (async () => null) as unknown as typeof prisma.deliveryPartner.findUnique;

    let findFirstCalled = false;
    prisma.deliveryPartner.findFirst = (async () => {
      findFirstCalled = true;
      return { id: 'wrong_partner', partnerCode: 'DP-WRONG' };
    }) as unknown as typeof prisma.deliveryPartner.findFirst;

    const todayRes = await getTodaySettlement(
      new NextRequest('http://localhost:3000/api/settlements/today?partnerCode=DP-MISSING', {
        headers: { cookie: `auth_token=${adminToken}` },
      }),
      { params: Promise.resolve({}) }
    );
    assert.equal(todayRes.status, 404);

    const historyRes = await getSettlementHistory(
      new NextRequest('http://localhost:3000/api/settlements/history?partnerCode=DP-MISSING', {
        headers: { cookie: `auth_token=${adminToken}` },
      }),
      { params: Promise.resolve({}) }
    );
    assert.equal(historyRes.status, 200);
    const historyJson = await historyRes.json();
    assert.deepEqual(historyJson.data.settlements, []);

    const expensesRes = await getExpenses(
      new NextRequest('http://localhost:3000/api/expenses?partnerCode=DP-MISSING', {
        headers: { cookie: `auth_token=${adminToken}` },
      }),
      { params: Promise.resolve({}) }
    );
    assert.equal(expensesRes.status, 200);
    const expensesJson = await expensesRes.json();
    assert.deepEqual(expensesJson.data.claims, []);

    assert.equal(findFirstCalled, false);
  });
});
