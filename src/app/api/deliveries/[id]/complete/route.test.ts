import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/deliveries/[id]/complete/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('POST /api/deliveries/[id]/complete', () => {
  it('blocks DELIVERY_PARTNER from completing legacy Delivery records and rejects negative amounts', async (t) => {
    const driverToken = await createSignedSessionToken('driver_1', 'DELIVERY_PARTNER');
    const origUserFind = prisma.user.findUnique;
    const origTaskFind = prisma.deliveryTask.findUnique;
    const origLegacyFind = prisma.delivery.findUnique;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryTask.findUnique = origTaskFind;
      prisma.delivery.findUnique = origLegacyFind;
    });

    prisma.user.findUnique = (async () => ({
      id: 'driver_1',
      name: 'Driver',
      email: null,
      phone: '+919787654321',
      role: 'DELIVERY_PARTNER',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;

    // Negative amountCollected rejected by Zod
    const badReq = new NextRequest('http://localhost:3000/api/deliveries/del_legacy_1/complete', {
      method: 'POST',
      headers: { cookie: `auth_token=${driverToken}` },
      body: JSON.stringify({ amountCollected: -100, paymentMethod: 'CASH' }),
    });
    const badRes = await POST(badReq, { params: Promise.resolve({ id: 'del_legacy_1' }) });
    assert.equal(badRes.status, 400);

    prisma.deliveryTask.findUnique = (async () => null) as unknown as typeof prisma.deliveryTask.findUnique;
    prisma.delivery.findUnique = (async () => ({
      id: 'del_legacy_1',
      customerId: 'cust_1',
      status: 'PENDING',
      cylinderType: '14.2kg Domestic',
      quantity: 1,
      emptyCollected: 0,
      amount: 850,
    })) as unknown as typeof prisma.delivery.findUnique;

    const driverReq = new NextRequest('http://localhost:3000/api/deliveries/del_legacy_1/complete', {
      method: 'POST',
      headers: {
        cookie: `auth_token=${driverToken}; partner_code=DP-999; user_id=victim_user`,
      },
      body: JSON.stringify({ amountCollected: 850, paymentMethod: 'CASH' }),
    });
    const driverRes = await POST(driverReq, { params: Promise.resolve({ id: 'del_legacy_1' }) });
    assert.equal(driverRes.status, 403);
  });

  it('prevents double-completion of already DELIVERED legacy Delivery', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origTaskFind = prisma.deliveryTask.findUnique;
    const origLegacyFind = prisma.delivery.findUnique;
    const origTx = prisma.$transaction;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryTask.findUnique = origTaskFind;
      prisma.delivery.findUnique = origLegacyFind;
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
    prisma.deliveryTask.findUnique = (async () => null) as unknown as typeof prisma.deliveryTask.findUnique;
    prisma.delivery.findUnique = (async () => ({
      id: 'del_legacy_done',
      customerId: 'cust_1',
      status: 'DELIVERED',
      amount: 850,
    })) as unknown as typeof prisma.delivery.findUnique;

    let txCalled = false;
    prisma.$transaction = (async () => {
      txCalled = true;
      return {};
    }) as unknown as typeof prisma.$transaction;

    const req = new NextRequest('http://localhost:3000/api/deliveries/del_legacy_done/complete', {
      method: 'POST',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({ amountCollected: 850, paymentMethod: 'CASH' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'del_legacy_done' }) });
    assert.equal(res.status, 200);
    assert.equal(txCalled, false);
  });

  it('ignores spoofed partner_code/user_id cookies and resolves partner strictly from auth.user.id', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origTaskFind = prisma.deliveryTask.findUnique;
    const origLegacyFind = prisma.delivery.findUnique;
    const origTx = prisma.$transaction;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryTask.findUnique = origTaskFind;
      prisma.delivery.findUnique = origLegacyFind;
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
    prisma.deliveryTask.findUnique = (async () => null) as unknown as typeof prisma.deliveryTask.findUnique;
    prisma.delivery.findUnique = (async () => ({
      id: 'del_legacy_2',
      customerId: 'cust_1',
      status: 'PENDING',
      quantity: 1,
      emptyCollected: 0,
      amount: 850,
    })) as unknown as typeof prisma.delivery.findUnique;

    let partnerWhereArg: unknown = null;
    prisma.$transaction = (async (fn: (tx: unknown) => Promise<unknown>) => {
      const mockTx = {
        deliveryPartner: {
          findFirst: async ({ where }: { where: unknown }) => {
            partnerWhereArg = where;
            return null;
          },
        },
        delivery: {
          updateMany: async () => ({ count: 1 }),
          findUnique: async () => ({ id: 'del_legacy_2', status: 'DELIVERED', customer: null }),
        },
        vehicle: { findFirst: async () => null },
        cylinderProduct: { findFirst: async () => null },
        customer: {
          findUnique: async () => ({ id: 'cust_1', currentBalance: 0, creditDays: 15 }),
          update: async () => ({}),
        },
        invoice: {
          count: async () => 0,
          create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'inv_1', ...data }),
        },
        paymentTransaction: {
          create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'pay_1', ...data }),
        },
        customerLedgerEntry: {
          create: async () => ({}),
        },
      };
      return fn(mockTx);
    }) as unknown as typeof prisma.$transaction;

    const req = new NextRequest('http://localhost:3000/api/deliveries/del_legacy_2/complete', {
      method: 'POST',
      headers: {
        cookie: `auth_token=${adminToken}; partner_code=SPOOFED-DP; user_id=spoofed_user`,
      },
      body: JSON.stringify({ amountCollected: 850, emptyCollected: 1, paymentMethod: 'CASH' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'del_legacy_2' }) });
    assert.equal(res.status, 200);
    assert.deepEqual(partnerWhereArg, { userId: 'admin_1' });
  });
});
