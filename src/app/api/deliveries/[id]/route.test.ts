import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/deliveries/[id]/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('PATCH /api/deliveries/[id]', () => {
  it('blocks unauthenticated and DELIVERY_PARTNER callers', async (t) => {
    const unauthReq = new NextRequest('http://localhost:3000/api/deliveries/del_1', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    const unauthRes = await PATCH(unauthReq, { params: Promise.resolve({ id: 'del_1' }) });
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

    const driverReq = new NextRequest('http://localhost:3000/api/deliveries/del_1', {
      method: 'PATCH',
      headers: { cookie: `auth_token=${driverToken}` },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    const driverRes = await PATCH(driverReq, { params: Promise.resolve({ id: 'del_1' }) });
    assert.equal(driverRes.status, 403);
  });

  it('rejects invalid payloads and returns 404 when delivery is missing', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origDeliveryFind = prisma.delivery.findUnique;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.delivery.findUnique = origDeliveryFind;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;

    const badReq = new NextRequest('http://localhost:3000/api/deliveries/del_1', {
      method: 'PATCH',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({ emptyCollected: -3 }),
    });
    const badRes = await PATCH(badReq, { params: Promise.resolve({ id: 'del_1' }) });
    assert.equal(badRes.status, 400);

    const emptyReq = new NextRequest('http://localhost:3000/api/deliveries/del_1', {
      method: 'PATCH',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({}),
    });
    const emptyRes = await PATCH(emptyReq, { params: Promise.resolve({ id: 'del_1' }) });
    assert.equal(emptyRes.status, 400);

    prisma.delivery.findUnique = (async () => null) as unknown as typeof prisma.delivery.findUnique;
    const missingReq = new NextRequest('http://localhost:3000/api/deliveries/missing_1', {
      method: 'PATCH',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    const missingRes = await PATCH(missingReq, { params: Promise.resolve({ id: 'missing_1' }) });
    assert.equal(missingRes.status, 404);
  });

  it('validates and updates legacy delivery for ADMIN without allowing extra fields', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origDeliveryFind = prisma.delivery.findUnique;
    const origDeliveryUpdate = prisma.delivery.update;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.delivery.findUnique = origDeliveryFind;
      prisma.delivery.update = origDeliveryUpdate;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;

    prisma.delivery.findUnique = (async () => ({
      id: 'del_1',
      status: 'PENDING',
    })) as unknown as typeof prisma.delivery.findUnique;

    let updatedData: Record<string, unknown> | null = null;
    prisma.delivery.update = (async ({ data }: { data: Record<string, unknown> }) => {
      updatedData = data;
      return { id: 'del_1', ...data };
    }) as unknown as typeof prisma.delivery.update;

    const req = new NextRequest('http://localhost:3000/api/deliveries/del_1', {
      method: 'PATCH',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({
        status: 'DELIVERED',
        emptyCollected: 2,
        paymentMethod: 'UPI_QR',
        paymentStatus: 'PAID',
        notes: 'Verified by supervisor',
        customerId: 'hijacked_customer',
      }),
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: 'del_1' }) });
    assert.equal(res.status, 200);
    assert.ok(updatedData);
    assert.equal((updatedData as Record<string, unknown>).status, 'DELIVERED');
    assert.equal((updatedData as Record<string, unknown>).emptyCollected, 2);
    assert.equal((updatedData as Record<string, unknown>).paymentMethod, 'UPI_QR');
    assert.equal((updatedData as Record<string, unknown>).paymentStatus, 'PAID');
    assert.equal((updatedData as Record<string, unknown>).notes, 'Verified by supervisor');
    assert.ok((updatedData as Record<string, unknown>).deliveredAt instanceof Date);
    assert.equal((updatedData as Record<string, unknown>).customerId, undefined);
  });
});
