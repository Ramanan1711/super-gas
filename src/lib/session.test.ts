import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { createSignedSessionToken, verifySessionToken } from '@/lib/session';
import { hashPassword, verifyPassword } from '@/lib/password';
import { requireAuth, requireAdmin, requireSuperAdmin } from '@/lib/api-middleware';
import { prisma } from '@/lib/prisma';

describe('Session Token Signing & Verification', () => {
  it('round-trips a valid signed token for each role', async () => {
    for (const role of ['SUPER_ADMIN', 'ADMIN', 'DELIVERY_PARTNER'] as const) {
      const token = await createSignedSessionToken('user_123', role);
      const session = await verifySessionToken(token);
      assert.ok(session);
      assert.equal(session.userId, 'user_123');
      assert.equal(session.role, role);
    }
  });

  it('rejects tampered role or signature', async () => {
    const token = await createSignedSessionToken('user_123', 'DELIVERY_PARTNER');
    const tamperedRole = token.replace('.DELIVERY_PARTNER.', '.SUPER_ADMIN.');
    assert.equal(await verifySessionToken(tamperedRole), null);

    const tamperedSig = token.slice(0, -4) + '0000';
    assert.equal(await verifySessionToken(tamperedSig), null);
  });

  it('rejects unsigned legacy sg_sess_<userId>_<timestamp> tokens', async () => {
    const forgedLegacy = `sg_sess_user123_${Date.now()}`;
    assert.equal(await verifySessionToken(forgedLegacy), null);
  });

  it('rejects expired tokens (> 7 days)', async () => {
    const token = await createSignedSessionToken('user_123', 'ADMIN');
    const raw = token.slice('sg_sess_'.length).split('.');
    // Replace timestamp with 8 days ago (invalidates HMAC too, and even if re-signed would be expired)
    const eightDaysAgo = Date.now() - 8 * 24 * 60 * 60 * 1000;
    const expired = `sg_sess_${raw[0]}.${raw[1]}.${eightDaysAgo}.${raw[3]}`;
    assert.equal(await verifySessionToken(expired), null);
  });
});

describe('Password Hashing & Verification', () => {
  it('hashes with scrypt$ and verifies matching passwords', async () => {
    const hash = await hashPassword('MySecurePass!99');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(await verifyPassword('MySecurePass!99', hash), true);
    assert.equal(await verifyPassword('WrongPass', hash), false);
  });

  it('rejects dummy seeded placeholder hashes and plaintext', async () => {
    assert.equal(
      await verifyPassword('supergas123', 'pbkdf2_sha256$260000$supergas$hashedpassword'),
      false
    );
    assert.equal(await verifyPassword('supergas123', 'supergas123'), false);
  });
});

describe('API Auth & RBAC Guards', () => {
  it('rejects unauthenticated requests and ignores x-user-id / user_id cookie spoofing', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/metrics', {
      headers: {
        'x-user-id': 'admin_1',
        cookie: 'user_id=admin_1',
      },
    });
    const auth = await requireAuth(req);
    assert.equal(auth.authorized, false);
    if (!auth.authorized) {
      assert.equal(auth.response.status, 401);
    }
  });

  it('enforces role hierarchy on requireAdmin and requireSuperAdmin', async (t) => {
    const driverToken = await createSignedSessionToken('driver_1', 'DELIVERY_PARTNER');
    const adminToken = await createSignedSessionToken('admin_1', 'ADMIN');

    const origFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = async ({ where }: { where: { id: string } }) => {
      if (where.id === 'driver_1') {
        return {
          id: 'driver_1',
          name: 'Driver',
          email: null,
          phone: '+919787654321',
          role: 'DELIVERY_PARTNER',
          isActive: true,
        };
      }
      if (where.id === 'admin_1') {
        return {
          id: 'admin_1',
          name: 'Admin',
          email: 'admin@supergas.in',
          phone: '+919800000002',
          role: 'ADMIN',
          isActive: true,
        };
      }
      return null;
    };
    t.after(() => {
      prisma.user.findUnique = origFindUnique;
    });

    const driverReq = new NextRequest('http://localhost:3000/api/admin/metrics', {
      headers: { cookie: `auth_token=${driverToken}` },
    });
    const driverAdminCheck = await requireAdmin(driverReq);
    assert.equal(driverAdminCheck.authorized, false);
    if (!driverAdminCheck.authorized) {
      assert.equal(driverAdminCheck.response.status, 403);
    }

    const adminReq = new NextRequest('http://localhost:3000/api/admin/users', {
      headers: { cookie: `auth_token=${adminToken}` },
    });
    const adminCheck = await requireAdmin(adminReq);
    assert.equal(adminCheck.authorized, true);

    const superAdminCheck = await requireSuperAdmin(adminReq);
    assert.equal(superAdminCheck.authorized, false);
    if (!superAdminCheck.authorized) {
      assert.equal(superAdminCheck.response.status, 403);
    }
  });
});
