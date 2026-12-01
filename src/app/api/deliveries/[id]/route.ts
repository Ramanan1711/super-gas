import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import {
  successResponse,
  badRequestResponse,
  notFoundResponse,
} from '@/lib/api-response';
import { updateLegacyDeliverySchema } from '@/lib/validations/delivery.schema';

export const PATCH = withApiHandler(async (
  req: NextRequest,
  context?: { params?: Promise<Record<string, string | string[]>> }
) => {
  // Legacy Delivery records have no partner/trip ownership; only ADMIN / SUPER_ADMIN may update them.
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const params = await context?.params;
  const id = Array.isArray(params?.id) ? params?.id[0] : params?.id;

  if (!id) {
    return badRequestResponse('Delivery ID is required in URL parameter.');
  }

  const body = await req.json();
  const validated = updateLegacyDeliverySchema.parse(body);

  const existing = await prisma.delivery.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

  if (!existing) {
    return notFoundResponse('Delivery');
  }

  const updateData: {
    status?: string;
    emptyCollected?: number;
    paymentMethod?: string;
    paymentStatus?: string;
    notes?: string | null;
    deliveredAt?: Date | null;
  } = {};

  if (validated.status !== undefined) {
    updateData.status = validated.status;
    if (validated.status === 'DELIVERED' && existing.status !== 'DELIVERED') {
      updateData.deliveredAt = new Date();
    } else if (validated.status !== 'DELIVERED') {
      updateData.deliveredAt = null;
    }
  }
  if (validated.emptyCollected !== undefined) {
    updateData.emptyCollected = validated.emptyCollected;
  }
  if (validated.paymentMethod !== undefined) {
    updateData.paymentMethod = validated.paymentMethod;
  }
  if (validated.paymentStatus !== undefined) {
    updateData.paymentStatus = validated.paymentStatus;
  }
  if (validated.notes !== undefined) {
    updateData.notes = validated.notes;
  }

  const updated = await prisma.delivery.update({
    where: { id },
    data: updateData,
    include: {
      customer: true,
    },
  });

  return successResponse(updated);
});
