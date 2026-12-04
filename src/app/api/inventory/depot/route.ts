import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, requireAdmin } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse } from '@/lib/api-response';
import { generateDailyCode } from '@/lib/code-generator';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const depotCode = req.nextUrl.searchParams.get('depotCode') || 'MDU-HQ';
  const isAllBranches = depotCode === 'ALL';

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [depot, allDepots, allProducts, todayLogs] = await Promise.all([
    isAllBranches
      ? Promise.resolve(null)
      : prisma.depot.findUnique({
          where: { code: depotCode },
          include: {
            inventory: { include: { product: true } },
            vehicles: true,
          },
        }),
    isAllBranches
      ? prisma.depot.findMany({
          include: {
            inventory: { include: { product: true } },
          },
        })
      : Promise.resolve([]),
    prisma.cylinderProduct.findMany({
      orderBy: { code: 'asc' },
    }),
    prisma.stockTransferLog.findMany({
      where: {
        transferDate: { gte: startOfToday },
      },
      include: {
        items: true,
      },
    }),
  ]);

  if (!isAllBranches && !depot) {
    return notFoundResponse('Depot');
  }

  const filteredTodayLogs = isAllBranches
    ? todayLogs
    : todayLogs.filter((log) => log.depotId === depot!.id);

  type DailyBuckets = {
    received: number;
    issued: number;
    returned: number;
    adjustments: number;
  };
  const dailyByProduct = new Map<string, { filled: DailyBuckets; empty: DailyBuckets }>();

  for (const log of filteredTodayLogs) {
    for (const item of log.items) {
      const entry = dailyByProduct.get(item.productId) ?? {
        filled: { received: 0, issued: 0, returned: 0, adjustments: 0 },
        empty: { received: 0, issued: 0, returned: 0, adjustments: 0 },
      };

      const fq = item.filledQuantity || 0;
      const eq = item.emptyQuantity || 0;

      if (log.transferType === 'DEPOT_REFILL') {
        entry.filled.received += fq;
        entry.empty.received += eq;
      } else if (log.transferType === 'LOAD_VEHICLE') {
        entry.filled.issued += fq;
      } else if (log.transferType === 'UNLOAD_VEHICLE') {
        entry.filled.returned += fq;
        entry.empty.returned += eq;
      } else if (log.transferType === 'PLANT_DISPATCH') {
        entry.filled.issued += fq;
        entry.empty.issued += eq;
      } else if (log.transferType === 'STOCK_ADJUSTMENT') {
        entry.filled.adjustments += fq;
        entry.empty.adjustments += eq;
      }

      dailyByProduct.set(item.productId, entry);
    }
  }

  let totalFilled = 0;
  let totalEmpty = 0;
  let totalDamaged = 0;

  const invByProductId = new Map<
    string,
    { filledCount: number; emptyCount: number; damagedCount: number }
  >();
  if (isAllBranches) {
    for (const d of allDepots) {
      for (const inv of d.inventory) {
        const cur = invByProductId.get(inv.productId) ?? {
          filledCount: 0,
          emptyCount: 0,
          damagedCount: 0,
        };
        cur.filledCount += inv.filledCount;
        cur.emptyCount += inv.emptyCount;
        cur.damagedCount += inv.damagedCount;
        invByProductId.set(inv.productId, cur);
      }
    }
  } else {
    for (const inv of depot!.inventory) {
      invByProductId.set(inv.productId, {
        filledCount: inv.filledCount,
        emptyCount: inv.emptyCount,
        damagedCount: inv.damagedCount,
      });
    }
  }

  const inventory = allProducts.map((product) => {
    const inv = invByProductId.get(product.id);
    const filledCount = inv?.filledCount ?? 0;
    const emptyCount = inv?.emptyCount ?? 0;
    const damagedCount = inv?.damagedCount ?? 0;

    totalFilled += filledCount;
    totalEmpty += emptyCount;
    totalDamaged += damagedCount;

    const daily = dailyByProduct.get(product.id) ?? {
      filled: { received: 0, issued: 0, returned: 0, adjustments: 0 },
      empty: { received: 0, issued: 0, returned: 0, adjustments: 0 },
    };

    const filledOpening = Math.max(
      0,
      filledCount -
        daily.filled.received +
        daily.filled.issued -
        daily.filled.returned -
        daily.filled.adjustments
    );
    const emptyOpening = Math.max(
      0,
      emptyCount -
        daily.empty.received +
        daily.empty.issued -
        daily.empty.returned -
        daily.empty.adjustments
    );

    return {
      productId: product.id,
      code: product.code,
      label: product.label,
      unitPrice: product.unitPrice,
      filled: filledCount,
      empty: emptyCount,
      damaged: damagedCount,
      filledDaily: {
        openingBalance: filledOpening,
        stockReceived: daily.filled.received,
        issuedToPartners: daily.filled.issued,
        returnedByPartners: daily.filled.returned,
        adjustments: daily.filled.adjustments,
      },
      emptyDaily: {
        openingBalance: emptyOpening,
        stockReceived: daily.empty.received,
        issuedToPartners: daily.empty.issued,
        returnedByPartners: daily.empty.returned,
        adjustments: daily.empty.adjustments,
      },
    };
  });

  return successResponse({
    depot: isAllBranches
      ? {
          id: 'ALL',
          code: 'ALL',
          name: 'All Branches (Consolidated)',
          city: 'All Hubs',
        }
      : {
          id: depot!.id,
          code: depot!.code,
          name: depot!.name,
          city: depot!.city,
        },
    summary: {
      totalFilled,
      totalEmpty,
      totalDamaged,
      totalCylinders: totalFilled + totalEmpty + totalDamaged,
    },
    inventory,
  });
});

const depotMovementItemSchema = z.object({
  productId: z.string().optional(),
  productCode: z.string().optional(),
  size: z.string().optional(),
  cylinderType: z.string().optional(),
  label: z.string().optional(),
  state: z.string().optional(),
  isFilled: z.boolean().optional(),
  quantity: z.coerce.number().int('Quantity must be an integer').optional(),
  qty: z.coerce.number().int('Quantity must be an integer').optional(),
});

const depotMovementSchema = z.object({
  depotCode: z.string().min(1).default('MDU-HQ'),
  movementType: z
    .enum(['DEPOT_REFILL', 'PLANT_DISPATCH', 'STOCK_ADJUSTMENT'])
    .default('DEPOT_REFILL'),
  referenceNumber: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
  items: z.array(depotMovementItemSchema).min(1).optional(),
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const rawBody = await req.json();
  const parsedBody = depotMovementSchema.parse(rawBody);
  const depotCode = parsedBody.depotCode;
  if (depotCode === 'ALL') {
    return badRequestResponse('Select a specific branch depot to record inventory movements.');
  }
  const movementType = parsedBody.movementType;
  const referenceNumber = parsedBody.referenceNumber?.trim() || '';
  const notesInput = parsedBody.notes?.trim() || '';

  const depot = await prisma.depot.findUnique({
    where: { code: depotCode },
  });

  if (!depot) {
    return notFoundResponse('Depot');
  }

  const rawItems = parsedBody.items ?? [depotMovementItemSchema.parse(rawBody)];
  if (rawItems.length === 0) {
    return badRequestResponse('At least one cylinder movement item is required.');
  }

  type NormalizedItem = {
    productId: string;
    state: 'FILLED' | 'EMPTY' | 'DAMAGED';
    qty: number;
  };

  // Resolve products strictly (no loose prefix matching, no auto-creating orphan CylinderProducts)
  const normalizedItems: NormalizedItem[] = [];
  for (const item of rawItems) {
    const qty = item.quantity ?? item.qty ?? 0;
    if (!Number.isFinite(qty) || qty === 0) continue;
    if (movementType !== 'STOCK_ADJUSTMENT' && qty < 0) {
      return badRequestResponse('Quantity must be a positive integer.');
    }

    const rawState = String(item.state || (item.isFilled === false ? 'EMPTY' : 'FILLED')).toUpperCase();
    const state: 'FILLED' | 'EMPTY' | 'DAMAGED' = rawState.includes('DAMAGED') || rawState.includes('DEFECT')
      ? 'DAMAGED'
      : rawState.includes('EMPTY')
      ? 'EMPTY'
      : 'FILLED';

    let product = null;
    if (item.productId) {
      product = await prisma.cylinderProduct.findUnique({ where: { id: String(item.productId) } });
    } else if (item.productCode) {
      product = await prisma.cylinderProduct.findUnique({ where: { code: String(item.productCode) } });
    } else {
      const labelCandidate = String(item.size || item.cylinderType || item.label || '').trim();
      if (labelCandidate) {
        product = await prisma.cylinderProduct.findFirst({
          where: {
            OR: [
              { label: { equals: labelCandidate, mode: 'insensitive' } },
              { code: { equals: labelCandidate, mode: 'insensitive' } },
            ],
          },
        });
      }
    }

    if (!product) {
      return badRequestResponse(
        `Invalid or unknown cylinder product: ${item.productId || item.productCode || item.size || 'unspecified'}.`
      );
    }

    normalizedItems.push({ productId: product.id, state, qty });
  }

  if (normalizedItems.length === 0) {
    return badRequestResponse('Please provide at least one item with a non-zero quantity.');
  }

  let result;
  try {
    result = await prisma.$transaction(
      async (tx) => {
      const now = new Date();
      const transferCode = referenceNumber || generateDailyCode('TRF', now);

      const transferLog = await tx.stockTransferLog.create({
        data: {
          transferCode,
          depotId: depot.id,
          vehicleId: null,
          partnerId: null,
          transferType: movementType,
          notes:
            notesInput ||
            (movementType === 'PLANT_DISPATCH'
              ? 'Dispatched cylinders to bottling plant'
              : movementType === 'STOCK_ADJUSTMENT'
              ? 'Manual depot stock adjustment'
              : 'Inward stock received at depot'),
          transferDate: now,
        },
      });

      const updatedRecords = [];

      for (const item of normalizedItems) {
        const existing = await tx.depotInventory.findUnique({
          where: {
            depotId_productId: {
              depotId: depot.id,
              productId: item.productId,
            },
          },
        });

        const currentFilled = existing?.filledCount ?? 0;
        const currentEmpty = existing?.emptyCount ?? 0;
        const currentDamaged = existing?.damagedCount ?? 0;

        const delta = movementType === 'PLANT_DISPATCH' ? -Math.abs(item.qty) : item.qty;

        let nextFilled = currentFilled;
        let nextEmpty = currentEmpty;
        let nextDamaged = currentDamaged;

        if (item.state === 'FILLED') nextFilled += delta;
        else if (item.state === 'EMPTY') nextEmpty += delta;
        else nextDamaged += delta;

        if (nextFilled < 0 || nextEmpty < 0 || nextDamaged < 0) {
          throw new Error(
            `INSUFFICIENT_DEPOT_STOCK: Insufficient ${item.state.toLowerCase()} stock in depot for this operation.`
          );
        }

        const depotInv = await tx.depotInventory.upsert({
          where: {
            depotId_productId: {
              depotId: depot.id,
              productId: item.productId,
            },
          },
          update: {
            filledCount: nextFilled,
            emptyCount: nextEmpty,
            damagedCount: nextDamaged,
          },
          create: {
            depotId: depot.id,
            productId: item.productId,
            filledCount: nextFilled,
            emptyCount: nextEmpty,
            damagedCount: nextDamaged,
          },
          include: {
            product: true,
          },
        });

        await tx.stockTransferItem.create({
          data: {
            transferId: transferLog.id,
            productId: item.productId,
            filledQuantity: item.state === 'FILLED' ? item.qty : 0,
            emptyQuantity: item.state === 'EMPTY' ? item.qty : 0,
            damagedQuantity: item.state === 'DAMAGED' ? item.qty : 0,
          },
        });

        updatedRecords.push(depotInv);
      }

      return { transferLog, updatedRecords };
    },
    { timeout: 20000, maxWait: 10000 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('INSUFFICIENT_DEPOT_STOCK:')) {
      return badRequestResponse(err.message.replace('INSUFFICIENT_DEPOT_STOCK:', '').trim());
    }
    throw err;
  }

  return successResponse(
    {
      message: 'Depot inventory movement recorded successfully.',
      transfer: result.transferLog,
      updatedRecords: result.updatedRecords,
    },
    201
  );
});
