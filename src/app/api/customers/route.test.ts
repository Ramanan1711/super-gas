import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET as listCustomers } from '@/app/api/customers/route';
import { GET as getCustomerDetail } from '@/app/api/customers/[id]/route';
import { GET as getCustomerLedger } from '@/app/api/customers/[id]/ledger/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('Customer PII & Financial Ledger Access Control', () => {
  it('scopes GET /api/customers to assigned trip customers without financial fields for DELIVERY_PARTNER', async (t) => {
    const driverToken = await createSignedSessionToken('driver_1', 'DELIVERY_PARTNER');
    const origUserFind = prisma.user.findUnique;
    const origPartnerFind = prisma.deliveryPartner.findUnique;
    const origCustCount = prisma.customer.count;
    const origCustFindMany = prisma.customer.findMany;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.deliveryPartner.findUnique = origPartnerFind;
      prisma.customer.count = origCustCount;
      prisma.customer.findMany = origCustFindMany;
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

    let capturedWhere: Record<string, unknown> = {};
    let capturedSelect: Record<string, unknown> = {};
    prisma.customer.count = (async () => 1) as unknown as typeof prisma.customer.count;
    prisma.customer.findMany = (async ({
      where,
      select,
    }: {
      where?: Record<string, unknown>;
      select?: Record<string, unknown>;
    }) => {
      capturedWhere = where ?? {};
      capturedSelect = select ?? {};
      return [{ id: 'cust_1', name: 'Assigned Customer', phone: '+919999999999' }];
    }) as unknown as typeof prisma.customer.findMany;

    const req = new NextRequest('http://localhost:3000/api/customers', {
      method: 'GET',
      headers: { cookie: `auth_token=${driverToken}` },
    });
    const res = await listCustomers(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 200);
    assert.deepEqual(capturedWhere.deliveryTasks, {
      some: { trip: { partnerId: 'partner_1' } },
    });
    assert.equal(capturedSelect.creditLimit, undefined);
    assert.equal(capturedSelect.currentBalance, undefined);
  });

  it('blocks DELIVERY_PARTNER from GET /api/customers/[id] and GET /api/customers/[id]/ledger', async (t) => {
    const driverToken = await createSignedSessionToken('driver_1', 'DELIVERY_PARTNER');
    const origUserFind = prisma.user.findUnique;
    prisma.user.findUnique = (async () => ({
      id: 'driver_1',
      name: 'Driver',
      email: null,
      phone: '+919787654321',
      role: 'DELIVERY_PARTNER',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
    });

    const detailReq = new NextRequest('http://localhost:3000/api/customers/cust_1', {
      method: 'GET',
      headers: { cookie: `auth_token=${driverToken}` },
    });
    const detailRes = await getCustomerDetail(detailReq, {
      params: Promise.resolve({ id: 'cust_1' }),
    });
    assert.equal(detailRes.status, 403);

    const ledgerReq = new NextRequest('http://localhost:3000/api/customers/cust_1/ledger', {
      method: 'GET',
      headers: { cookie: `auth_token=${driverToken}` },
    });
    const ledgerRes = await getCustomerLedger(ledgerReq, {
      params: Promise.resolve({ id: 'cust_1' }),
    });
    assert.equal(ledgerRes.status, 403);
  });
});
