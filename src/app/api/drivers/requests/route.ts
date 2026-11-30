import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, badRequestResponse } from '@/lib/api-response';

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json().catch(() => ({}));
  const type = typeof body.type === 'string' ? body.type : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

  if (type !== 'VEHICLE_SWAP' && type !== 'REFRESHER_TRAINING') {
    return badRequestResponse('Unsupported request type.');
  }

  const partner = await getPartnerForUser(auth.user.id);
  const actorLabel = partner ? `${partner.partnerCode} (${partner.name})` : auth.user.name;

  const title =
    type === 'VEHICLE_SWAP'
      ? `Vehicle swap requested by ${actorLabel}${notes ? `: ${notes}` : ''}`
      : `Hazardous LPG refresher training requested by ${actorLabel}`;

  const alert = await prisma.liveDispatchAlert.create({
    data: {
      title,
      severity: 'INFO',
    },
  });

  return successResponse(
    {
      message:
        type === 'VEHICLE_SWAP'
          ? 'Vehicle swap request sent to Depot Yard Admin.'
          : 'Refresher training registration submitted to Depot Admin.',
      request: alert,
    },
    201
  );
});
