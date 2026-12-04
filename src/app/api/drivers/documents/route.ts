import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse } from '@/lib/api-response';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  let partnerId: string | undefined;
  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (!ownPartner) return notFoundResponse('Delivery partner');
    partnerId = ownPartner.id;
  } else {
    const partnerCode = req.nextUrl.searchParams.get('partnerCode');
    if (!partnerCode) {
      return badRequestResponse('partnerCode query parameter is required');
    }
    const partner = await prisma.deliveryPartner.findUnique({
      where: { partnerCode },
      select: { id: true },
    });
    partnerId = partner?.id;
  }

  if (!partnerId) {
    return notFoundResponse('Delivery partner');
  }

  const documents = await prisma.partnerDocument.findMany({
    where: { partnerId },
    orderBy: { createdAt: 'asc' },
  });

  const verifiedCount = documents.filter((d: { status: string }) => d.status === 'VERIFIED').length;
  const pendingCount = documents.filter((d: { status: string }) => d.status === 'PENDING_VERIFICATION' || d.status === 'EXPIRING_SOON').length;
  const issuesCount = documents.filter((d: { status: string }) => d.status === 'EXPIRED' || d.status === 'ACTION_REQUIRED' || d.status === 'REJECTED').length;

  return successResponse({
    metrics: {
      verified: verifiedCount,
      pending: pendingCount,
      issues: issuesCount,
    },
    documents,
  });
});
