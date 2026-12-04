import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, validateBody } from '@/lib/api-middleware';
import { successResponse, unauthorizedResponse, errorResponse } from '@/lib/api-response';
import { loginSchema } from '@/lib/validations/auth.schema';
import { createSignedSessionToken, computePasswordVersion } from '@/lib/session';
import { hashPassword, verifyPassword } from '@/lib/password';
import { checkRateLimitDistributed, clearRateLimit } from '@/lib/rate-limit';

export const POST = withApiHandler(async (req: NextRequest) => {
  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';

  const body = await validateBody(req, loginSchema);
  const cleanIdentifier = body.phoneOrEmail.trim();
  const digitsOnly = cleanIdentifier.replace(/\D/g, '');
  const normalizedRateIdentifier =
    !cleanIdentifier.includes('@') && digitsOnly.length >= 10
      ? digitsOnly.slice(-10)
      : cleanIdentifier.toLowerCase();
  const rateKey = `login:${clientIp}:${normalizedRateIdentifier}`;
  const ipRateKey = `login-ip:${clientIp}`;
  const [rate, ipRate] = await Promise.all([
    checkRateLimitDistributed(rateKey, 10, 15 * 60 * 1000),
    checkRateLimitDistributed(ipRateKey, 40, 15 * 60 * 1000),
  ]);
  const blockedRate = !rate.allowed ? rate : !ipRate.allowed ? ipRate : null;
  if (blockedRate) {
    return errorResponse(
      `Too many login attempts. Please try again in ${blockedRate.retryAfterSeconds} seconds.`,
      'TOO_MANY_REQUESTS',
      429,
      undefined,
      { 'Retry-After': String(blockedRate.retryAfterSeconds) }
    );
  }

  // Normalize phone / email / partnerCode lookup

  const searchPhones = [
    cleanIdentifier,
    cleanIdentifier.startsWith('+91') ? cleanIdentifier.replace('+91', '').trim() : `+91${cleanIdentifier}`,
  ];
  if (digitsOnly.length >= 10) {
    const last10 = digitsOnly.slice(-10);
    searchPhones.push(last10, `+91${last10}`, `+91 ${last10}`);
  }

  // Find user by phone, email, or partner code
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { phone: { in: searchPhones } },
        { email: { equals: cleanIdentifier, mode: 'insensitive' } },
        { partnerProfile: { partnerCode: { equals: cleanIdentifier, mode: 'insensitive' } } },
      ],
      isActive: true,
    },
    include: {
      partnerProfile: {
        include: {
          depot: true,
          assignedVehicle: true,
        },
      },
    },
  });

  if (!user) {
    return unauthorizedResponse('Invalid credentials.');
  }

  // Verify password against stored scrypt hash (or legacy sha256 hash)
  const isValidPassword = await verifyPassword(body.password, user.passwordHash);

  if (!isValidPassword) {
    return unauthorizedResponse('Invalid credentials.');
  }

  await Promise.all([clearRateLimit(rateKey), clearRateLimit(ipRateKey)]);

  // Upgrade legacy sha256$ hashes to scrypt$ on successful login
  let currentHash = user.passwordHash;
  if (!user.passwordHash.startsWith('scrypt$')) {
    const upgradedHash = await hashPassword(body.password);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: upgradedHash },
    });
    currentHash = upgradedHash;
  }

  // Create cryptographically signed user session token bound to current password version
  const pwdVer = await computePasswordVersion(currentHash);
  const sessionToken = await createSignedSessionToken(user.id, user.role, pwdVer);
  const sessionData = {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
    partnerProfile: user.partnerProfile
      ? {
          id: user.partnerProfile.id,
          partnerCode: user.partnerProfile.partnerCode,
          name: user.partnerProfile.name,
          status: user.partnerProfile.status,
          depot: user.partnerProfile.depot?.name,
          vehicle: user.partnerProfile.assignedVehicle?.regNumber,
        }
      : null,
  };

  const res = successResponse(sessionData, 200);

  // Set session cookies (valid for 7 days). Only set Secure when actually served over HTTPS
  // so plain-HTTP local/LAN `next start` demos do not silently drop cookies.
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const isHttps = req.nextUrl.protocol === 'https:' || forwardedProto === 'https';
  const isProd = process.env.NODE_ENV === 'production' && isHttps;
  const cookieOptions = {
    path: '/',
    httpOnly: false,
    sameSite: 'lax' as const,
    secure: isProd,
    maxAge: 60 * 60 * 24 * 7,
  };

  res.cookies.set('auth_token', sessionToken, {
    ...cookieOptions,
    httpOnly: true,
  });
  res.cookies.set('user_role', user.role, cookieOptions);
  res.cookies.set('user_id', user.id, cookieOptions);
  res.cookies.set('user_name', user.name, cookieOptions);

  if (user.partnerProfile?.partnerCode) {
    res.cookies.set('partner_code', user.partnerProfile.partnerCode, cookieOptions);
  } else {
    res.cookies.delete('partner_code');
  }

  return res;
});
