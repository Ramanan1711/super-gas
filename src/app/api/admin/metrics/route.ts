import { NextRequest } from 'next/server';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse } from '@/lib/api-response';
import { prisma } from '@/lib/prisma';
import {
  resolveBranchDepot,
  buildBranchCustomerWhere,
  DEFAULT_BRANCH_OPTIONS,
} from '@/lib/branch';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const branchParam = req.nextUrl.searchParams.get('branch');
  const [selectedDepot, allDepots] = await Promise.all([
    resolveBranchDepot(branchParam),
    prisma.depot.findMany({
      orderBy: { city: 'asc' },
      select: { id: true, code: true, name: true, city: true },
    }),
  ]);

  const customerWhere = selectedDepot ? buildBranchCustomerWhere(selectedDepot) : undefined;
  const partnerWhere = selectedDepot ? { depotId: selectedDepot.id } : undefined;
  const vehicleWhere = selectedDepot ? { depotId: selectedDepot.id } : undefined;
  const taskWhere = selectedDepot
    ? { trip: { partner: { depotId: selectedDepot.id } } }
    : undefined;
  const invoiceWhere = selectedDepot
    ? { OR: [{ task: taskWhere }, { customer: customerWhere }] }
    : undefined;
  const paymentWhere = selectedDepot
    ? { OR: [{ partner: partnerWhere }, { customer: customerWhere }] }
    : undefined;

  const now = new Date();
  const istTodayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  const istTodayDate = new Date(istTodayStr);
  const todayStart = new Date(istTodayDate.getTime() - 5.5 * 60 * 60 * 1000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);

  const [
    totalCustomers,
    totalDrivers,
    totalVehicles,
    pendingDeliveries,
    completedDeliveries,
    pendingExpenseClaims,
    depotStocks,
    vehicleStocks,
    todaySettlement,
    invoiceAgg,
    recentTasks,
    recentSettlements,
    digitalPaymentsAgg,
    outstandingAgg,
    partiallyPaidCount,
    recentExpenses,
    activePartnersCustody,
  ] = await Promise.all([
    prisma.customer.count({ where: customerWhere }),
    prisma.deliveryPartner.count({
      where: {
        status: { in: ['ACTIVE', 'ON_DUTY'] },
        ...(partnerWhere || {}),
      },
    }),
    prisma.vehicle.count({
      where: {
        isActive: true,
        ...(vehicleWhere || {}),
      },
    }),
    prisma.deliveryTask.count({
      where: {
        status: 'PENDING',
        createdAt: { gte: todayStart },
        ...(taskWhere || {}),
      },
    }),
    prisma.deliveryTask.count({
      where: {
        status: 'COMPLETED',
        deliveredAt: { gte: todayStart },
        ...(taskWhere || {}),
      },
    }),
    prisma.expenseClaim.count({
      where: {
        status: 'PENDING',
        ...(partnerWhere ? { partner: partnerWhere } : {}),
      },
    }),
    prisma.depotInventory.findMany({
      where: selectedDepot ? { depotId: selectedDepot.id } : undefined,
      include: { product: true, depot: true },
    }),
    prisma.vehicleInventory.findMany({
      where: selectedDepot ? { vehicle: { depotId: selectedDepot.id } } : undefined,
    }),
    prisma.dailySettlement.aggregate({
      where: {
        businessDate: { gte: istTodayDate },
        ...(partnerWhere ? { partner: partnerWhere } : {}),
      },
      _sum: {
        cashExpected: true,
        cashHandedOver: true,
        remainingBalance: true,
      },
    }),
    prisma.invoice.aggregate({
      where: {
        ...(invoiceWhere || {}),
        createdAt: { gte: todayStart },
      },
      _sum: {
        totalAmount: true,
        paidAmount: true,
      },
      _count: {
        id: true,
      },
    }),
    prisma.deliveryTask.findMany({
      where: {
        status: 'COMPLETED',
        deliveredAt: { gte: thirtyDaysAgo },
        ...(taskWhere || {}),
      },
      select: {
        deliveredAt: true,
        items: {
          select: {
            filledDelivered: true,
            emptyCollected: true,
          },
        },
      },
    }),
    prisma.dailySettlement.findMany({
      where: {
        businessDate: { gte: thirtyDaysAgo },
        ...(partnerWhere ? { partner: partnerWhere } : {}),
      },
      include: {
        partner: { select: { name: true, partnerCode: true } },
      },
      orderBy: { businessDate: 'desc' },
    }),
    prisma.paymentTransaction.aggregate({
      where: {
        paymentMethod: { in: ['UPI_QR', 'BANK_TRANSFER'] },
        createdAt: { gte: todayStart },
        ...(paymentWhere || {}),
      },
      _sum: { amount: true },
    }),
    prisma.customer.aggregate({
      where: {
        currentBalance: { gt: 0 },
        ...(customerWhere || {}),
      },
      _sum: { currentBalance: true },
    }),
    prisma.invoice.count({
      where: {
        paymentStatus: 'PARTIALLY_PAID',
        ...(invoiceWhere || {}),
      },
    }),
    prisma.expenseClaim.findMany({
      where: {
        claimDate: { gte: monthStart },
        ...(partnerWhere ? { partner: partnerWhere } : {}),
      },
      include: {
        partner: { select: { name: true, partnerCode: true } },
      },
      orderBy: { claimDate: 'desc' },
    }),
    prisma.deliveryPartner.findMany({
      where: {
        status: { in: ['ACTIVE', 'ON_DUTY'] },
        ...(partnerWhere || {}),
      },
      include: {
        assignedVehicle: {
          include: { inventory: true },
        },
        dailySettlements: {
          orderBy: { businessDate: 'desc' },
          take: 1,
        },
      },
    }),
  ]);

  let totalFilledCylinders = 0;
  let totalEmptyCylinders = 0;
  let totalDamagedCylinders = 0;

  depotStocks.forEach((item: { filledCount: number; emptyCount: number; damagedCount: number }) => {
    totalFilledCylinders += item.filledCount;
    totalEmptyCylinders += item.emptyCount;
    totalDamagedCylinders += item.damagedCount;
  });

  let totalVehicleFilled = 0;
  let totalVehicleEmpty = 0;
  vehicleStocks.forEach((v: { filledCount: number; emptyCount: number }) => {
    totalVehicleFilled += v.filledCount;
    totalVehicleEmpty += v.emptyCount;
  });

  const [completedTaskItems, completedDeliveriesList] = await Promise.all([
    prisma.deliveryItem.findMany({
      where: {
        task: {
          status: 'COMPLETED',
          ...(customerWhere ? { customer: customerWhere } : {}),
        },
      },
      select: {
        filledDelivered: true,
        emptyCollected: true,
        task: { select: { customerId: true } },
      },
    }),
    prisma.delivery.findMany({
      where: {
        status: 'DELIVERED',
        ...(customerWhere ? { customer: customerWhere } : {}),
      },
    }),
  ]);
  const holdingByCustomer = new Map<string, number>();
  for (const item of completedTaskItems) {
    const cid = item.task.customerId;
    holdingByCustomer.set(
      cid,
      (holdingByCustomer.get(cid) || 0) + (item.filledDelivered - item.emptyCollected)
    );
  }
  let customerHolding = 0;
  for (const net of holdingByCustomer.values()) {
    customerHolding += Math.max(0, net);
  }
  if (completedTaskItems.length === 0) {
    for (const d of completedDeliveriesList) {
      customerHolding += Math.max(0, d.quantity - (d.emptyCollected || 0));
    }
  }

  const totalDepotCylinders = totalFilledCylinders + totalEmptyCylinders + totalDamagedCylinders;
  const totalVehicleCylinders = totalVehicleFilled + totalVehicleEmpty;
  const cylindersInCirculation = totalDepotCylinders + totalVehicleCylinders + customerHolding;

  const totalRevenue = Number(invoiceAgg._sum.totalAmount ?? invoiceAgg._sum.paidAmount ?? 0);
  const todayInvoicesCount = invoiceAgg._count.id ?? 0;
  const todayCollection =
    Number(todaySettlement._sum.cashHandedOver ?? 0) + Number(digitalPaymentsAgg._sum.amount ?? 0);
  const activeVehicles = totalVehicles;

  // Build live chart series for Today (6 x 4h slots), 7 Days, and 30 Days (5 x 6-day buckets)

  const todaySlots = [
    { label: '08:00', startH: 0, endH: 10 },
    { label: '10:00', startH: 10, endH: 12 },
    { label: '12:00', startH: 12, endH: 14 },
    { label: '14:00', startH: 14, endH: 16 },
    { label: '16:00', startH: 16, endH: 18 },
    { label: '18:00', startH: 18, endH: 24 },
  ];

  const todayMovement = todaySlots.map((slot) => {
    let filled = 0;
    let empty = 0;
    for (const t of recentTasks) {
      if (!t.deliveredAt || t.deliveredAt < todayStart) continue;
      const h = t.deliveredAt.getHours();
      if (h >= slot.startH && h < slot.endH) {
        for (const item of t.items) {
          filled += item.filledDelivered;
          empty += item.emptyCollected;
        }
      }
    }
    return { label: slot.label, filled, empty };
  });

  const toIstDateKey = (dt: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(dt);

  const buildDaySeries = (days: number) => {
    const map = new Map<string, { label: string; filled: number; empty: number; expected: number; actual: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(istTodayDate.getTime() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label =
        days <= 7
          ? d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
          : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
      map.set(key, { label, filled: 0, empty: 0, expected: 0, actual: 0 });
    }

    for (const t of recentTasks) {
      if (!t.deliveredAt) continue;
      const key = toIstDateKey(t.deliveredAt);
      const bucket = map.get(key);
      if (!bucket) continue;
      for (const item of t.items) {
        bucket.filled += item.filledDelivered;
        bucket.empty += item.emptyCollected;
      }
    }

    for (const s of recentSettlements) {
      const key = s.businessDate.toISOString().slice(0, 10);
      const bucket = map.get(key);
      if (!bucket) continue;
      bucket.expected += Number(s.cashExpected);
      bucket.actual += Number(s.cashHandedOver);
    }

    return Array.from(map.values());
  };

  const sevenDayRaw = buildDaySeries(7);
  const thirtyDayRaw = buildDaySeries(30);

  // Bucket 30 days into 6 points (5 days each) for clean chart display
  const thirtyDayBuckets = Array.from({ length: 6 }, (_, idx) => {
    const slice = thirtyDayRaw.slice(idx * 5, idx * 5 + 5);
    return {
      label: slice[0]?.label || `W${idx + 1}`,
      filled: slice.reduce((s, x) => s + x.filled, 0),
      empty: slice.reduce((s, x) => s + x.empty, 0),
      expected: slice.reduce((s, x) => s + x.expected, 0),
      actual: slice.reduce((s, x) => s + x.actual, 0),
    };
  });

  const todayCollectionSeries = [
    {
      label: 'Today',
      expected: Number(todaySettlement._sum.cashExpected || 0),
      actual: Number(todaySettlement._sum.cashHandedOver || 0),
    },
  ];

  const totalDeliv = pendingDeliveries + completedDeliveries;
  const completionRate = totalDeliv > 0 ? Math.round((completedDeliveries / totalDeliv) * 100) : 0;

  // Live financial & operational summaries
  const upiCollected = Number(digitalPaymentsAgg._sum.amount ?? 0);
  const totalOutstanding = Number(outstandingAgg._sum.currentBalance ?? 0);

  let expensesToday = 0;
  let pendingTotal = 0;
  let approvedTodayAmount = 0;
  let approvedTodayCount = 0;
  let rejectedTodayCount = 0;
  let monthlyExpenseTotal = 0;
  let latestPendingClaim: {
    id: string;
    claimNumber: string;
    categoryLabel: string;
    amount: number;
    description: string | null;
    partnerName: string;
    status: string;
  } | null = null;

  for (const exp of recentExpenses) {
    const expAmount = Number(exp.amount || 0);
    monthlyExpenseTotal += expAmount;
    const isToday = exp.claimDate >= todayStart;
    if (isToday) expensesToday += expAmount;
    if (exp.status === 'PENDING') {
      pendingTotal += expAmount;
      if (!latestPendingClaim) {
        latestPendingClaim = {
          id: exp.id,
          claimNumber: exp.claimNumber,
          categoryLabel: exp.categoryLabel || exp.category,
          amount: expAmount,
          description: exp.description,
          partnerName: exp.partner?.name || 'Delivery Partner',
          status: exp.status,
        };
      }
    } else if (exp.status === 'APPROVED' && isToday) {
      approvedTodayAmount += expAmount;
      approvedTodayCount += 1;
    } else if (exp.status === 'REJECTED' && isToday) {
      rejectedTodayCount += 1;
    }
  }

  if (!latestPendingClaim && pendingExpenseClaims > 0) {
    const fallbackPending = await prisma.expenseClaim.findFirst({
      where: {
        status: 'PENDING',
        ...(partnerWhere ? { partner: partnerWhere } : {}),
      },
      include: {
        partner: { select: { name: true } },
      },
      orderBy: { claimDate: 'desc' },
    });
    if (fallbackPending) {
      latestPendingClaim = {
        id: fallbackPending.id,
        claimNumber: fallbackPending.claimNumber,
        categoryLabel: fallbackPending.categoryLabel || fallbackPending.category,
        amount: Number(fallbackPending.amount || 0),
        description: fallbackPending.description,
        partnerName: fallbackPending.partner?.name || 'Delivery Partner',
        status: fallbackPending.status,
      };
    }
  }

  const awaitingSettlements = recentSettlements.filter((s) => s.status !== 'VERIFIED');
  const settlementExpected = recentSettlements.reduce((sum, s) => sum + Number(s.cashExpected || 0), 0);
  const settlementHandedOver = recentSettlements.reduce((sum, s) => sum + Number(s.cashHandedOver || 0), 0);
  const settlementShortfall = recentSettlements.reduce((sum, s) => sum + Number(s.remainingBalance || 0), 0);
  const flaggedSettlement = awaitingSettlements.find((s) => Number(s.remainingBalance || 0) > 0) || awaitingSettlements[0] || null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const custodyRows = activePartnersCustody.map((p: any) => {
    const invList = p.assignedVehicle?.inventory || [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filledHeld = invList.reduce((s: number, i: any) => s + (i.filledCount || 0), 0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const emptyHeld = invList.reduce((s: number, i: any) => s + (i.emptyCount || 0), 0);
    const latestSet = p.dailySettlements?.[0];
    const settlementStatus = !latestSet
      ? 'Not Submitted'
      : latestSet.status === 'VERIFIED'
      ? 'Verified'
      : latestSet.status === 'PENDING_VERIFICATION'
      ? 'Submitted'
      : 'Under Review';

    return {
      id: p.id,
      name: p.name,
      partnerCode: p.partnerCode,
      phone: p.phone,
      filledHeld,
      emptyHeld,
      capacity: p.assignedVehicle?.capacity || 30,
      settlementStatus,
    };
  });

  const highestEmptiesPartner = [...custodyRows].sort((a, b) => b.emptyHeld - a.emptyHeld)[0] || null;

  return successResponse({
    totalRevenue,
    todayCollection,
    activeVehicles,
    cylindersInCirculation,
    warehouseCylinders: totalDepotCylinders,
    vanCylinders: totalVehicleCylinders,
    customerHolding,
    completionRate,
    upiCollected,
    totalOutstanding,
    partiallyPaidCount,
    expensesToday,
    charts: {
      movement: {
        Today: todayMovement,
        '7 Days': sevenDayRaw.map(({ label, filled, empty }) => ({ label, filled, empty })),
        '30 Days': thirtyDayBuckets.map(({ label, filled, empty }) => ({ label, filled, empty })),
      },
      collection: {
        Today: todayCollectionSeries,
        '7 Days': sevenDayRaw.map(({ label, expected, actual }) => ({ label, expected, actual })),
        '30 Days': thirtyDayBuckets.map(({ label, expected, actual }) => ({ label, expected, actual })),
      },
    },
    metrics: {
      totalRevenue,
      todayCollection,
      activeVehicles,
      cylindersInCirculation,
      warehouseCylinders: totalDepotCylinders,
      vanCylinders: totalVehicleCylinders,
      completedDeliveries,
      pendingDeliveries,
      completionRate,
    },
    fleet: {
      activeDrivers: totalDrivers,
      activeVehicles: totalVehicles,
      totalCustomers,
    },
    deliveries: {
      pending: pendingDeliveries,
      completed: completedDeliveries,
      totalToday: totalDeliv,
      completionRate,
    },
    cashReconciliation: {
      cashExpected: Number(todaySettlement._sum.cashExpected || 0),
      cashReceived: Number(todaySettlement._sum.cashHandedOver || 0),
      pendingHandover: Number(todaySettlement._sum.remainingBalance || 0),
      settlementStatus:
        Number(todaySettlement._sum.remainingBalance || 0) > 0
          ? 'PENDING_VERIFICATION'
          : 'VERIFIED',
    },
    settlementSummary: {
      awaitingReviewCount: awaitingSettlements.length,
      totalExpected: settlementExpected,
      totalHandedOver: settlementHandedOver,
      totalShortfall: settlementShortfall,
      flaggedPartnerLabel: flaggedSettlement?.partner
        ? `${flaggedSettlement.partner.name} - ${flaggedSettlement.partner.partnerCode}`
        : null,
    },
    custodyRows,
    highestEmptiesPartner,
    expenseSummary: {
      pendingCount: pendingExpenseClaims,
      pendingTotal,
      approvedTodayAmount,
      approvedTodayCount,
      rejectedTodayCount,
      monthlyTotal: monthlyExpenseTotal,
      latestPendingClaim,
    },
    inventory: {
      depotFilled: totalFilledCylinders,
      depotEmpty: totalEmptyCylinders,
      depotDamaged: totalDamagedCylinders,
      vehicleFilled: totalVehicleFilled,
      vehicleEmpty: totalVehicleEmpty,
      totalInDepot: totalDepotCylinders,
      totalInVehicle: totalVehicleCylinders,
      totalInCirculation: cylindersInCirculation,
      customerHolding,
    },
    pendingApprovals: {
      expenseClaims: pendingExpenseClaims,
    },
    todayInvoicesCount,
    branches: allDepots.length > 0 ? allDepots : DEFAULT_BRANCH_OPTIONS,
    activeBranch: selectedDepot,
  });
});
