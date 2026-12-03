import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse } from '@/lib/api-response';
import { resolveBranchDepot } from '@/lib/branch';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const partnerCode = req.nextUrl.searchParams.get('partnerCode');
  const filter = req.nextUrl.searchParams.get('filter') || 'All';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (!ownPartner) {
      return successResponse({ settlements: [], count: 0 });
    }
    where.partnerId = ownPartner.id;
  } else if (partnerCode && partnerCode !== 'ALL' && partnerCode !== 'all') {
    const partner = await prisma.deliveryPartner.findUnique({
      where: { partnerCode },
    });

    if (!partner) {
      return successResponse({ settlements: [], count: 0 });
    }

    where.partnerId = partner.id;
  } else {
    const branchParam = req.nextUrl.searchParams.get('branch');
    const selectedDepot = await resolveBranchDepot(branchParam);
    if (selectedDepot) {
      where.partner = { depotId: selectedDepot.id };
    }
  }

  if (filter === 'Verified') {
    where.status = 'VERIFIED';
  } else if (filter === 'Partially Handed Over') {
    where.status = 'PARTIALLY_HANDED_OVER';
  } else if (filter === 'Pending Verification' || filter === 'Pending') {
    where.status = 'PENDING_VERIFICATION';
  } else if (
    filter === 'Difference Found' ||
    filter === 'Discrepancy Found' ||
    filter === 'Rejected'
  ) {
    where.status = 'DIFFERENCE_FOUND';
  }

  const settlements = await prisma.dailySettlement.findMany({
    where,
    include: {
      partner: {
        include: {
          depot: { select: { name: true, code: true } },
        },
      },
      handovers: {
        orderBy: { handoverTime: 'desc' },
      },
    },
    orderBy: { businessDate: 'desc' },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const formatted = settlements.map((s: any) => {
    let displayStatus = 'Verified';
    if (s.status === 'PENDING_VERIFICATION') displayStatus = 'Pending Verification';
    if (s.status === 'PARTIALLY_HANDED_OVER') displayStatus = 'Partially Handed Over';
    if (s.status === 'DIFFERENCE_FOUND') displayStatus = 'Difference Found';

    const dateFormatted = new Date(s.businessDate).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const remaining = Number(s.remainingBalance);
    const shortfall = Number(s.shortfallAmount);
    return {
      id: s.id,
      date: dateFormatted,
      status: displayStatus,
      rawStatus: s.status,
      partnerName: s.partner?.name || 'Delivery Partner',
      partnerCode: s.partner?.partnerCode || 'DP-000',
      depotName: s.partner?.depot?.name || null,
      depotCode: s.partner?.depot?.code || null,
      expectedAmount: Number(s.cashExpected),
      handedOverAmount: Number(s.cashHandedOver),
      remainingAmount: remaining,
      shortfall: shortfall > 0 ? shortfall : undefined,
      footerStatusText: s.auditRemarks || (remaining === 0 ? 'Fully Cleared' : 'In Progress'),
      isShortfallNotice: s.status === 'DIFFERENCE_FOUND',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      handovers: (s.handovers || []).map((h: any) => ({ ...h, amount: Number(h.amount) })),
    };
  });

  return successResponse({
    filter,
    settlements: formatted,
  });
});
