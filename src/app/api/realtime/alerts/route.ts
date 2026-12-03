import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, requireAdmin, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, badRequestResponse } from '@/lib/api-response';
import { getSealedLiveAlertsQuery } from '@/lib/realtime';
import { resolveBranchDepot } from '@/lib/branch';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const isDriver = auth.user.role === 'DELIVERY_PARTNER';
  if (isDriver) {
    const partner = await getPartnerForUser(auth.user.id);
    const alerts = partner
      ? await prisma.liveDispatchAlert.findMany({
          where: {
            OR: [
              { title: { contains: partner.partnerCode, mode: 'insensitive' } },
              { title: { contains: partner.name, mode: 'insensitive' } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })
      : [];

    return successResponse({
      configured: Boolean(process.env.NEON_REALTIME_SECRET),
      sealedQuery: null,
      realtimeUrl: null,
      alerts,
    });
  }

  const branchParam = req.nextUrl.searchParams.get('branch');
  const selectedDepot = await resolveBranchDepot(branchParam);
  const whereClause = selectedDepot
    ? {
        OR: [
          { title: { contains: selectedDepot.code, mode: 'insensitive' as const } },
          { title: { contains: selectedDepot.city, mode: 'insensitive' as const } },
          { title: { contains: selectedDepot.name, mode: 'insensitive' as const } },
        ],
      }
    : undefined;

  const [sealed, alerts] = await Promise.all([
    getSealedLiveAlertsQuery(),
    prisma.liveDispatchAlert.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ]);

  if (!sealed) {
    return successResponse({
      configured: false,
      message: 'NEON_REALTIME_SECRET is not configured.',
      sealedQuery: null,
      realtimeUrl: process.env.NEON_REALTIME_URL || null,
      alerts,
    });
  }

  return successResponse({
    configured: true,
    sealedQuery: sealed,
    realtimeUrl: process.env.NEON_REALTIME_URL || null,
    alerts,
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { title, severity = 'INFO' } = body;

  if (!title || typeof title !== 'string') {
    return badRequestResponse('Title is required');
  }

  const alert = await prisma.liveDispatchAlert.create({
    data: {
      title: title.trim(),
      severity: typeof severity === 'string' ? severity : 'INFO',
    },
  });

  return successResponse(
    {
      message: 'Alert dispatched successfully',
      alert,
    },
    201
  );
});
