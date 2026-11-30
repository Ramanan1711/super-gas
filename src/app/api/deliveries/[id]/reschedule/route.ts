import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse, forbiddenResponse } from '@/lib/api-response';
import { rescheduleDeliverySchema } from '@/lib/validations/delivery.schema';

export const POST = withApiHandler(async (
  req: NextRequest,
  context?: { params?: Promise<Record<string, string | string[]>> }
) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const params = await context?.params;
  const id = Array.isArray(params?.id) ? params?.id[0] : params?.id;

  if (!id) {
    return badRequestResponse('Task ID is required');
  }

  const body = await req.json();
  const validated = rescheduleDeliverySchema.parse({
    ...body,
    taskId: id,
  });

  const task = await prisma.deliveryTask.findUnique({
    where: { id },
    include: { trip: true },
  });

  if (!task) {
    return notFoundResponse('Delivery task');
  }

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const partner = await getPartnerForUser(auth.user.id);
    if (!partner || task.trip.partnerId !== partner.id) {
      return forbiddenResponse('You can only reschedule deliveries assigned to your own trips.');
    }
  }

  const updated = await prisma.deliveryTask.update({
    where: { id },
    data: {
      status: 'RESCHEDULED',
      rescheduledReason: validated.reason,
      notes: `${task.notes || ''} [Rescheduled: ${validated.reason}]`.trim(),
    },
  });

  return successResponse({
    message: 'Delivery rescheduled successfully',
    task: updated,
  });
});
