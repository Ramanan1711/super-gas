import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';

const FILTER_TO_TRANSFER_TYPES: Record<string, string[]> = {
  Issues: ['LOAD_VEHICLE'],
  Returns: ['UNLOAD_VEHICLE'],
  Plant: ['PLANT_DISPATCH'],
  Refills: ['DEPOT_REFILL', 'STOCK_ADJUSTMENT'],
};

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const searchParams = req.nextUrl.searchParams;
  const depotCode = searchParams.get('depotCode') || 'MDU-HQ';
  const typeFilter = searchParams.get('type') || 'All';
  const partnerIdFilter = searchParams.get('partnerId') || '';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '10', 10) || 10));

  const isAllBranches = depotCode === 'ALL';
  const depot = isAllBranches
    ? null
    : await prisma.depot.findUnique({
        where: { code: depotCode },
        select: { id: true, code: true, name: true },
      });

  if (!isAllBranches && !depot) {
    return notFoundResponse('Depot');
  }

  const baseWhere: Record<string, unknown> = isAllBranches ? {} : { depotId: depot!.id };
  if (partnerIdFilter) {
    baseWhere.partnerId = partnerIdFilter;
  }

  const transferTypes = FILTER_TO_TRANSFER_TYPES[typeFilter];
  const filteredWhere = transferTypes
    ? { ...baseWhere, transferType: { in: transferTypes } }
    : baseWhere;

  const [logs, totalFiltered, allCount, issuesCount, returnsCount, plantCount, refillsCount] =
    await Promise.all([
      prisma.stockTransferLog.findMany({
        where: filteredWhere,
        include: {
          depot: { select: { name: true, code: true } },
          vehicle: { select: { regNumber: true } },
          partner: { select: { name: true, partnerCode: true } },
          items: {
            include: {
              product: { select: { label: true, code: true } },
            },
          },
        },
        orderBy: { transferDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.stockTransferLog.count({ where: filteredWhere }),
      prisma.stockTransferLog.count({ where: baseWhere }),
      prisma.stockTransferLog.count({
        where: { ...baseWhere, transferType: { in: FILTER_TO_TRANSFER_TYPES.Issues } },
      }),
      prisma.stockTransferLog.count({
        where: { ...baseWhere, transferType: { in: FILTER_TO_TRANSFER_TYPES.Returns } },
      }),
      prisma.stockTransferLog.count({
        where: { ...baseWhere, transferType: { in: FILTER_TO_TRANSFER_TYPES.Plant } },
      }),
      prisma.stockTransferLog.count({
        where: { ...baseWhere, transferType: { in: FILTER_TO_TRANSFER_TYPES.Refills } },
      }),
    ]);

  type LogWithRelations = (typeof logs)[number];
  const records = logs.map((log: LogWithRelations) => {
    const filledQty = log.items.reduce(
      (s: number, i: { filledQuantity: number }) => s + (i.filledQuantity || 0),
      0
    );
    const emptyQty = log.items.reduce(
      (s: number, i: { emptyQuantity: number }) => s + (i.emptyQuantity || 0),
      0
    );
    const damagedQty = log.items.reduce(
      (s: number, i: { damagedQuantity: number }) => s + (i.damagedQuantity || 0),
      0
    );
    const totalQty = filledQty + emptyQty + damagedQty;

    const partnerLabel = log.partner
      ? `${log.partner.name} (${log.partner.partnerCode})`
      : log.vehicle?.regNumber || 'Delivery Partner';

    let uiType: 'Issue to Partner' | 'Empty Return' | 'Refill Arrival' | 'Dispatch to Plant' =
      'Refill Arrival';
    let condition: 'FILLED' | 'EMPTY' = filledQty >= emptyQty ? 'FILLED' : 'EMPTY';
    let quantityText = `+${totalQty} units`;
    let source = 'Plant Indent / External Truck';
    let destination = log.depot?.name || 'Depot Yard Central';

    if (log.transferType === 'LOAD_VEHICLE') {
      uiType = 'Issue to Partner';
      condition = 'FILLED';
      quantityText = `${totalQty} units`;
      source = log.depot?.name || 'Depot Bay A';
      destination = partnerLabel;
    } else if (log.transferType === 'UNLOAD_VEHICLE') {
      uiType = 'Empty Return';
      condition = 'EMPTY';
      quantityText = `+${totalQty} units`;
      source = partnerLabel;
      destination = 'Depot Yard Empties';
    } else if (log.transferType === 'PLANT_DISPATCH') {
      uiType = 'Dispatch to Plant';
      condition = filledQty > 0 ? 'FILLED' : 'EMPTY';
      quantityText = `-${totalQty} units`;
      source = filledQty > 0 ? 'Depot Yard Filled' : 'Depot Yard Empties';
      destination = 'Bottling Plant';
    } else if (log.transferType === 'STOCK_ADJUSTMENT') {
      uiType = 'Refill Arrival';
      condition = filledQty > 0 ? 'FILLED' : 'EMPTY';
      quantityText = `${totalQty} units`;
      source = 'Physical Audit Adjustment';
      destination = log.depot?.name || 'Depot Yard Central';
    }

    const formattedDate = new Date(log.transferDate).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    return {
      id: log.id,
      ref: log.transferCode,
      dateTime: formattedDate,
      type: uiType,
      condition,
      quantity: quantityText,
      source,
      destination,
      recordedBy: 'Agency Admin',
      status: 'COMPLETED' as const,
      notes: log.notes,
    };
  });

  return successResponse({
    records,
    pagination: {
      page,
      limit,
      totalCount: totalFiltered,
      totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
    },
    counts: {
      All: allCount,
      Issues: issuesCount,
      Returns: returnsCount,
      Plant: plantCount,
      Refills: refillsCount,
    },
  });
});
