import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin, validateBody } from '@/lib/api-middleware';
import { successResponse, badRequestResponse, notFoundResponse } from '@/lib/api-response';
import { createTripSchema, updateTripSchema } from '@/lib/validations/trip.schema';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const [trips, partners, vehicles, customers, products, defaultDepot] = await Promise.all([
    prisma.deliveryTrip.findMany({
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
      orderBy: { partnerCode: 'asc' },
      include: {
        assignedVehicle: { select: { id: true, regNumber: true, model: true, capacity: true } },
        depot: { select: { id: true, code: true, name: true } },
      },
    }),
    prisma.vehicle.findMany({
      where: { isActive: true },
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

  const productIds = Array.from(
    new Set(body.stops.flatMap((s) => s.items.map((i) => i.productId)))
  );
  const products: Array<{ id: string; unitPrice: number }> = await prisma.cylinderProduct.findMany({
    where: { id: { in: productIds } },
  });
  const productMap = new Map<string, { id: string; unitPrice: number }>(
    products.map((p) => [p.id, p])
  );
  for (const pid of productIds) {
    if (!productMap.has(pid)) {
      return notFoundResponse(`Cylinder product ${pid}`);
    }
  }

  const defaultDepot = body.loadStockToVehicle
    ? vehicle.depotId
      ? await prisma.depot.findUnique({ where: { id: vehicle.depotId } })
      : await prisma.depot.findFirst()
    : null;

  const result = await prisma.$transaction(
    async (tx) => {
      // Generate unique trip number: TRIP-YYYYMMDD-XX
      const dateStr = shiftDate.toISOString().slice(0, 10).replace(/-/g, '');
      const existingCount = await tx.deliveryTrip.count();
      let tripNumber = `TRIP-${dateStr}-${String(existingCount + 1).padStart(2, '0')}`;
      const existingTrip = await tx.deliveryTrip.findUnique({ where: { tripNumber } });
      if (existingTrip) {
        tripNumber = `TRIP-${dateStr}-${Date.now().toString().slice(-4)}`;
      }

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
        const transferCount = await tx.stockTransferLog.count();
        const transferCode = `TRF-${dateStr}-${String(transferCount + 1).padStart(2, '0')}-${Date.now().toString().slice(-3)}`;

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

          // Decrement DepotInventory
          const depotInv = await tx.depotInventory.findUnique({
            where: { depotId_productId: { depotId: depot.id, productId } },
          });
          if (depotInv) {
            await tx.depotInventory.update({
              where: { depotId_productId: { depotId: depot.id, productId } },
              data: { filledCount: Math.max(0, depotInv.filledCount - qty) },
            });
          }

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
  { timeout: 20000, maxWait: 10000 }
  );

  return successResponse(
    {
      message: `Trip ${result.trip?.tripNumber} created with ${result.trip?.tasks.length || 0} sequenced stops.`,
      ...result,
    },
    201
  );
});

export const PATCH = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, updateTripSchema);

  const existing = await prisma.deliveryTrip.findUnique({
    where: { id: body.tripId },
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
