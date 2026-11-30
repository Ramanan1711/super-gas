import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth } from '@/lib/api-middleware';
import { successResponse, badRequestResponse, unauthorizedResponse } from '@/lib/api-response';
import { hashPassword, verifyPassword } from '@/lib/password';

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json().catch(() => ({}));
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!currentPassword || newPassword.length < 6) {
    return badRequestResponse('Current password and a new password (min 6 characters) are required.');
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.user.id },
    select: { id: true, passwordHash: true },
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

  return successResponse({
    message: 'Password updated successfully.',
  });
});
