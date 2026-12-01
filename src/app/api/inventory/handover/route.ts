import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, validateBody, requireAdmin } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse } from '@/lib/api-response';
import { stockTransferSchema } from '@/lib/validations/inventory.schema';
import { getAgencySettings } from '@/lib/agency-settings';
import { getProductCodeAliases } from '@/lib/product-codes';
import {
  DeliveryTransactionService,
  InsufficientStockError,
} from '@/services/delivery-transaction.service';

export const POST = withApiHandler(async (req: NextRequest) => {
  // Only authorized administrators (with inventory.handover permission) may mutate depot/vehicle stock
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, stockTransferSchema);

  // Normalize transferType
  const rawType = body.transferType;
  const transferType: 'LOAD_VEHICLE' | 'UNLOAD_VEHICLE' | 'DEPOT_REFILL' =
    rawType === 'DEPOT_TO_VEHICLE'
      ? 'LOAD_VEHICLE'
      : rawType === 'VEHICLE_TO_DEPOT'
      ? 'UNLOAD_VEHICLE'
      : rawType;

  // Resolve partner if provided
  let partnerId = body.partnerId;
  let partner = null;
  if (body.partnerCode || body.partnerId) {
    partner = await prisma.deliveryPartner.findFirst({
      where: body.partnerId ? { id: body.partnerId } : { partnerCode: body.partnerCode },
      include: { assignedVehicle: true },
    });
    if (partner) {
      partnerId = partner.id;
    }
  }

  // Resolve vehicle strictly (no hardcoded registration fallbacks or silent auto-provisioning)
  let vehicleId: string | undefined = body.vehicleId || partner?.assignedVehicleId || undefined;

  let resolvedVehicle = null;
  if (vehicleId) {
    resolvedVehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: { depot: true },
    });
  } else if (body.vehicleReg) {
    resolvedVehicle = await prisma.vehicle.findUnique({
      where: { regNumber: body.vehicleReg },
      include: { depot: true },
    });
    vehicleId = resolvedVehicle?.id;
  }

  if (!vehicleId || !resolvedVehicle) {
    return badRequestResponse(
      'A valid vehicleId or partner assigned vehicle is required for stock handover.'
    );
  }

  // Resolve depot
  let depotId = body.depotId;
  if (!depotId) {
    if (resolvedVehicle.depotId) {
      depotId = resolvedVehicle.depotId;
    } else {
      const firstDepot = await prisma.depot.findFirst();
      if (!firstDepot) return notFoundResponse('Depot');
      depotId = firstDepot.id;
    }
  }

  // Resolve item productIds strictly by exact productId or exact productCode
  const resolvedItems = await Promise.all(
    body.items.map(async (item) => {
      let prodId = '';
      if (item.productId) {
        const prod = await prisma.cylinderProduct.findUnique({
          where: { id: item.productId },
          select: { id: true },
        });
        if (prod) prodId = prod.id;
      } else if (item.productCode) {
        const aliases = getProductCodeAliases(item.productCode);
        const prod = await prisma.cylinderProduct.findFirst({
          where: { code: { in: aliases } },
          select: { id: true },
        });
        if (prod) prodId = prod.id;
      }

      return {
        productId: prodId,
        filledQuantity: item.filledQuantity,
        emptyQuantity: item.emptyQuantity,
        damagedQuantity: item.damagedQuantity || 0,
      };
    })
  );

  if (resolvedItems.some((i) => !i.productId)) {
    return badRequestResponse('Could not resolve valid cylinder product for transfer items.');
  }

  if (transferType === 'LOAD_VEHICLE') {
    const settings = await getAgencySettings();
    const maxCap = settings.fleetControls.maxVanCapacity || 30;
    const currentVehicleStock = await prisma.vehicleInventory.findMany({
      where: { vehicleId },
      select: { filledCount: true, emptyCount: true, damagedCount: true },
    });
    const currentTotal = currentVehicleStock.reduce(
      (sum: number, v: { filledCount: number; emptyCount: number; damagedCount: number }) =>
        sum + (v.filledCount || 0) + (v.emptyCount || 0) + (v.damagedCount || 0),
      0
    );
    const loadQty = resolvedItems.reduce((sum, i) => sum + (i.filledQuantity || 0), 0);
    const projectedTotal = currentTotal + loadQty;
    if (projectedTotal > maxCap) {
      return badRequestResponse(
        `Loading ${loadQty} filled cylinders would exceed max van capacity (${projectedTotal}/${maxCap}).`
      );
    }
  }

  let transferLog;
  try {
    transferLog = await DeliveryTransactionService.recordStockTransfer({
      depotId,
      vehicleId,
      partnerId,
      transferType,
      notes: body.notes,
      items: resolvedItems,
    });
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return badRequestResponse(err.message);
    }
    throw err;
  }

  return successResponse(
    {
      message: 'Stock handover synchronized with depot successfully.',
      transfer: transferLog,
    },
    201
  );
});
