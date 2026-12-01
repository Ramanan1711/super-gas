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
    prisma.user.findUnique = (async () => ({
      id: 'driver_1',
      name: 'Driver',
      email: null,
      phone: '+919787654321',
      role: 'DELIVERY_PARTNER',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;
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
    const origTx = prisma.$transaction;
    t.after(() => {
      prisma.user.findUnique = origFindUnique;
      prisma.$transaction = origTx;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;

    let updatedPayload: Record<string, unknown> | null = null;
    prisma.$transaction = (async (fn: (tx: unknown) => Promise<unknown>) => {
      const mockTx = {
        dailySettlement: {
          findUnique: async () => ({
            id: 'set_1',
            businessDate: new Date('2026-11-30'),
            cashExpected: 5000,
            cashHandedOver: 4800,
            remainingBalance: 200,
            status: 'PARTIALLY_HANDED_OVER',
          }),
          update: async ({ data }: { data: Record<string, unknown> }) => {
            updatedPayload = data;
            return { id: 'set_1', businessDate: new Date('2026-11-30'), ...data };
          },
        },
        cashHandoverEvent: {
          updateMany: async () => ({ count: 1 }),
        },
      };
      return fn(mockTx);
    }) as unknown as typeof prisma.$transaction;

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

  it('does not mark parent dailySettlement VERIFIED when verifying a single handover with remaining balance > 0', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origFindUnique = prisma.user.findUnique;
    const origTx = prisma.$transaction;
    t.after(() => {
      prisma.user.findUnique = origFindUnique;
      prisma.$transaction = origTx;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;

    let settlementUpdated = false;
    prisma.$transaction = (async (fn: (tx: unknown) => Promise<unknown>) => {
      const mockTx = {
        cashHandoverEvent: {
          findFirst: async () => ({ id: 'hnd_1', handoverCode: '#HND-1', settlementId: 'set_1' }),
          update: async () => ({ id: 'hnd_1', status: 'Verified' }),
          count: async () => 0,
        },
        dailySettlement: {
          findUnique: async () => ({
            id: 'set_1',
            remainingBalance: 1500,
            status: 'PARTIALLY_HANDED_OVER',
          }),
          update: async () => {
            settlementUpdated = true;
            return {};
          },
        },
      };
      return fn(mockTx);
    }) as unknown as typeof prisma.$transaction;

    const req = new NextRequest('http://localhost:3000/api/settlements/verify', {
      method: 'POST',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({ handoverId: 'hnd_1' }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 200);
    assert.equal(settlementUpdated, false);
  });
});
