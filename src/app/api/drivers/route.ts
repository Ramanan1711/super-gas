import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, requireAdmin } from '@/lib/api-middleware';
import { successResponse, badRequestResponse } from '@/lib/api-response';
import { UserRole } from '@prisma/client';
import { hashPassword } from '@/lib/password';
import { resolveBranchDepot } from '@/lib/branch';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const branchParam = req.nextUrl.searchParams.get('branch');
  const selectedDepot =
    auth.user.role === 'DELIVERY_PARTNER' ? null : await resolveBranchDepot(branchParam);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [partners, allPartnerTasks, todayTransfers, unresolvedSettlements] = await Promise.all([
    prisma.deliveryPartner.findMany({
      where:
        auth.user.role === 'DELIVERY_PARTNER'
          ? { userId: auth.user.id }
          : selectedDepot
          ? { depotId: selectedDepot.id }
          : undefined,
      orderBy: { partnerCode: 'asc' },
      include: {
        assignedVehicle: {
          include: {
            inventory: {
              include: {
                product: true,
              },
            },
          },
        },
        depot: true,
        documents: true,
        trips: {
          where: {
            shiftDate: {
              gte: startOfToday,
            },
          },
          orderBy: { createdAt: 'desc' },
          include: {
            tasks: {
              include: {
                items: true,
              },
            },
          },
        },
        _count: {
          select: { trips: true },
        },
      },
    }),
    prisma.deliveryTask.findMany({
      select: {
        customerId: true,
        trip: { select: { partnerId: true } },
      },
    }),
    prisma.stockTransferLog.findMany({
      where: {
        transferDate: { gte: startOfToday },
        partnerId: { not: null },
      },
      orderBy: { transferDate: 'desc' },
      include: {
        items: true,
      },
    }),
    prisma.dailySettlement.findMany({
      where: {
        status: { in: ['PENDING_VERIFICATION', 'PARTIALLY_HANDED_OVER', 'DIFFERENCE_FOUND'] },
      },
      select: { partnerId: true, status: true },
    }),
  ]);

  const warningPartnerIds = new Set(unresolvedSettlements.map((s) => s.partnerId));
  const customerIdsByPartner = new Map<string, Set<string>>();
  for (const t of allPartnerTasks) {
    const pid = t.trip?.partnerId;
    if (!pid || !t.customerId) continue;
    let set = customerIdsByPartner.get(pid);
    if (!set) {
      set = new Set<string>();
      customerIdsByPartner.set(pid, set);
    }
    set.add(t.customerId);
  }
  const transfersByPartner = new Map<string, typeof todayTransfers>();
  for (const log of todayTransfers) {
    if (!log.partnerId) continue;
    const list = transfersByPartner.get(log.partnerId) ?? [];
    list.push(log);
    transfersByPartner.set(log.partnerId, list);
  }

  const transferStatsByPartner = new Map<
    string,
    {
      filledIssuedToday: number;
      filledReturnedToday: number;
      emptyDepositedToday: number;
      lastDispatchAt: Date | null;
    }
  >();

  for (const log of todayTransfers) {
    if (!log.partnerId) continue;
    const stats = transferStatsByPartner.get(log.partnerId) ?? {
      filledIssuedToday: 0,
      filledReturnedToday: 0,
      emptyDepositedToday: 0,
      lastDispatchAt: null,
    };

    const filledSum = log.items.reduce(
      (s: number, i: { filledQuantity: number }) => s + (i.filledQuantity || 0),
      0
    );
    const emptySum = log.items.reduce(
      (s: number, i: { emptyQuantity: number }) => s + (i.emptyQuantity || 0),
      0
    );

    if (log.transferType === 'LOAD_VEHICLE') {
      stats.filledIssuedToday += filledSum;
      if (!stats.lastDispatchAt || log.transferDate > stats.lastDispatchAt) {
        stats.lastDispatchAt = log.transferDate;
      }
    } else if (log.transferType === 'UNLOAD_VEHICLE') {
      stats.filledReturnedToday += filledSum;
      stats.emptyDepositedToday += emptySum;
    }

    transferStatsByPartner.set(log.partnerId, stats);
  }

  type PartnerWithRelations = (typeof partners)[number];
  const formattedPartners = partners.map((p: PartnerWithRelations) => {
    let filledCylinders = 0;
    let emptyCylinders = 0;
    const filledTypes: string[] = [];
    if (p.assignedVehicle?.inventory) {
      for (const s of p.assignedVehicle.inventory) {
        filledCylinders += s.filledCount || 0;
        emptyCylinders += s.emptyCount || 0;
        if (s.filledCount > 0 && s.product?.label) {
          filledTypes.push(s.product.label);
        }
      }
    }
    const cylinderTypeLabel = filledTypes.length > 0 ? filledTypes.join(', ') : 'Standard LPG Cylinders';

    const todayTrip = p.trips?.[0];
    const todayDeliveries = todayTrip?.tasks?.length || 0;

    let emptyCollectedToday = 0;
    for (const trip of p.trips || []) {
      for (const task of trip.tasks || []) {
        if (task.status === 'COMPLETED') {
          for (const item of task.items || []) {
            emptyCollectedToday += item.emptyCollected || 0;
          }
        }
      }
    }

    const tStats = transferStatsByPartner.get(p.id);
    const lastDispatchDate = tStats?.lastDispatchAt || todayTrip?.startedAt || null;
    const lastDispatch = lastDispatchDate
      ? new Date(lastDispatchDate).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : 'No Dispatch';

    // Calculate unique customers count assigned/served by this partner (across all trips)
    const customerIdSet = customerIdsByPartner.get(p.id) ?? new Set<string>();

    const partnerTransfers = transfersByPartner.get(p.id) ?? [];
    const photoDoc = p.documents?.find((d) => d.title === 'Partner Profile Photo');
    const activeGatePass =
      todayTrip || filledCylinders > 0 || (tStats?.filledIssuedToday ?? 0) > 0
        ? {
            code: todayTrip?.tripNumber || `#GP-${p.partnerCode.replace('DP-', '')}`,
            issuedAt: lastDispatch !== 'No Dispatch' ? `Issued ${lastDispatch}` : 'Gate Pass Active',
            loadedUnits: filledCylinders,
            operator: p.depot?.name ? `Depot: ${p.depot.name}` : 'Depot Gate',
            status: (todayTrip?.status === 'IN_PROGRESS' || filledCylinders > 0 ? 'Confirmed' : 'Pending') as
              | 'Confirmed'
              | 'Pending',
          }
        : null;

    const custodyLogs = partnerTransfers.slice(0, 5).map((log) => {
      const fSum = log.items.reduce((s: number, i: { filledQuantity: number }) => s + (i.filledQuantity || 0), 0);
      const eSum = log.items.reduce((s: number, i: { emptyQuantity: number }) => s + (i.emptyQuantity || 0), 0);
      const isLoad = log.transferType === 'LOAD_VEHICLE';
      return {
        id: log.id,
        action: isLoad ? 'Depot Dispatch Load' : 'Depot Return Unload',
        customer: log.transferCode || 'Depot Gate',
        time: new Date(log.transferDate).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
        changeText: isLoad
          ? `+${fSum} Filled`
          : `${fSum > 0 ? `-${fSum} Filled` : ''}${fSum > 0 && eSum > 0 ? ', ' : ''}${eSum > 0 ? `-${eSum} Empty` : ''}` || '0 Units',
      };
    });

    return {
      id: p.id,
      code: p.partnerCode,
      partnerCode: p.partnerCode,
      name: p.name,
      phone: p.phone,
      altPhone: p.altPhone,
      address: p.address,
      route: todayTrip?.routeName || p.depot?.city || p.address?.split(',')?.[0] || 'Central Route',
      bloodGroup: p.bloodGroup,
      status: p.status,
      todayTripStatus: todayTrip?.status || null,
      joiningDate: p.joiningDate,
      vehicle: p.assignedVehicle
        ? {
            id: p.assignedVehicle.id,
            regNumber: p.assignedVehicle.regNumber,
            model: p.assignedVehicle.model,
          }
        : null,
      filledCylinders,
      emptyCylinders,
      filledIssuedToday: tStats?.filledIssuedToday ?? 0,
      filledReturnedToday: tStats?.filledReturnedToday ?? 0,
      emptyCollectedToday,
      emptyDepositedToday: tStats?.emptyDepositedToday ?? 0,
      lastDispatch,
      cylinderTypeLabel,
      todayDeliveries,
      customersCount: customerIdSet.size,
      documentsCount: p.documents?.length || 0,
      documents: p.documents || [],
      photoUrl: photoDoc?.fileUrl || null,
      hasWarning: warningPartnerIds.has(p.id),
      activeGatePass,
      custodyLogs,
    };
  });

  return successResponse({
    partners: formattedPartners,
    count: formattedPartners.length,
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json();

  if (!body.name || !body.phone) {
    return badRequestResponse('Driver name and phone number are required.');
  }

  const cleanName = body.name.trim();
  const cleanPhone = body.phone.trim();
  const cleanEmail =
    body.email && typeof body.email === 'string' && body.email.trim()
      ? body.email.trim().toLowerCase()
      : null;

  // Generate partnerCode if not provided (start after existing beats DP-001..DP-005)
  let partnerCode = body.partnerCode?.trim();
  if (!partnerCode) {
    const allPartners = await prisma.deliveryPartner.findMany({
      select: { partnerCode: true },
    });
    let maxNum = 5;
    for (const p of allPartners) {
      const match = p.partnerCode?.match(/DP-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
    partnerCode = `DP-${String(maxNum + 1).padStart(3, '0')}`;
  }

  // Check uniqueness of partnerCode
  const existingCode = await prisma.deliveryPartner.findUnique({
    where: { partnerCode },
  });
  if (existingCode) {
    const allPartners = await prisma.deliveryPartner.findMany({
      select: { partnerCode: true },
    });
    let maxNum = 5;
    for (const p of allPartners) {
      const match = p.partnerCode?.match(/DP-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
    partnerCode = `DP-${String(maxNum + 2).padStart(3, '0')}`;
  }

  // Check uniqueness of phone in DeliveryPartner
  const existingPartnerPhone = await prisma.deliveryPartner.findUnique({
    where: { phone: cleanPhone },
  });
  if (existingPartnerPhone) {
    return badRequestResponse(`A delivery partner with phone number ${cleanPhone} already exists.`);
  }

  // Find depot from branch or default depot if none provided
  let depotId = body.depotId;
  if (!depotId && body.branch) {
    const branchDepot = await resolveBranchDepot(body.branch);
    if (branchDepot && !branchDepot.id.startsWith('__UNSEEDED_')) {
      depotId = branchDepot.id;
    }
  }
  if (!depotId) {
    const defaultDepot = await prisma.depot.findFirst();
    depotId = defaultDepot?.id;
  }

  // Validate provided password or generate a cryptographically random temporary password
  let rawPassword: string;
  let generatedTempPassword = false;
  if (body.password !== undefined && body.password !== null && String(body.password).trim() !== '') {
    const provided = String(body.password).trim();
    if (provided.length < 8) {
      return badRequestResponse('Password must be at least 8 characters long.');
    }
    rawPassword = provided;
  } else {
    rawPassword = crypto.randomBytes(9).toString('base64url');
    generatedTempPassword = true;
  }
  const passwordHash = await hashPassword(rawPassword);

  // Execute in transaction: find or create User, then create DeliveryPartner linked to User
  const result = await prisma.$transaction(async (tx) => {
    // Check if a User already exists with this phone
    let user = await tx.user.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: cleanPhone.startsWith('+91') ? cleanPhone.replace('+91', '').trim() : `+91${cleanPhone}` },
        ],
      },
      include: {
        partnerProfile: true,
      },
    });

    const grantAppAccess = body.grantAppAccess !== false;

    if (user) {
      if (user.partnerProfile) {
        throw new Error(
          `User with phone ${cleanPhone} is already linked to partner ${user.partnerProfile.partnerCode}.`
        );
      }
      // Ensure role is DELIVERY_PARTNER and respect grantAppAccess
      user = await tx.user.update({
        where: { id: user.id },
        data: {
          role: UserRole.DELIVERY_PARTNER,
          isActive: grantAppAccess,
          passwordHash,
        },
        include: {
          partnerProfile: true,
        },
      });
    } else {
      // Create new User
      user = await tx.user.create({
        data: {
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          passwordHash,
          role: UserRole.DELIVERY_PARTNER,
          isActive: grantAppAccess,
        },
        include: {
          partnerProfile: true,
        },
      });
    }

    // Resolve or create vehicle if plateNumber is provided without assignedVehicleId
    let resolvedVehicleId: string | null = body.assignedVehicleId || null;
    if (!resolvedVehicleId && body.plateNumber && typeof body.plateNumber === 'string' && body.plateNumber.trim()) {
      const regNumber = body.plateNumber.trim().toUpperCase();
      const parsedCap = parseInt(String(body.custodyLimit || '30'), 10);
      const existingVehicle = await tx.vehicle.findUnique({
        where: { regNumber },
        select: { id: true, depotId: true },
      });
      if (existingVehicle && depotId && existingVehicle.depotId && existingVehicle.depotId !== depotId) {
        throw new Error(
          `Vehicle ${regNumber} is already assigned to a different branch depot.`
        );
      }
      const vehicle = await tx.vehicle.upsert({
        where: { regNumber },
        update: {
          ...(body.vehicleType ? { model: String(body.vehicleType).trim() } : {}),
          ...(Number.isFinite(parsedCap) && parsedCap > 0 ? { capacity: parsedCap } : {}),
          ...(!existingVehicle?.depotId && depotId ? { depotId } : {}),
        },
        create: {
          regNumber,
          model: body.vehicleType ? String(body.vehicleType).trim() : 'Commercial Van',
          capacity: Number.isFinite(parsedCap) && parsedCap > 0 ? parsedCap : 30,
          depotId: depotId || null,
          isActive: true,
        },
      });
      resolvedVehicleId = vehicle.id;
    }

    const parsedDob = body.dateOfBirth ? new Date(body.dateOfBirth) : null;
    const parsedJoining = body.joiningDate ? new Date(body.joiningDate) : undefined;

    // Create DeliveryPartner linked to user
    const newPartner = await tx.deliveryPartner.create({
      data: {
        partnerCode,
        name: cleanName,
        phone: cleanPhone,
        altPhone: body.altPhone ? body.altPhone.trim() : null,
        address: body.address ? body.address.trim() : null,
        bloodGroup: body.bloodGroup || null,
        dateOfBirth: parsedDob && !isNaN(parsedDob.getTime()) ? parsedDob : null,
        ...(parsedJoining && !isNaN(parsedJoining.getTime()) ? { joiningDate: parsedJoining } : {}),
        status: body.status || 'ACTIVE',
        userId: user.id,
        depotId: depotId || null,
        assignedVehicleId: resolvedVehicleId,
      },
      include: {
        assignedVehicle: true,
        depot: true,
        user: {
          select: {
            id: true,
            phone: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    // Persist compliance documents if provided during onboarding
    const docCreates: Array<{
      partnerId: string;
      type: 'AADHAAR' | 'DRIVING_LICENSE' | 'INDEMNITY_BOND';
      title: string;
      docNumber: string;
      status: 'PENDING_VERIFICATION' | 'VERIFIED';
      fileUrl?: string | null;
      remarks: string | null;
    }> = [];
    if (body.photoUrl && String(body.photoUrl).trim()) {
      docCreates.push({
        partnerId: newPartner.id,
        type: 'AADHAAR',
        title: 'Partner Profile Photo',
        docNumber: partnerCode,
        status: 'VERIFIED',
        fileUrl: String(body.photoUrl).trim(),
        remarks: 'Uploaded during partner onboarding',
      });
    }
    if (body.aadhaarNumber && String(body.aadhaarNumber).trim()) {
      docCreates.push({
        partnerId: newPartner.id,
        type: 'AADHAAR',
        title: 'Aadhaar Identity Card',
        docNumber: String(body.aadhaarNumber).trim(),
        status: 'PENDING_VERIFICATION',
        remarks: body.beat ? `Assigned Beat: ${String(body.beat).trim()}` : null,
      });
    }
    if (body.licenseNumber && String(body.licenseNumber).trim()) {
      docCreates.push({
        partnerId: newPartner.id,
        type: 'DRIVING_LICENSE',
        title: 'Commercial Driving License',
        docNumber: String(body.licenseNumber).trim(),
        status: 'PENDING_VERIFICATION',
        remarks: null,
      });
    }
    if (body.indemnityBond) {
      docCreates.push({
        partnerId: newPartner.id,
        type: 'INDEMNITY_BOND',
        title: 'Partner Indemnity Bond',
        docNumber: body.cashLimit ? `LIMIT-${String(body.cashLimit).trim()}` : 'SIGNED',
        status: 'PENDING_VERIFICATION',
        remarks: body.handoverDock ? `Handover Dock: ${String(body.handoverDock).trim()}` : null,
      });
    }
    if (docCreates.length > 0) {
      await tx.partnerDocument.createMany({ data: docCreates });
    }

    return { newPartner, user, initialPassword: rawPassword };
  });

  return successResponse(
    {
      message: `Partner ${result.newPartner.name} (${result.newPartner.partnerCode}) created successfully with active login credentials.`,
      partner: result.newPartner,
      credentials: {
        phone: result.user.phone,
        role: result.user.role,
        ...(generatedTempPassword ? { temporaryPassword: result.initialPassword } : {}),
      },
    },
    201
  );
});

export const PATCH = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { id, partnerCode, status } = body;
  const allowedStatuses = ['ACTIVE', 'OFF_DUTY', 'SUSPENDED', 'ON_DUTY'];

  if ((!id && !partnerCode) || !status || !allowedStatuses.includes(String(status))) {
    return badRequestResponse('Valid partner identifier and status are required.');
  }

  const existing = await prisma.deliveryPartner.findFirst({
    where: id ? { OR: [{ id: String(id) }, { partnerCode: String(id) }] } : { partnerCode: String(partnerCode) },
    select: { id: true },
  });

  if (!existing) {
    return badRequestResponse('Delivery partner not found.');
  }

  const updated = await prisma.deliveryPartner.update({
    where: { id: existing.id },
    data: { status },
    select: { id: true, partnerCode: true, name: true, status: true },
  });

  return successResponse({ partner: updated });
});
