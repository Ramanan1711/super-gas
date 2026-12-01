import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, validateBody, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';
import { createHandoverEventSchema } from '@/lib/validations/settlement.schema';
import { getAgencySettings } from '@/lib/agency-settings';
import { DeliveryTransactionService } from '@/services/delivery-transaction.service';

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, createHandoverEventSchema);

  let partnerId: string | undefined;

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (!ownPartner) {
      return notFoundResponse('Delivery partner');
    }
    partnerId = ownPartner.id;
  } else {
    partnerId = body.partnerId;

    if (!partnerId || partnerId.startsWith('DP-')) {
      let partner = await prisma.deliveryPartner.findUnique({
        where: { partnerCode: partnerId || body.partnerCode || 'DP-003' },
      });
      if (!partner && body.partnerCode) {
        partner = await prisma.deliveryPartner.findUnique({
          where: { partnerCode: body.partnerCode },
        });
      }
      if (!partner) {
        partner = await prisma.deliveryPartner.findFirst({
          where: { status: { in: ['ACTIVE', 'ON_DUTY'] } },
          orderBy: { createdAt: 'desc' },
        });
      }
      if (!partner) {
        return notFoundResponse('Delivery partner');
      }
      partnerId = partner.id;
    }
  }

  const settings = await getAgencySettings();
  const cutoffTime = settings.fleetControls.dailyCashHandoverCutoffTime || '19:30';
  const nowHHMM = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
  const isLateDrop = nowHHMM > cutoffTime;

  const result = await DeliveryTransactionService.recordCashHandover({
    ...body,
    partnerId,
  });

  return successResponse({
    message: `Cash handover ${result.handoverEvent.handoverCode} recorded and verified with depot.${isLateDrop ? ` Flagged as late drop (past ${cutoffTime} cutoff).` : ''}${body.dropType === 'END_OF_SHIFT' ? ' Driver status updated to OFF_DUTY.' : ''}`,
    isLateDrop,
    cutoffTime,
    ...result,
  }, 201);
});
