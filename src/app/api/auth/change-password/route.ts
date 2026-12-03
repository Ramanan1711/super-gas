import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth } from '@/lib/api-middleware';
import {
  successResponse,
  badRequestResponse,
  unauthorizedResponse,
  errorResponse,
} from '@/lib/api-response';
import { hashPassword, verifyPassword } from '@/lib/password';
import { createSignedSessionToken, computePasswordVersion } from '@/lib/session';
import { checkRateLimitDistributed } from '@/lib/rate-limit';

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const rate = await checkRateLimitDistributed(`chg-pwd:${auth.user.id}`, 5, 15 * 60 * 1000);
  if (!rate.allowed) {
    return errorResponse(
      `Too many password change attempts. Try again in ${rate.retryAfterSeconds} seconds.`,
      'TOO_MANY_REQUESTS',
      429,
      undefined,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    );
  }

  const body = await req.json().catch(() => ({}));
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!currentPassword || newPassword.length < 6 || newPassword.length > 128) {
    return badRequestResponse('Current password and a new password (6–128 characters) are required.');
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.user.id },
    select: { id: true, role: true, passwordHash: true },
  });

  if (!user) {
    return unauthorizedResponse('User account not found.');
  }

  const isValid = await verifyPassword(currentPassword, user.passwordHash);
  if (!isValid) {
    return unauthorizedResponse('Current password is incorrect.');
  }

  const nextHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: nextHash },
  });

  // Issue a fresh session token bound to the new password version (revoking all prior tokens)
  const newPwdVer = await computePasswordVersion(nextHash);
  const newToken = await createSignedSessionToken(user.id, user.role, newPwdVer);
  const res = successResponse({
    message: 'Password updated successfully. All other sessions have been signed out.',
  });
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const isHttps = req.nextUrl.protocol === 'https:' || forwardedProto === 'https';
  res.cookies.set('auth_token', newToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && isHttps,
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
});
