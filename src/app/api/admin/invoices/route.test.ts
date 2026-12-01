import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/invoices/route';
import { createSignedSessionToken } from '@/lib/session';
import { prisma } from '@/lib/prisma';

describe('GET /api/admin/invoices enum & field mappings', () => {
  it('maps PARTIALLY_PAID, customerType, and UPI_QR/BANK_TRANSFER accurately', async (t) => {
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');
    const origUserFind = prisma.user.findUnique;
    const origInvFindMany = prisma.invoice.findMany;
    const origPayFindMany = prisma.paymentTransaction.findMany;
    const origCustFindMany = prisma.customer.findMany;
    t.after(() => {
      prisma.user.findUnique = origUserFind;
      prisma.invoice.findMany = origInvFindMany;
      prisma.paymentTransaction.findMany = origPayFindMany;
      prisma.customer.findMany = origCustFindMany;
    });

    prisma.user.findUnique = (async () => ({
      id: 'admin_1',
      name: 'Admin',
      email: 'admin@supergas.in',
      phone: '+919800000002',
      role: 'ADMIN',
      isActive: true,
    })) as unknown as typeof prisma.user.findUnique;

    const now = new Date('2026-12-01T10:00:00Z');
    prisma.invoice.findMany = (async () => [
      {
        id: 'inv_1',
        invoiceNumber: 'INV-20261201-001',
        createdAt: now,
        totalAmount: 2000,
        paidAmount: 1000,
        balanceDue: 1000,
        paymentStatus: 'PARTIALLY_PAID',
        customer: {
          name: 'Hotel Annapoorna',
          customerCode: 'CUS-00042',
          type: 'Commercial',
          customerType: 'COMMERCIAL',
          phone: '+919943211223',
          address: 'Madurai',
        },
        task: null,
        payments: [],
      },
    ]) as unknown as typeof prisma.invoice.findMany;

    prisma.paymentTransaction.findMany = (async () => [
      {
        id: 'pay_1',
        referenceNumber: 'UPI-123456',
        createdAt: now,
        amount: 1000,
        paymentMethod: 'UPI_QR',
        customer: {
          name: 'Hotel Annapoorna',
          customerCode: 'CUS-00042',
          phone: '+919943211223',
          address: 'Madurai',
        },
        invoice: { invoiceNumber: 'INV-20261201-001' },
        partner: { partnerCode: 'DP-003', name: 'Suresh' },
        notes: null,
      },
      {
        id: 'pay_2',
        referenceNumber: 'NEFT-999',
        createdAt: now,
        amount: 500,
        paymentMethod: 'BANK_TRANSFER',
        customer: {
          name: 'Hotel Annapoorna',
          customerCode: 'CUS-00042',
          phone: '+919943211223',
          address: 'Madurai',
        },
        invoice: null,
        partner: null,
        notes: null,
      },
    ]) as unknown as typeof prisma.paymentTransaction.findMany;

    prisma.customer.findMany = (async () => []) as unknown as typeof prisma.customer.findMany;

    const req = new NextRequest('http://localhost:3000/api/admin/invoices', {
      headers: { cookie: `auth_token=${adminToken}` },
    });
    const res = await GET(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 200);
    const json = await res.json();

    assert.equal(json.data.invoices[0].status, 'Partially Paid');
    assert.equal(json.data.invoices[0].category, 'Commercial');
    assert.equal(json.data.payments[0].method, 'UPI');
    assert.equal(json.data.payments[1].method, 'Bank Transfer');
  });
});
