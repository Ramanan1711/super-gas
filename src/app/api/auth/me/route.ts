import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';
import { normalizeAllowedPages } from '@/lib/admin-permissions';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const user = await prisma.user.findUnique({
    where: { id: auth.user.id },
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
    return notFoundResponse('User profile');
  }

  return successResponse({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      allowedPages:
        user.role === 'SUPER_ADMIN' ? null : normalizeAllowedPages(user.allowedPages),
    },
    partnerProfile: user.partnerProfile
      ? {
          id: user.partnerProfile.id,
          partnerCode: user.partnerProfile.partnerCode,
          name: user.partnerProfile.name,
          phone: user.partnerProfile.phone,
          altPhone: user.partnerProfile.altPhone,
          address: user.partnerProfile.address,
          bloodGroup: user.partnerProfile.bloodGroup,
          status: user.partnerProfile.status,
          depot: user.partnerProfile.depot,
          assignedVehicle: user.partnerProfile.assignedVehicle,
        }
      : null,
  });
});
