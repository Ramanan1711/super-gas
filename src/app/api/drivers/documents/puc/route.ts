import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, validateBody, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse } from '@/lib/api-response';
import { updateDocumentPucSchema } from '@/lib/validations/auth.schema';

const handlePucUpdate = async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, updateDocumentPucSchema);
  const isAdmin = auth.user.role === 'ADMIN' || auth.user.role === 'SUPER_ADMIN';

  let partner;
  if (!isAdmin) {
    partner = await getPartnerForUser(auth.user.id);
  } else {
    const partnerCode = req.nextUrl.searchParams.get('partnerCode') || body.partnerCode;
    if (!partnerCode) {
      return badRequestResponse('partnerCode is required when updating a partner PUC document as admin.');
    }
    partner = await prisma.deliveryPartner.findUnique({
      where: { partnerCode },
    });
  }

  if (!partner) {
    return notFoundResponse('Delivery partner');
  }

  const certNumber = body.docNumber || body.certificateNumber;
  if (!certNumber) {
    return badRequestResponse('Valid PUC Certificate number is required.');
  }

  // Calculate renewal validity
  let validUntil = new Date(Date.now() + 365 * 86400000);
  const rawDate = body.validUntil || body.expiryDate;
  if (rawDate) {
    const parsed = new Date(rawDate);
    if (!isNaN(parsed.getTime())) {
      validUntil = parsed;
    }
  }

  // Only admins can mark compliance documents VERIFIED; driver submissions remain PENDING_VERIFICATION
  const targetStatus = isAdmin ? 'VERIFIED' : 'PENDING_VERIFICATION';
  const vehicleLabel = body.vehicleRegNumber || 'Assigned Vehicle';
  const statusRemark = isAdmin
    ? `Verified by admin for vehicle ${vehicleLabel}.`
    : `Submitted by partner for vehicle ${vehicleLabel}. Pending admin verification.`;

  // Find or create the PUC document
  const pucDoc = await prisma.partnerDocument.findFirst({
    where: {
      partnerId: partner.id,
      type: 'PUC_CERTIFICATE',
    },
  });

  let updatedDoc;
  if (pucDoc) {
    updatedDoc = await prisma.partnerDocument.update({
      where: { id: pucDoc.id },
      data: {
        docNumber: certNumber,
        status: targetStatus,
        validUntil,
        fileUrl: body.fileUrl || pucDoc.fileUrl,
        remarks: statusRemark,
      },
    });
  } else {
    updatedDoc = await prisma.partnerDocument.create({
      data: {
        partnerId: partner.id,
        type: 'PUC_CERTIFICATE',
        title: 'Vehicle Pollution Under Control (PUC)',
        docNumber: certNumber,
        status: targetStatus,
        validUntil,
        fileUrl: body.fileUrl || null,
        remarks: statusRemark,
      },
    });
  }

  return successResponse({
    message: isAdmin
      ? 'PUC certificate updated and verified successfully.'
      : 'PUC certificate submitted and pending admin verification.',
    document: updatedDoc,
  });
};

export const POST = withApiHandler(handlePucUpdate);
export const PATCH = withApiHandler(handlePucUpdate);

