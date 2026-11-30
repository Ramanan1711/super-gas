import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, requireAdmin } from '@/lib/api-middleware';
import { successResponse, badRequestResponse } from '@/lib/api-response';
import { getSealedLiveAlertsQuery } from '@/lib/realtime';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const [sealed, alerts] = await Promise.all([
    getSealedLiveAlertsQuery(),
    prisma.liveDispatchAlert.findMany({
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
