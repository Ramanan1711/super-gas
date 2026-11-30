import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/settlements/verify/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('POST /api/settlements/verify', () => {
  it('blocks unauthenticated and DELIVERY_PARTNER callers', async (t) => {
    const unauthReq = new NextRequest('http://localhost:3000/api/settlements/verify', {
      method: 'POST',
      body: JSON.stringify({ settlementId: 'set_1' }),
    });
    const unauthRes = await POST(unauthReq, { params: Promise.resolve({}) });
    assert.equal(unauthRes.status, 401);

    const driverToken = await createSignedSessionToken('driver_1', 'DELIVERY_PARTNER');
    const origFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = async () => ({
      id: 'driver_1',
      name: 'Driver',
      email: null,
      phone: '+919787654321',
      role: 'DELIVERY_PARTNER',
      isActive: true,
    });
    t.after(() => {
      prisma.user.findUnique = origFindUnique;
    });

    const driverReq = new NextRequest('http://localhost:3000/api/settlements/verify', {
      method: 'POST',
      headers: { cookie: `auth_token=${driverToken}` },
      body: JSON.stringify({ settlementId: 'set_1' }),
    });
    const driverRes = await POST(driverReq, { params: Promise.resolve({}) });
    assert.equal(driverRes.status, 403);
  });

  it('verifies a settlement and clears remaining balance for ADMIN', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origFindUnique = prisma.user.findUnique;
    const origSettlementFind = prisma.dailySettlement.findUnique;
    const origSettlementUpdate = prisma.dailySettlement.update;
    const origHandoverUpdateMany = prisma.cashHandoverEvent.updateMany;
    t.after(() => {
      prisma.user.findUnique = origFindUnique;
      prisma.dailySettlement.findUnique = origSettlementFind;
      prisma.dailySettlement.update = origSettlementUpdate;
      prisma.cashHandoverEvent.updateMany = origHandoverUpdateMany;
    });

    prisma.cashHandoverEvent.updateMany = async () => ({ count: 1 });

    prisma.user.findUnique = async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    });

    prisma.dailySettlement.findUnique = async () => ({
      id: 'set_1',
      businessDate: new Date('2026-11-30'),
      cashExpected: 5000,
      cashHandedOver: 4800,
      remainingBalance: 200,
      status: 'PARTIALLY_HANDED_OVER',
    });

    let updatedPayload: Record<string, unknown> | null = null;
    prisma.dailySettlement.update = async ({ data }: { data: Record<string, unknown> }) => {
      updatedPayload = data;
      return { id: 'set_1', businessDate: new Date('2026-11-30'), ...data };
    };

    const req = new NextRequest('http://localhost:3000/api/settlements/verify', {
      method: 'POST',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({ settlementId: 'set_1', auditRemarks: 'Verified with ₹200 shortfall noted' }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 200);
    assert.ok(updatedPayload);
    assert.equal((updatedPayload as Record<string, unknown>).status, 'VERIFIED');
    assert.equal(
      (updatedPayload as Record<string, unknown>).auditRemarks,
      'Verified with ₹200 shortfall noted'
    );
  });
});
