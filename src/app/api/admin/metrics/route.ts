import { NextRequest } from 'next/server';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse } from '@/lib/api-response';
import { prisma } from '@/lib/prisma';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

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
  ] = await Promise.all([
    prisma.customer.count(),
    prisma.deliveryPartner.count({ where: { status: { in: ['ACTIVE', 'ON_DUTY'] } } }),
    prisma.vehicle.count({ where: { isActive: true } }),
    prisma.deliveryTask.count({ where: { status: 'PENDING' } }),
    prisma.deliveryTask.count({ where: { status: 'COMPLETED' } }),
    prisma.expenseClaim.count({ where: { status: 'PENDING' } }),
    prisma.depotInventory.findMany({
      include: { product: true, depot: true },
    }),
    prisma.vehicleInventory.findMany(),
    prisma.dailySettlement.findFirst({
      orderBy: { businessDate: 'desc' },
    }),
    prisma.invoice.aggregate({
      _sum: {
        totalAmount: true,
        paidAmount: true,
      },
    }),
    prisma.deliveryTask.findMany({
      where: {
        status: 'COMPLETED',
        deliveredAt: { gte: thirtyDaysAgo },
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
      },
      select: {
        businessDate: true,
        cashExpected: true,
        cashHandedOver: true,
      },
      orderBy: { businessDate: 'asc' },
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

  const completedDeliveriesList = await prisma.delivery.findMany({
    where: { status: 'DELIVERED' },
  });
  let customerHolding = 0;
  for (const d of completedDeliveriesList) {
    customerHolding += Math.max(0, d.quantity - (d.emptyCollected || 0));
  }

  const totalDepotCylinders = totalFilledCylinders + totalEmptyCylinders + totalDamagedCylinders;
  const totalVehicleCylinders = totalVehicleFilled + totalVehicleEmpty;
  const cylindersInCirculation = totalDepotCylinders + totalVehicleCylinders + customerHolding;

  const totalRevenue = invoiceAgg._sum.paidAmount ?? invoiceAgg._sum.totalAmount ?? 0;
  const todayCollection = todaySettlement?.cashHandedOver ?? 0;
  const activeVehicles = totalVehicles;

  // Build live chart series for Today (6 x 4h slots), 7 Days, and 30 Days (5 x 6-day buckets)
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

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

  const buildDaySeries = (days: number) => {
    const map = new Map<string, { label: string; filled: number; empty: number; expected: number; actual: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(todayStart.getTime() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label =
        days <= 7
          ? d.toLocaleDateString('en-US', { weekday: 'short' })
          : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      map.set(key, { label, filled: 0, empty: 0, expected: 0, actual: 0 });
    }

    for (const t of recentTasks) {
      if (!t.deliveredAt) continue;
      const key = t.deliveredAt.toISOString().slice(0, 10);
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
      bucket.expected += s.cashExpected;
      bucket.actual += s.cashHandedOver;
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
      expected: todaySettlement?.cashExpected || 0,
      actual: todaySettlement?.cashHandedOver || 0,
    },
  ];

  return successResponse({
    totalRevenue,
    todayCollection,
    activeVehicles,
    cylindersInCirculation,
    warehouseCylinders: totalDepotCylinders,
    vanCylinders: totalVehicleCylinders,
    customerHolding,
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
    },
    fleet: {
      activeDrivers: totalDrivers,
      activeVehicles: totalVehicles,
      totalCustomers,
    },
    deliveries: {
      pending: pendingDeliveries,
      completed: completedDeliveries,
      totalToday: pendingDeliveries + completedDeliveries,
    },
    cashReconciliation: {
      cashExpected: todaySettlement?.cashExpected || 0,
      cashReceived: todaySettlement?.cashHandedOver || 0,
      pendingHandover: todaySettlement?.remainingBalance || 0,
      settlementStatus: todaySettlement?.status || 'VERIFIED',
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
  });
});
