import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin, validateBody } from '@/lib/api-middleware';
import { successResponse, badRequestResponse, notFoundResponse } from '@/lib/api-response';
import { createTripSchema, updateTripSchema } from '@/lib/validations/trip.schema';
import { generateDailyCode } from '@/lib/code-generator';
import { resolveBranchDepot, buildBranchCustomerWhere } from '@/lib/branch';
import { InsufficientStockError } from '@/services/delivery-transaction.service';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const branchParam = req.nextUrl.searchParams.get('branch');
  const selectedDepot = await resolveBranchDepot(branchParam);
  const customerBranchWhere = selectedDepot ? buildBranchCustomerWhere(selectedDepot) : undefined;
  const depotFilter = selectedDepot ? { depotId: selectedDepot.id } : undefined;

  const [trips, partners, vehicles, customers, products, defaultDepot] = await Promise.all([
    prisma.deliveryTrip.findMany({
      where: depotFilter ? { partner: depotFilter } : undefined,
      take: 30,
      orderBy: { createdAt: 'desc' },
      include: {
        partner: {
          select: { id: true, partnerCode: true, name: true, phone: true, status: true },
        },
        vehicle: {
          select: { id: true, regNumber: true, model: true, capacity: true },
        },
        tasks: {
          orderBy: { sequence: 'asc' },
          include: {
            customer: {
              select: { id: true, customerCode: true, name: true, address: true, phone: true, route: true },
            },
            items: {
              include: {
                product: { select: { id: true, code: true, label: true, unitPrice: true } },
              },
            },
          },
        },
      },
    }),
    prisma.deliveryPartner.findMany({
      where: depotFilter,
      orderBy: { partnerCode: 'asc' },
      include: {
        assignedVehicle: { select: { id: true, regNumber: true, model: true, capacity: true } },
        depot: { select: { id: true, code: true, name: true } },
      },
    }),
    prisma.vehicle.findMany({
      where: { isActive: true, ...(depotFilter || {}) },
      orderBy: { regNumber: 'asc' },
      include: {
        depot: { select: { id: true, code: true, name: true } },
        inventory: {
          include: {
            product: { select: { id: true, code: true, label: true } },
          },
        },
      },
    }),
    prisma.customer.findMany({
      where: customerBranchWhere,
      orderBy: { name: 'asc' },
      take: 200,
      select: {
        id: true,
        customerCode: true,
        name: true,
        businessName: true,
        phone: true,
        address: true,
        route: true,
        customerType: true,
      },
    }),
    prisma.cylinderProduct.findMany({
      where: { isActive: true },
      orderBy: { weightKg: 'asc' },
      select: { id: true, code: true, label: true, weightKg: true, unitPrice: true },
    }),
    prisma.depot.findFirst({
      where: selectedDepot ? { id: selectedDepot.id } : undefined,
      include: {
        inventory: {
          include: {
            product: { select: { id: true, code: true, label: true } },
          },
        },
      },
    }),
  ]);

  return successResponse({
    trips,
    partners,
    vehicles,
    customers,
    products,
    depot: defaultDepot,
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, createTripSchema);

  const shiftDate = body.shiftDate ? new Date(body.shiftDate) : new Date();
  if (isNaN(shiftDate.getTime())) {
    return badRequestResponse('Invalid shiftDate provided.');
  }

  const [partner, vehicle] = await Promise.all([
    prisma.deliveryPartner.findUnique({ where: { id: body.partnerId } }),
    prisma.vehicle.findUnique({ where: { id: body.vehicleId }, include: { depot: true } }),
  ]);
  if (!partner) {
    return notFoundResponse('Selected delivery partner');
  }
  if (!vehicle) {
    return notFoundResponse('Selected vehicle');
  }
  if (partner.depotId && vehicle.depotId && partner.depotId !== vehicle.depotId) {
    return badRequestResponse('Selected delivery partner and vehicle belong to different branch depots.');
  }

  const productIds = Array.from(
    new Set(body.stops.flatMap((s) => s.items.map((i) => i.productId)))
  );
  const products = await prisma.cylinderProduct.findMany({
    where: { id: { in: productIds } },
  });
  const productMap = new Map<string, { id: string; unitPrice: number }>(
    products.map((p) => [p.id, { id: p.id, unitPrice: Number(p.unitPrice) }])
  );
  for (const pid of productIds) {
    if (!productMap.has(pid)) {
      return notFoundResponse(`Cylinder product ${pid}`);
    }
  }

  const defaultDepot = body.loadStockToVehicle
    ? vehicle.depotId
      ? await prisma.depot.findUnique({ where: { id: vehicle.depotId } })
      : partner.depotId
        ? await prisma.depot.findUnique({ where: { id: partner.depotId } })
        : await prisma.depot.findFirst()
    : null;
  if (body.loadStockToVehicle && !defaultDepot) {
    return badRequestResponse('No depot found to load vehicle stock from.');
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
      // Generate collision-proof trip number: TRIP-YYYYMMDD-XXXXXX
      const tripNumber = generateDailyCode('TRIP', shiftDate);

    // 1. Create DeliveryTrip
    const trip = await tx.deliveryTrip.create({
      data: {
        tripNumber,
        shiftDate,
        partnerId: partner.id,
        vehicleId: vehicle.id,
        routeName: body.routeName,
        status: 'IN_PROGRESS',
      },
    });

    // 2. Create sequenced DeliveryTasks and DeliveryItems
    const productTotals = new Map<string, number>();

    for (let idx = 0; idx < body.stops.length; idx++) {
      const stop = body.stops[idx];
      const task = await tx.deliveryTask.create({
        data: {
          tripId: trip.id,
          customerId: stop.customerId,
          sequence: stop.sequence ?? idx + 1,
          status: 'PENDING',
          notes: stop.notes || null,
        },
      });

      for (const item of stop.items) {
        const product = productMap.get(item.productId)!;
        await tx.deliveryItem.create({
          data: {
            taskId: task.id,
            productId: product.id,
            filledDelivered: item.quantity,
            emptyCollected: 0,
            unitPrice: product.unitPrice,
            totalPrice: item.quantity * product.unitPrice,
          },
        });
        productTotals.set(
          product.id,
          (productTotals.get(product.id) || 0) + item.quantity
        );
      }
    }

    // 3. Optionally load required filled stock from Depot -> Vehicle and record StockTransferLog
    let stockTransfer = null;
    if (body.loadStockToVehicle && productTotals.size > 0 && defaultDepot) {
      const depot = defaultDepot;
        const transferCode = generateDailyCode('TRF', shiftDate);

        stockTransfer = await tx.stockTransferLog.create({
          data: {
            transferCode,
            depotId: depot.id,
            vehicleId: vehicle.id,
            partnerId: partner.id,
            transferType: 'LOAD_VEHICLE',
            notes: body.stockLoadNotes || `Auto-loaded for ${tripNumber} (${body.routeName})`,
          },
        });

        for (const [productId, qty] of productTotals.entries()) {
          await tx.stockTransferItem.create({
            data: {
              transferId: stockTransfer.id,
              productId,
              filledQuantity: qty,
              emptyQuantity: 0,
              damagedQuantity: 0,
            },
          });

          // Decrement DepotInventory strictly (do not silently clamp negative stock)
          const depotInv = await tx.depotInventory.findUnique({
            where: { depotId_productId: { depotId: depot.id, productId } },
          });
          const availableFilled = depotInv?.filledCount ?? 0;
          if (availableFilled < qty) {
            throw new InsufficientStockError(
              `Insufficient filled stock in depot for product ${productId} (available: ${availableFilled}, requested: ${qty}).`
            );
          }
          await tx.depotInventory.update({
            where: { depotId_productId: { depotId: depot.id, productId } },
            data: { filledCount: { decrement: qty } },
          });

          // Increment VehicleInventory
          await tx.vehicleInventory.upsert({
            where: { vehicleId_productId: { vehicleId: vehicle.id, productId } },
            update: { filledCount: { increment: qty } },
            create: {
              vehicleId: vehicle.id,
              productId,
              filledCount: qty,
              emptyCount: 0,
              damagedCount: 0,
            },
          });
        }
      }

    // 4. Mark partner ON_DUTY and sync assignedVehicleId if unset
    await tx.deliveryPartner.update({
      where: { id: partner.id },
      data: {
        status: 'ON_DUTY',
        ...(!partner.assignedVehicleId ? { assignedVehicleId: vehicle.id } : {}),
      },
    });

    const fullTrip = await tx.deliveryTrip.findUnique({
      where: { id: trip.id },
      include: {
        partner: { select: { id: true, partnerCode: true, name: true } },
        vehicle: { select: { id: true, regNumber: true, model: true } },
        tasks: {
          orderBy: { sequence: 'asc' },
          include: {
            customer: { select: { id: true, name: true, customerCode: true } },
            items: { include: { product: { select: { id: true, label: true } } } },
          },
        },
      },
    });

    return { trip: fullTrip, stockTransfer };
    },
    { timeout: 20000, maxWait: 10000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    return successResponse(
      {
        message: `Trip ${result.trip?.tripNumber} created with ${result.trip?.tasks.length || 0} sequenced stops.`,
        ...result,
      },
      201
    );
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return badRequestResponse(err.message);
    }
    throw err;
  }
});

export const PATCH = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, updateTripSchema);

  const existing = await prisma.deliveryTrip.findUnique({
    where: { id: body.tripId },
    include: {
      partner: { select: { depotId: true } },
      vehicle: { select: { depotId: true } },
    },
  });
  if (!existing) {
    return notFoundResponse('DeliveryTrip');
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (body.orderedTaskIds && body.orderedTaskIds.length > 0) {
      for (let i = 0; i < body.orderedTaskIds.length; i++) {
        await tx.deliveryTask.updateMany({
          where: { id: body.orderedTaskIds[i], tripId: existing.id },
          data: { sequence: i + 1 },
        });
      }
    }

    if (body.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
      await tx.deliveryTask.updateMany({
        where: { tripId: existing.id, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });

      const loadLogs = await tx.stockTransferLog.findMany({
        where: {
          partnerId: existing.partnerId,
          vehicleId: existing.vehicleId,
          transferType: 'LOAD_VEHICLE',
          notes: { contains: existing.tripNumber },
        },
        include: { items: true },
      });

      const reversalItems: Array<{ productId: string; quantity: number }> = [];
      const qtyByProduct = new Map<string, number>();
      for (const log of loadLogs) {
        for (const item of log.items) {
          if (item.filledQuantity > 0) {
            qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.filledQuantity);
          }
        }
      }

      const depotId = loadLogs[0]?.depotId;
      if (depotId && qtyByProduct.size > 0) {
        for (const [productId, loadedQty] of qtyByProduct.entries()) {
          const vehicleInv = await tx.vehicleInventory.findUnique({
            where: { vehicleId_productId: { vehicleId: existing.vehicleId, productId } },
          });
          const returnQty = Math.min(loadedQty, vehicleInv?.filledCount ?? 0);
          if (returnQty > 0) {
            await tx.vehicleInventory.update({
              where: { vehicleId_productId: { vehicleId: existing.vehicleId, productId } },
              data: { filledCount: { decrement: returnQty } },
            });
            await tx.depotInventory.upsert({
              where: { depotId_productId: { depotId, productId } },
              update: { filledCount: { increment: returnQty } },
              create: { depotId, productId, filledCount: returnQty, emptyCount: 0, damagedCount: 0 },
            });
            reversalItems.push({ productId, quantity: returnQty });
          }
        }

        if (reversalItems.length > 0) {
          await tx.stockTransferLog.create({
            data: {
              transferCode: generateDailyCode('TRN', new Date()),
              depotId,
              vehicleId: existing.vehicleId,
              partnerId: existing.partnerId,
              transferType: 'UNLOAD_VEHICLE',
              notes: `Reversal for cancelled trip ${existing.tripNumber}`,
              items: {
                create: reversalItems.map((it) => ({
                  productId: it.productId,
                  filledQuantity: it.quantity,
                  emptyQuantity: 0,
                  damagedQuantity: 0,
                })),
              },
            },
          });
        }
      }

      const otherActiveTrips = await tx.deliveryTrip.count({
        where: {
          partnerId: existing.partnerId,
          id: { not: existing.id },
          status: 'IN_PROGRESS',
        },
      });
      if (otherActiveTrips === 0) {
        await tx.deliveryPartner.update({
          where: { id: existing.partnerId },
          data: { status: 'ACTIVE' },
        });
      }
    }

    if (body.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
      await tx.deliveryTask.updateMany({
        where: { tripId: existing.id, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });

      const loadLogs = await tx.stockTransferLog.findMany({
        where: {
          partnerId: existing.partnerId,
          vehicleId: existing.vehicleId,
          transferType: 'LOAD_VEHICLE',
          notes: { contains: existing.tripNumber },
        },
        include: { items: true },
      });
      const depotId = loadLogs[0]?.depotId || existing.vehicle?.depotId || existing.partner?.depotId;
      const otherVehicleTrips = await tx.deliveryTrip.count({
        where: {
          vehicleId: existing.vehicleId,
          id: { not: existing.id },
          status: 'IN_PROGRESS',
        },
      });
      if (depotId && otherVehicleTrips === 0) {
        const vehicleStocks = await tx.vehicleInventory.findMany({
          where: { vehicleId: existing.vehicleId, filledCount: { gt: 0 } },
        });
        const unloadItems: Array<{ productId: string; quantity: number }> = [];
        for (const vs of vehicleStocks) {
          if (vs.filledCount > 0) {
            await tx.vehicleInventory.update({
              where: { id: vs.id },
              data: { filledCount: 0 },
            });
            await tx.depotInventory.upsert({
              where: { depotId_productId: { depotId, productId: vs.productId } },
              update: { filledCount: { increment: vs.filledCount } },
              create: { depotId, productId: vs.productId, filledCount: vs.filledCount, emptyCount: 0, damagedCount: 0 },
            });
            unloadItems.push({ productId: vs.productId, quantity: vs.filledCount });
          }
        }
        if (unloadItems.length > 0) {
          await tx.stockTransferLog.create({
            data: {
              transferCode: generateDailyCode('TRN', new Date()),
              depotId,
              vehicleId: existing.vehicleId,
              partnerId: existing.partnerId,
              transferType: 'UNLOAD_VEHICLE',
              notes: `Auto-unload remaining filled stock on completion of trip ${existing.tripNumber}`,
              items: {
                create: unloadItems.map((it) => ({
                  productId: it.productId,
                  filledQuantity: it.quantity,
                  emptyQuantity: 0,
                  damagedQuantity: 0,
                })),
              },
            },
          });
        }
      }

      const otherActiveTrips = await tx.deliveryTrip.count({
        where: {
          partnerId: existing.partnerId,
          id: { not: existing.id },
          status: 'IN_PROGRESS',
        },
      });
      if (otherActiveTrips === 0) {
        await tx.deliveryPartner.update({
          where: { id: existing.partnerId },
          data: { status: 'ACTIVE' },
        });
      }
    }

    return tx.deliveryTrip.update({
      where: { id: existing.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.status === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
      include: {
        partner: { select: { id: true, partnerCode: true, name: true } },
        vehicle: { select: { id: true, regNumber: true, model: true } },
        tasks: {
          orderBy: { sequence: 'asc' },
          include: {
            customer: { select: { id: true, name: true, customerCode: true } },
            items: { include: { product: { select: { id: true, label: true } } } },
          },
        },
      },
    });
  });

  return successResponse({
    message: `Trip ${updated.tripNumber} updated.`,
    trip: updated,
  });
});
