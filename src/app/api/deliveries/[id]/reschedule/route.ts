import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse, forbiddenResponse } from '@/lib/api-response';
import { rescheduleDeliverySchema } from '@/lib/validations/delivery.schema';
import { getAgencySettings } from '@/lib/agency-settings';
import { generateDailyCode } from '@/lib/code-generator';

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
    include: { trip: true, items: true },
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

  const settings = await getAgencySettings();
  const shouldAutoReschedule =
    settings.fleetControls.autoRescheduleFailedDrops && task.status !== 'RESCHEDULED';

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.deliveryTask.update({
      where: { id },
      data: {
        status: 'RESCHEDULED',
        rescheduledReason: validated.reason,
        notes: `${task.notes || ''} [Rescheduled: ${validated.reason}]`.trim(),
      },
    });

    if (!shouldAutoReschedule) {
      return { updated, rescheduledTask: null };
    }

    const baseDate = validated.rescheduleDate
      ? new Date(`${validated.rescheduleDate.slice(0, 10)}T00:00:00.000Z`)
      : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1));

    let nextTrip = await tx.deliveryTrip.findFirst({
      where: {
        partnerId: task.trip.partnerId,
        shiftDate: baseDate,
        status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!nextTrip) {
      nextTrip = await tx.deliveryTrip.create({
        data: {
          tripNumber: generateDailyCode('TRIP', baseDate),
          shiftDate: baseDate,
          partnerId: task.trip.partnerId,
          vehicleId: task.trip.vehicleId,
          routeName: task.trip.routeName,
          status: 'SCHEDULED',
        },
      });
    }

    const lastTask = await tx.deliveryTask.findFirst({
      where: { tripId: nextTrip.id },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });

    const rescheduledTask = await tx.deliveryTask.create({
      data: {
        tripId: nextTrip.id,
        customerId: task.customerId,
        sequence: (lastTask?.sequence ?? 0) + 1,
        status: 'PENDING',
        notes: `[Auto-rescheduled from task ${task.id}: ${validated.reason}]`,
        items: {
          create: task.items.map((item) => ({
            productId: item.productId,
            filledDelivered: item.filledDelivered,
            emptyCollected: item.emptyCollected,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
          })),
        },
      },
    });

    return { updated, rescheduledTask };
  });

  return successResponse({
    message: shouldAutoReschedule
      ? 'Delivery rescheduled and queued for next shift'
      : 'Delivery marked as rescheduled (auto-reschedule disabled in agency settings)',
    task: result.updated,
    rescheduledTask: result.rescheduledTask,
  });
});
