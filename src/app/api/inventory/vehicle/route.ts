import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  let queryParam: string | null = null;

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const partner = await getPartnerForUser(auth.user.id);
    if (!partner?.assignedVehicle) {
      return notFoundResponse('Assigned vehicle');
    }
    queryParam = partner.assignedVehicle.id;
  } else {
    queryParam =
      req.nextUrl.searchParams.get('regNumber') ||
      req.nextUrl.searchParams.get('vehicleReg') ||
      req.nextUrl.searchParams.get('vehicleId');
  }

  if (!queryParam) {
    queryParam = 'TN 58 AX 4821';
  }

  const vehicle = await prisma.vehicle.findFirst({
    where: {
      OR: [
        { regNumber: queryParam },
        { id: queryParam },
      ],
    },
    include: {
      depot: true,
      inventory: {
        include: {
          product: true,
        },
      },
    },
  });

  if (!vehicle) {
    return notFoundResponse('Vehicle');
  }

  // Calculate totals from actual vehicle inventory records
  let totalFilled = 0;
  let totalEmpty = 0;
  let totalDamaged = 0;

  const stockList = vehicle.inventory.map((inv: {
    product: { id: string; code: string; label: string; unitPrice: number; weightKg: number };
    filledCount: number;
    emptyCount: number;
    damagedCount: number;
  }) => {
    totalFilled += inv.filledCount;
    totalEmpty += inv.emptyCount;
    totalDamaged += inv.damagedCount;

    return {
      productId: inv.product.id,
      productCode: inv.product.code,
      label: inv.product.label,
      weightKg: inv.product.weightKg,
      unitPrice: inv.product.unitPrice,
      filled: inv.filledCount,
      empty: inv.emptyCount,
      damaged: inv.damagedCount,
      total: inv.filledCount + inv.emptyCount + inv.damagedCount,
    };
  });

  // Fetch stock transfer logs & completed delivery tasks for this vehicle to build live movement history
  const [transferLogs, completedTasks] = await Promise.all([
    prisma.stockTransferLog.findMany({
      where: { vehicleId: vehicle.id },
      include: {
        depot: { select: { name: true } },
        items: { include: { product: { select: { label: true } } } },
      },
      orderBy: { transferDate: 'desc' },
      take: 25,
    }),
    prisma.deliveryTask.findMany({
      where: {
        status: 'COMPLETED',
        trip: { vehicleId: vehicle.id },
      },
      include: {
        customer: { select: { name: true } },
        invoice: { select: { invoiceNumber: true } },
        items: { include: { product: { select: { label: true } } } },
      },
      orderBy: { deliveredAt: 'desc' },
      take: 25,
    }),
  ]);

  const formatTime = (date: Date) =>
    date.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

  type MovementEntry = {
    id: string;
    sortAt: number;
    type: 'delivered' | 'empty-collected' | 'stock-issued' | 'handed-over';
    title: string;
    subtitle: string;
    subDetail?: string;
    time: string;
    badgeText: string;
    badgeStyle: string;
    footerText: string;
    footerStyle?: string;
  };

  const rawMovements: MovementEntry[] = [];

  for (const log of transferLogs) {
    const totalFilledMoved = log.items.reduce((s: number, i: { filledQuantity: number }) => s + i.filledQuantity, 0);
    const totalEmptyMoved = log.items.reduce((s: number, i: { emptyQuantity: number }) => s + i.emptyQuantity, 0);
    const specSummary =
      log.items.length === 1
        ? log.items[0].product.label
        : 'Cylinders Multi-Spec';
    const isLoad = log.transferType === 'LOAD_VEHICLE';
    const qty = isLoad ? totalFilledMoved || totalEmptyMoved : totalEmptyMoved || totalFilledMoved;

    rawMovements.push({
      id: `trf-${log.id}`,
      sortAt: new Date(log.transferDate).getTime(),
      type: isLoad ? 'stock-issued' : 'handed-over',
      title: isLoad ? `${qty}x ${specSummary}` : `${qty}x Empty Handed Over`,
      subtitle: `${log.transferCode}${log.depot?.name ? ` • ${log.depot.name}` : ''}`,
      subDetail: log.notes || undefined,
      time: formatTime(new Date(log.transferDate)),
      badgeText: isLoad ? `+${totalFilledMoved} Filled` : `-${totalEmptyMoved || qty} Empty`,
      badgeStyle: isLoad ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700',
      footerText: isLoad ? 'Depot Dispatch' : 'Handed Over',
      footerStyle: isLoad ? 'text-emerald-600' : 'text-slate-400',
    });
  }

  for (const task of completedTasks) {
    const dt = task.deliveredAt || task.updatedAt;
    const totalDelivered = task.items.reduce((s: number, i: { filledDelivered: number }) => s + i.filledDelivered, 0);
    const totalEmptyCollected = task.items.reduce((s: number, i: { emptyCollected: number }) => s + i.emptyCollected, 0);
    const primaryLabel =
      task.items.length === 1
        ? task.items[0].product.label
        : 'Cylinders Multi-Spec';
    const invLabel = task.invoice?.invoiceNumber ? ` • #${task.invoice.invoiceNumber}` : '';

    if (totalDelivered > 0) {
      rawMovements.push({
        id: `del-${task.id}`,
        sortAt: new Date(dt).getTime(),
        type: 'delivered',
        title: `${totalDelivered}x ${primaryLabel}`,
        subtitle: `${task.customer.name}${invLabel}`,
        time: formatTime(new Date(dt)),
        badgeText: `-${totalDelivered} Filled`,
        badgeStyle: 'bg-rose-100 text-rose-700',
        footerText: 'Delivered',
        footerStyle: 'text-slate-400',
      });
    }

    if (totalEmptyCollected > 0) {
      rawMovements.push({
        id: `emp-${task.id}`,
        sortAt: new Date(dt).getTime() - 1,
        type: 'empty-collected',
        title: `${totalEmptyCollected}x ${primaryLabel}`,
        subtitle: `${task.customer.name}${invLabel}`,
        time: formatTime(new Date(dt)),
        badgeText: `+${totalEmptyCollected} Empty`,
        badgeStyle: 'bg-blue-100 text-blue-700',
        footerText: 'Collected',
        footerStyle: 'text-slate-400',
      });
    }
  }

  const movements = rawMovements
    .sort((a, b) => b.sortAt - a.sortAt)
    .map((entry) => ({
      id: entry.id,
      type: entry.type,
      title: entry.title,
      subtitle: entry.subtitle,
      subDetail: entry.subDetail,
      time: entry.time,
      badgeText: entry.badgeText,
      badgeStyle: entry.badgeStyle,
      footerText: entry.footerText,
      footerStyle: entry.footerStyle,
    }));

  return successResponse({
    vehicle: {
      id: vehicle.id,
      regNumber: vehicle.regNumber,
      model: vehicle.model,
      capacity: vehicle.capacity,
      depot: vehicle.depot?.name,
    },
    summary: {
      totalFilled,
      totalEmpty,
      totalDamaged,
      totalOnVan: totalFilled + totalEmpty + totalDamaged,
      capacityRemaining: Math.max(0, vehicle.capacity - (totalFilled + totalEmpty + totalDamaged)),
    },
    stocks: stockList,
    movements,
  });
});
