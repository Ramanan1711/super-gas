import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  let partner = null;
  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (ownPartner) {
      partner = await prisma.deliveryPartner.findUnique({
        where: { id: ownPartner.id },
        include: { depot: true },
      });
    }
  } else {
    const partnerCode = req.nextUrl.searchParams.get('partnerCode');
    if (partnerCode) {
      partner = await prisma.deliveryPartner.findUnique({
        where: { partnerCode },
        include: {
          depot: true,
        },
      });
    }
  }

  if (!partner) {
    return notFoundResponse('Delivery partner');
  }

  // Get today's settlement strictly by IST businessDate
  const istDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const todayDate = new Date(istDateStr);
  const settlement = await prisma.dailySettlement.findUnique({
    where: {
      businessDate_partnerId: {
        businessDate: todayDate,
        partnerId: partner.id,
      },
    },
    include: {
      handovers: {
        orderBy: { handoverTime: 'desc' },
      },
    },
  });

  if (!settlement) {
    return successResponse({
      businessDate: new Date().toISOString().slice(0, 10),
      cashExpected: 0,
      cashHandedOver: 0,
      remainingBalance: 0,
      status: 'VERIFIED',
      progressPercent: 100,
      handovers: [],
    });
  }

  const expected = Number(settlement.cashExpected);
  const handedOver = Number(settlement.cashHandedOver);
  const remaining = Number(settlement.remainingBalance);
  const progressPercent = expected > 0 ? Math.min(100, Math.round((handedOver / expected) * 100)) : 100;

  return successResponse({
    id: settlement.id,
    partnerCode: partner.partnerCode,
    partnerName: partner.name,
    businessDate: settlement.businessDate.toISOString().slice(0, 10),
    cashExpected: expected,
    cashHandedOver: handedOver,
    remainingBalance: remaining,
    status: settlement.status,
    progressPercent,
    depotCounterInstruction: `Deposit remaining cash at ${partner.depot?.name || 'Madurai Depot'} Counter #2 before shift closing (21:30 IST).`,
    handovers: settlement.handovers.map((h) => ({
      ...h,
      amount: Number(h.amount),
    })),
  });
});
