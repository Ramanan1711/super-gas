import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, validateBody, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';
import { getAgencySettings } from '@/lib/agency-settings';
import { createExpenseSchema } from '@/lib/validations/expense.schema';
import { generateDailyCode } from '@/lib/code-generator';
import { resolveBranchDepot } from '@/lib/branch';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const partnerCode = req.nextUrl.searchParams.get('partnerCode');
  const status = req.nextUrl.searchParams.get('status');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const ownPartner = await getPartnerForUser(auth.user.id);
    if (!ownPartner) {
      return successResponse({
        metrics: { totalSubmitted: 0, totalApproved: 0, totalPending: 0, totalRejected: 0, entryCount: 0 },
        claims: [],
      });
    }
    where.partnerId = ownPartner.id;
  } else if (partnerCode && partnerCode !== 'ALL' && partnerCode !== 'all') {
    const partner = await prisma.deliveryPartner.findUnique({
      where: { partnerCode },
    });

    if (!partner) {
      return successResponse({
        metrics: { totalSubmitted: 0, totalApproved: 0, totalPending: 0, totalRejected: 0, entryCount: 0 },
        claims: [],
      });
    }

    where.partnerId = partner.id;
  }

  if (status && status !== 'All' && status !== 'ALL') {
    where.status = status.toUpperCase();
  }

  if (auth.user.role !== 'DELIVERY_PARTNER') {
    const branchParam = req.nextUrl.searchParams.get('branch');
    const selectedDepot = await resolveBranchDepot(branchParam);
    if (selectedDepot) {
      where.partner = { depotId: selectedDepot.id };
    }
  }

  const claims = await prisma.expenseClaim.findMany({
    where,
    include: {
      partner: {
        include: {
          depot: { select: { name: true, code: true } },
        },
      },
      vehicle: true,
      reviewedBy: {
        select: { id: true, name: true, role: true },
      },
    },
    orderBy: { claimDate: 'desc' },
  });

  // Calculate summary metrics
  let totalSubmitted = 0;
  let totalApproved = 0;
  let totalPending = 0;
  let totalRejected = 0;

  claims.forEach((c) => {
    const amt = Number(c.amount);
    totalSubmitted += amt;
    if (c.status === 'APPROVED') totalApproved += amt;
    if (c.status === 'PENDING') totalPending += amt;
    if (c.status === 'REJECTED') totalRejected += amt;
  });

  return successResponse({
    metrics: {
      totalSubmitted,
      totalApproved,
      totalPending,
      totalRejected,
      entryCount: claims.length,
    },
    claims: claims.map((c) => ({
      ...c,
      amount: Number(c.amount),
      disbursedAmount: Number(c.disbursedAmount ?? 0),
    })),
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, createExpenseSchema);

  // Resolve partner (DELIVERY_PARTNER is locked to their own profile)
  let partnerId = body.partnerId;
  let partner;
  if (auth.user.role === 'DELIVERY_PARTNER') {
    partner = await getPartnerForUser(auth.user.id);
  } else {
    const partnerCode = body.partnerCode || (partnerId && partnerId.startsWith('DP-') ? partnerId : undefined);
    if (partnerCode || (partnerId && !partnerId.startsWith('DP-'))) {
      partner = await prisma.deliveryPartner.findFirst({
        where: {
          OR: [
            ...(partnerId && !partnerId.startsWith('DP-') ? [{ id: partnerId }] : []),
            ...(partnerCode ? [{ partnerCode }] : []),
          ],
        },
        include: {
          assignedVehicle: true,
        },
      });
    } else {
      // Admin-recorded Agency / Other expenses without a specific driver:
      // attach to the branch's primary active partner (or first active partner) for ledger custody.
      const depot = await resolveBranchDepot(body.branch);
      partner = await prisma.deliveryPartner.findFirst({
        where: {
          status: 'ACTIVE',
          ...(depot ? { depotId: depot.id } : {}),
        },
        include: {
          assignedVehicle: true,
        },
        orderBy: { createdAt: 'asc' },
      });
      if (!partner) {
        partner = await prisma.deliveryPartner.findFirst({
          include: { assignedVehicle: true },
          orderBy: { createdAt: 'asc' },
        });
      }
    }
  }

  if (!partner) {
    return notFoundResponse('Delivery partner');
  }
  partnerId = partner.id;

  // Resolve vehicle
  let vehicleId = body.vehicleId;
  if (!vehicleId || vehicleId.startsWith('TN')) {
    if (body.vehicleReg) {
      const v = await prisma.vehicle.findUnique({ where: { regNumber: body.vehicleReg } });
      if (v) vehicleId = v.id;
    }
    if (!vehicleId && partner.assignedVehicleId) {
      vehicleId = partner.assignedVehicleId;
    }
    if (!vehicleId) {
      const defaultV = await prisma.vehicle.findFirst();
      if (defaultV) vehicleId = defaultV.id;
    }
  }

  if (!vehicleId) {
    return notFoundResponse('Vehicle');
  }

  // Auto-generate collision-proof claim number EXP-YYYYMMDD-XXXXXX
  const now = new Date();
  const claimNumber = generateDailyCode('EXP', now);

  const settings = await getAgencySettings();
  const autoApprovalLimit = settings.fleetControls.expenseAutoApprovalLimit ?? 0;
  const isAutoApproved = autoApprovalLimit > 0 && body.amount <= autoApprovalLimit;

  const isAdminPaid = auth.user.role !== 'DELIVERY_PARTNER' && body.paymentStatus === 'Paid';
  const adminMethod =
    auth.user.role !== 'DELIVERY_PARTNER' && typeof body.paymentMethod === 'string'
      ? body.paymentMethod.trim()
      : '';
  const adminLedgerTag =
    auth.user.role !== 'DELIVERY_PARTNER' && typeof body.ledgerTag === 'string'
      ? body.ledgerTag.trim()
      : '';
  const claim = await prisma.expenseClaim.create({
    data: {
      claimNumber,
      partnerId,
      vehicleId,
      category: body.category,
      categoryLabel: body.categoryLabel || body.category.replace(/_/g, ' '),
      amount: body.amount,
      description: body.description,
      receiptUrl: body.receiptUrl || null,
      status: isAdminPaid || isAutoApproved ? 'APPROVED' : 'PENDING',
      adminRemark:
        auth.user.role !== 'DELIVERY_PARTNER'
          ? `Recorded${isAdminPaid ? ' & paid' : ''} by Admin${adminLedgerTag ? ` (${adminLedgerTag})` : ''}`
          : isAutoApproved
            ? `Auto-approved within fleet expense limit (≤ ₹${autoApprovalLimit})`
            : null,
      referenceNumber: adminMethod || null,
      reviewedById: isAdminPaid ? auth.user.id : null,
      reviewedAt: isAdminPaid || isAutoApproved ? now : null,
      paymentStatus: isAdminPaid ? 'Paid in Full' : 'Unpaid',
      disbursedAmount: isAdminPaid ? body.amount : 0,
      claimDate: body.claimDate ? new Date(body.claimDate) : now,
    },
    include: {
      vehicle: true,
    },
  });

  return successResponse({
    message: isAutoApproved
      ? `Expense claim auto-approved (within ₹${autoApprovalLimit} fleet limit).`
      : 'Expense claim lodged successfully for Admin audit.',
    claim: {
      ...claim,
      amount: Number(claim.amount),
      disbursedAmount: Number(claim.disbursedAmount),
    },
  }, 201);
});
