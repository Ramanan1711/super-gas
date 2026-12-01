import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST, PATCH } from '@/app/api/drivers/documents/puc/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('POST/PATCH /api/drivers/documents/puc', () => {
  it('sets status to PENDING_VERIFICATION (not VERIFIED) for DELIVERY_PARTNER submissions', async (t) => {
    const driverToken = await createSignedSessionToken('driver_1', 'DELIVERY_PARTNER');
    const origUserFind = prisma.user.findUnique;
    const origPartnerFind = prisma.deliveryPartner.findUnique;
    const origDocFind = prisma.partnerDocument.findFirst;
    const origDocUpdate = prisma.partnerDocument.update;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryPartner.findUnique = origPartnerFind;
      prisma.partnerDocument.findFirst = origDocFind;
      prisma.partnerDocument.update = origDocUpdate;
    });

    prisma.user.findUnique = (async () => ({
      id: 'driver_1',
      name: 'Driver',
      email: null,
      phone: '+919787654321',
      role: 'DELIVERY_PARTNER',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;
    prisma.deliveryPartner.findUnique = (async () => ({
      id: 'partner_1',
      partnerCode: 'DP-003',
      name: 'Driver',
      assignedVehicleId: null,
      depotId: null,
      assignedVehicle: null,
    })) as unknown as typeof prisma.deliveryPartner.findUnique;
    prisma.partnerDocument.findFirst = (async () => ({
      id: 'doc_1',
      fileUrl: null,
    })) as unknown as typeof prisma.partnerDocument.findFirst;

    let updatedData: Record<string, unknown> | null = null;
    prisma.partnerDocument.update = (async ({ data }: { data: Record<string, unknown> }) => {
      updatedData = data;
      return { id: 'doc_1', ...data };
    }) as unknown as typeof prisma.partnerDocument.update;

    const req = new NextRequest('http://localhost:3000/api/drivers/documents/puc', {
      method: 'POST',
      headers: { cookie: `auth_token=${driverToken}` },
      body: JSON.stringify({
        certificateNumber: 'PUC-2027-999',
        vehicleRegNumber: 'TN 58 AX 4821',
        fileUrl: '/uploads/documents/puc.pdf',
      }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 200);
    assert.ok(updatedData);
    assert.equal((updatedData as Record<string, unknown>).status, 'PENDING_VERIFICATION');
  });

  it('allows ADMIN to mark PUC document VERIFIED when partnerCode is provided', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origPartnerFind = prisma.deliveryPartner.findUnique;
    const origDocFind = prisma.partnerDocument.findFirst;
    const origDocCreate = prisma.partnerDocument.create;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryPartner.findUnique = origPartnerFind;
      prisma.partnerDocument.findFirst = origDocFind;
      prisma.partnerDocument.create = origDocCreate;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;
    prisma.deliveryPartner.findUnique = (async () => ({
      id: 'partner_1',
      partnerCode: 'DP-003',
    })) as unknown as typeof prisma.deliveryPartner.findUnique;
    prisma.partnerDocument.findFirst = (async () => null) as unknown as typeof prisma.partnerDocument.findFirst;

    let createdData: Record<string, unknown> | null = null;
    prisma.partnerDocument.create = (async ({ data }: { data: Record<string, unknown> }) => {
      createdData = data;
      return { id: 'doc_new', ...data };
    }) as unknown as typeof prisma.partnerDocument.create;

    const req = new NextRequest('http://localhost:3000/api/drivers/documents/puc', {
      method: 'PATCH',
      headers: { cookie: `auth_token=${adminToken}` },
      body: JSON.stringify({
        partnerCode: 'DP-003',
        docNumber: 'PUC-2027-888',
      }),
    });

    const res = await PATCH(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 200);
    assert.ok(createdData);
    assert.equal((createdData as Record<string, unknown>).status, 'VERIFIED');
  });
});
