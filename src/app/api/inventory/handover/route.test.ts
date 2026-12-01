import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/inventory/handover/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('POST /api/inventory/handover', () => {
  it('blocks unauthenticated and DELIVERY_PARTNER callers from mutating inventory', async (t) => {
    const unauthReq = new NextRequest('http://localhost:3000/api/inventory/handover', {
      method: 'POST',
      body: JSON.stringify({
        transferType: 'DEPOT_REFILL',
        items: [{ productCode: '19KG_COMM', filledQuantity: 10, emptyQuantity: 0 }],
      }),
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

    for (const transferType of ['DEPOT_REFILL', 'LOAD_VEHICLE', 'UNLOAD_VEHICLE'] as const) {
      const driverReq = new NextRequest('http://localhost:3000/api/inventory/handover', {
        method: 'POST',
        headers: { cookie: `auth_token=${driverToken}` },
        body: JSON.stringify({
          transferType,
          items: [{ productCode: '19KG_COMM', filledQuantity: 5, emptyQuantity: 0 }],
        }),
      });
      const driverRes = await POST(driverReq, { params: Promise.resolve({}) });
      assert.equal(driverRes.status, 403);
    }
  });

  it('blocks ADMIN users who lack inventory.handover permission', async (t) => {
    const adminToken = await createSignedSessionToken('admin_restricted', 'ADMIN');
    const origFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = (async () => ({
      id: 'admin_restricted',
      name: 'Restricted Admin',
      email: 'restricted@supergas.in',
      phone: '+919800000010',
      role: 'ADMIN',
      allowedPages: ['dashboard', 'customers'],
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;
    t.after(() => {
      prisma.user.findUnique = origFindUnique;
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/handover', {
      method: 'POST',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({
        transferType: 'LOAD_VEHICLE',
        vehicleId: 'veh_1',
        items: [{ productId: 'prod_1', filledQuantity: 2, emptyQuantity: 0 }],
      }),
    });
    const res = await POST(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 403);
  });
});
