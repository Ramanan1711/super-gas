import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, validateBody, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse } from '@/lib/api-response';
import { updateProfileSchema } from '@/lib/validations/auth.schema';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  let partnerWhere: { id: string } | { partnerCode: string };
  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (!ownPartner) return notFoundResponse('Delivery partner');
    partnerWhere = { id: ownPartner.id };
  } else {
    const partnerCode = req.nextUrl.searchParams.get('partnerCode');
    if (!partnerCode) {
      return badRequestResponse('partnerCode query parameter is required');
    }
    partnerWhere = { partnerCode };
  }

  const partner = await prisma.deliveryPartner.findUnique({
    where: partnerWhere,
    include: {
      depot: true,
      assignedVehicle: true,
      user: {
        select: {
          email: true,
        },
      },
      documents: {
        select: {
          id: true,
          type: true,
          title: true,
          docNumber: true,
          status: true,
          validUntil: true,
        },
      },
    },
  });

  if (!partner) {
    return notFoundResponse('Delivery partner');
  }

  return successResponse(partner);
});

export const PATCH = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, updateProfileSchema);

  let partnerWhere: { id: string } | { partnerCode: string };
  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (!ownPartner) return notFoundResponse('Delivery partner');
    partnerWhere = { id: ownPartner.id };
  } else {
    const partnerCode = req.nextUrl.searchParams.get('partnerCode');
    if (!partnerCode) {
      return badRequestResponse('partnerCode query parameter is required');
    }
    partnerWhere = { partnerCode };
  }

  const partner = await prisma.deliveryPartner.findUnique({
    where: partnerWhere,
  });

  if (!partner) {
    return notFoundResponse('Delivery partner');
  }

  const updatedPartner = await prisma.$transaction(async (tx) => {
    const updated = await tx.deliveryPartner.update({
      where: { id: partner.id },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.phone ? { phone: body.phone } : {}),
        ...(body.altPhone !== undefined ? { altPhone: body.altPhone } : {}),
        ...(body.address ? { address: body.address } : {}),
        ...(body.bloodGroup ? { bloodGroup: body.bloodGroup } : {}),
      },
      include: {
        depot: true,
        assignedVehicle: true,
      },
    });

    if (partner.userId && (body.phone || body.name)) {
      await tx.user.update({
        where: { id: partner.userId },
        data: {
          ...(body.name ? { name: body.name } : {}),
          ...(body.phone ? { phone: body.phone } : {}),
        },
      });
    }

    return updated;
  });

  return successResponse(updatedPartner);
});
