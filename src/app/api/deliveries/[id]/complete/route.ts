import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, badRequestResponse, notFoundResponse, forbiddenResponse } from '@/lib/api-response';
import { completeDeliverySchema } from '@/lib/validations/delivery.schema';
import { DeliveryTransactionService, InsufficientStockError } from '@/services/delivery-transaction.service';
import { getProductCodeAliases } from '@/lib/product-codes';
import { generateDailyCode } from '@/lib/code-generator';

import type { DeliveryItemInput } from '@/lib/validations/delivery.schema';

async function resolveCompletionItems(
  items: DeliveryItemInput[] | undefined,
  existingTaskItems: Array<{ productId: string; filledDelivered: number; emptyCollected: number; unitPrice: unknown }> = [],
  quantity?: number,
  emptyCollected?: number,
  amount = 0
) {
  if (!items || items.length === 0) {
    if (existingTaskItems.length > 0) {
      return existingTaskItems.map((i) => ({
        productId: i.productId,
        filledDelivered: i.filledDelivered,
        emptyCollected: emptyCollected ?? i.emptyCollected,
        unitPrice: Number(i.unitPrice),
      }));
    }
    const firstProduct = await prisma.cylinderProduct.findFirst();
    if (!firstProduct) return null;
    return [
      {
        productId: firstProduct.id,
        filledDelivered: quantity ?? 1,
        emptyCollected: emptyCollected ?? 1,
        unitPrice: amount > 0 ? amount : Number(firstProduct.unitPrice),
      },
    ];
  }

  return Promise.all(
    items.map(async (item) => {
      let prodId = item.productId;
      if (!prodId) {
        const codeAliases = item.productCode ? getProductCodeAliases(item.productCode) : [];
        const p = await prisma.cylinderProduct.findFirst({
          where: {
            OR: [
              ...(codeAliases.length > 0 ? [{ code: { in: codeAliases } }] : []),
              { label: { contains: item.category || '19kg', mode: 'insensitive' } },
            ],
          },
        });
        prodId = p?.id;
      }
      if (!prodId) {
        const defaultP = await prisma.cylinderProduct.findFirst();
        prodId = defaultP?.id || '';
      }
      return {
        productId: prodId,
        filledDelivered: item.filledDelivered,
        emptyCollected: item.emptyCollected,
        unitPrice: item.unitPrice,
      };
    })
  );
}

export const POST = withApiHandler(async (
  req: NextRequest,
  context?: { params?: Promise<Record<string, string | string[]>> }
) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const params = await context?.params;
  const id = Array.isArray(params?.id) ? params?.id[0] : params?.id;

  if (!id) {
    return badRequestResponse('Delivery task ID is required in URL parameter.');
  }

  const body = await req.json();
  const validatedInput = completeDeliverySchema.parse({
    ...body,
    taskId: id,
  });

  // 1. Check if DeliveryTask exists
  const task = await prisma.deliveryTask.findUnique({
    where: { id },
    include: {
      customer: true,
      trip: true,
      items: { include: { product: true } },
      invoice: { include: { payments: true } },
    },
  });

  if (task) {
    if (auth.user.role === 'DELIVERY_PARTNER') {
      const partner = await getPartnerForUser(auth.user.id);
      if (!partner || task.trip.partnerId !== partner.id) {
        return forbiddenResponse('You can only complete deliveries assigned to your own trips.');
      }
    }
    if (task.status === 'COMPLETED') {
      return successResponse({
        message: 'Delivery was already completed.',
        task,
        invoice: task.invoice,
      }, 200);
    }

    const amount =
      body.amountCollected !== undefined ? validatedInput.amountCollected : (validatedInput.amount ?? 0);

    const resolvedItems = await resolveCompletionItems(
      validatedInput.items,
      task.items,
      validatedInput.quantity,
      validatedInput.emptyCollected,
      amount
    );
    if (!resolvedItems) return notFoundResponse('Cylinder Product');

    let result;
    try {
      result = await DeliveryTransactionService.completeDelivery({
        taskId: id,
        items: resolvedItems,
        paymentMethod: validatedInput.paymentMethod,
        amountCollected: amount,
        paymentReference: validatedInput.paymentReference,
        gstRequired: validatedInput.gstRequired,
        notes: validatedInput.notes,
      });
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        return badRequestResponse(err.message);
      }
      throw err;
    }

    return successResponse({
      message: 'Delivery completed successfully and balances reconciled.',
      ...result,
    }, 200);
  }

  // 2. Check legacy delivery table
  const legacyDelivery = await prisma.delivery.findUnique({
    where: { id },
  });

  if (legacyDelivery) {
    // Legacy Delivery records have no partner/trip ownership; only ADMIN / SUPER_ADMIN may complete them.
    if (auth.user.role === 'DELIVERY_PARTNER') {
      return forbiddenResponse(
        'Legacy deliveries can only be completed by administrators. Delivery partners must complete assigned DeliveryTask records.'
      );
    }

    if (legacyDelivery.status === 'DELIVERED') {
      return successResponse({
        message: 'Delivery was already completed.',
        delivery: legacyDelivery,
      }, 200);
    }

    const finalAmount =
      body.amountCollected !== undefined
        ? validatedInput.amountCollected
        : (validatedInput.amount ?? legacyDelivery.amount);
    const finalEmpty = validatedInput.emptyCollected ?? legacyDelivery.emptyCollected;

    const paymentMethodNorm = validatedInput.paymentMethod === 'UPI_QR' ? 'UPI' : validatedInput.paymentMethod;
    const qtyDelivered = validatedInput.quantity ?? (legacyDelivery.quantity || 1);

    const result = await prisma.$transaction(async (tx) => {
      // Resolve partner strictly from the authenticated user (never from plaintext cookies or arbitrary fallback)
      const partner = await tx.deliveryPartner.findFirst({
        where: { userId: auth.user.id },
        include: { assignedVehicle: true },
      });

      // 1. Atomically transition delivery status to DELIVERED to prevent concurrent double-completion
      const claimResult = await tx.delivery.updateMany({
        where: { id, status: { not: 'DELIVERED' } },
        data: {
          status: 'DELIVERED',
          emptyCollected: finalEmpty,
          amount: finalAmount,
          paymentMethod: paymentMethodNorm,
          paymentStatus: 'PAID',
          deliveredAt: new Date(),
        },
      });

      if (claimResult.count === 0) {
        const alreadyCompleted = await tx.delivery.findUnique({
          where: { id },
          include: { customer: true },
        });
        return {
          alreadyCompleted: true as const,
          delivery: alreadyCompleted,
          invoice: null,
          payment: null,
        };
      }

      const updated = await tx.delivery.findUnique({
        where: { id },
        include: { customer: true },
      });

      // 2. Synchronize vehicle inventory: deduct delivered filled, add collected empties
      const vehicleId = partner?.assignedVehicleId || (await tx.vehicle.findFirst())?.id;
      const defaultProduct =
        (await tx.cylinderProduct.findFirst({
          where: {
            OR: [
              { code: { in: getProductCodeAliases('14.2KG_DOM') } },
              { label: { contains: '14.2', mode: 'insensitive' } },
            ],
          },
        })) || (await tx.cylinderProduct.findFirst());

      if (vehicleId) {
        if (validatedInput.items && validatedInput.items.length > 0) {
          for (const item of validatedInput.items) {
            const codeAliases = item.productCode ? getProductCodeAliases(item.productCode) : [];
            const p = await tx.cylinderProduct.findFirst({
              where: {
                OR: [
                  ...(codeAliases.length > 0 ? [{ code: { in: codeAliases } }] : []),
                  { label: { contains: item.category || '14.2', mode: 'insensitive' } },
                ],
              },
            });
            if (p) {
              const currentInv = await tx.vehicleInventory.findUnique({
                where: {
                  vehicleId_productId: {
                    vehicleId,
                    productId: p.id,
                  },
                },
              });

              if (currentInv) {
                await tx.vehicleInventory.update({
                  where: { id: currentInv.id },
                  data: {
                    filledCount: Math.max(0, currentInv.filledCount - (item.filledDelivered || 1)),
                    emptyCount: currentInv.emptyCount + (item.emptyCollected || 0),
                  },
                });
              } else {
                await tx.vehicleInventory.create({
                  data: {
                    vehicleId,
                    productId: p.id,
                    filledCount: 0,
                    emptyCount: item.emptyCollected || 0,
                  },
                });
              }
            }
          }
        } else if (defaultProduct) {
          const currentInv = await tx.vehicleInventory.findUnique({
            where: {
              vehicleId_productId: {
                vehicleId,
                productId: defaultProduct.id,
              },
            },
          });

          if (currentInv) {
            await tx.vehicleInventory.update({
              where: { id: currentInv.id },
              data: {
                filledCount: Math.max(0, currentInv.filledCount - qtyDelivered),
                emptyCount: currentInv.emptyCount + finalEmpty,
              },
            });
          }
        }
      }

      const finalAmountNum = Number(finalAmount);
      // 3. If CASH, record expected cash in driver daily settlement for day-end handover
      if (paymentMethodNorm === 'CASH' && partner && finalAmountNum > 0) {
        const todayDate = new Date(new Date().toISOString().slice(0, 10));
        const settlement = await tx.dailySettlement.findUnique({
          where: {
            businessDate_partnerId: {
              businessDate: todayDate,
              partnerId: partner.id,
            },
          },
        });

        if (settlement) {
          const newExpected = Number(settlement.cashExpected) + finalAmountNum;
          const newRemaining = Math.max(0, newExpected - Number(settlement.cashHandedOver));
          await tx.dailySettlement.update({
            where: { id: settlement.id },
            data: {
              cashExpected: newExpected,
              remainingBalance: newRemaining,
              status:
                newRemaining === 0
                  ? settlement.status === 'VERIFIED'
                    ? 'VERIFIED'
                    : 'PENDING_VERIFICATION'
                  : 'PARTIALLY_HANDED_OVER',
            },
          });
        } else {
          await tx.dailySettlement.create({
            data: {
              businessDate: todayDate,
              partnerId: partner.id,
              cashExpected: finalAmountNum,
              cashHandedOver: 0,
              remainingBalance: finalAmountNum,
              shortfallAmount: 0,
              status: 'PARTIALLY_HANDED_OVER',
            },
          });
        }
      }

      // 4. Fetch customer details for invoicing and ledger accounting
      const customer = await tx.customer.findUnique({
        where: { id: legacyDelivery.customerId },
      });

      const isCredit = validatedInput.paymentMethod === 'CREDIT_TERMS';
      const paidAmount = isCredit ? 0 : finalAmountNum;
      const balanceDue = isCredit ? finalAmountNum : 0;
      const paymentStatus = isCredit ? 'UNPAID' : 'PAID';

      const now = new Date();
      const invoiceNumber = generateDailyCode('INV', now);

      // 5. Generate official invoice record
      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          customerId: legacyDelivery.customerId,
          subtotal: finalAmountNum,
          taxAmount: 0,
          totalAmount: finalAmountNum,
          paidAmount,
          balanceDue,
          paymentStatus,
          creditDueDate:
            balanceDue > 0
              ? new Date(Date.now() + (customer?.creditDays || 15) * 86400000)
              : null,
        },
      });

      // 6. Record PaymentTransaction if payment was collected
      let paymentTx = null;
      if (paidAmount > 0) {
        paymentTx = await tx.paymentTransaction.create({
          data: {
            invoiceId: invoice.id,
            customerId: legacyDelivery.customerId,
            partnerId: partner?.id || null,
            amount: paidAmount,
            paymentMethod: validatedInput.paymentMethod,
            paymentStatus: 'PAID',
            referenceNumber: validatedInput.paymentReference || (validatedInput.paymentMethod === 'CASH' ? null : `UPI-${Date.now().toString().slice(-6)}`),
            notes: `Delivery payment for invoice ${invoiceNumber}`,
            transactionDate: now,
          },
        });
      }

      // 7. Reconcile Customer Ledger & Outstanding Balances
      if (customer) {
        const prevCustBalance = Number(customer.currentBalance);
        const newBalance = prevCustBalance + balanceDue;
        await tx.customer.update({
          where: { id: customer.id },
          data: { currentBalance: newBalance },
        });

        // Record invoice debit in ledger
        await tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            type: 'INVOICE',
            referenceNumber: invoiceNumber,
            debit: finalAmountNum,
            credit: 0,
            runningBalance: prevCustBalance + finalAmountNum,
            notes: `Cylinder delivery charges for ${invoiceNumber}`,
          },
        });

        // If paid, record payment credit in ledger
        if (paidAmount > 0) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              type: 'PAYMENT',
              referenceNumber: validatedInput.paymentReference || invoiceNumber,
              debit: 0,
              credit: paidAmount,
              runningBalance: newBalance,
              notes: `Settlement via ${validatedInput.paymentMethod}`,
            },
          });
        }
      }

      return {
        delivery: updated,
        invoice,
        payment: paymentTx,
      };
    });

    if ('alreadyCompleted' in result && result.alreadyCompleted) {
      return successResponse({
        message: 'Delivery was already completed.',
        delivery: result.delivery,
      }, 200);
    }

    return successResponse({
      message: 'Delivery completed successfully and reconciled with customer ledger & inventory.',
      ...result,
    }, 200);
  }

  // 3. Support ad-hoc delivery started directly from Customers tab (where [id] is a Customer ID)
  const adhocCustomer = await prisma.customer.findUnique({
    where: { id },
  });

  if (adhocCustomer) {
    const partner =
      auth.user.role === 'DELIVERY_PARTNER'
        ? await getPartnerForUser(auth.user.id)
        : await prisma.deliveryPartner.findFirst({ where: { status: 'ACTIVE' } });

    if (!partner) {
      return auth.user.role === 'DELIVERY_PARTNER'
        ? forbiddenResponse('No active delivery partner profile is linked to your account.')
        : badRequestResponse('No active delivery partner found to record this delivery.');
    }

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    let activeTrip = await prisma.deliveryTrip.findFirst({
      where: {
        partnerId: partner.id,
        shiftDate: { gte: todayStart },
        status: { in: ['IN_PROGRESS', 'SCHEDULED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!activeTrip) {
      const fallbackVehicle = partner.assignedVehicleId
        ? { id: partner.assignedVehicleId }
        : await prisma.vehicle.findFirst({ where: { depotId: partner.depotId } });

      if (!fallbackVehicle) {
        return badRequestResponse('No vehicle assigned to this delivery partner for today’s trip.');
      }

      const tripNumber = generateDailyCode('TRIP');
      activeTrip = await prisma.deliveryTrip.create({
        data: {
          tripNumber,
          shiftDate: new Date(),
          partnerId: partner.id,
          vehicleId: fallbackVehicle.id,
          routeName: adhocCustomer.route || 'Ad-hoc Direct Route',
          status: 'IN_PROGRESS',
          startedAt: new Date(),
        },
      });
    }

    const amount =
      body.amountCollected !== undefined ? validatedInput.amountCollected : (validatedInput.amount ?? 0);

    const resolvedItems = await resolveCompletionItems(
      validatedInput.items,
      [],
      validatedInput.quantity,
      validatedInput.emptyCollected,
      amount
    );
    if (!resolvedItems) return notFoundResponse('Cylinder Product');

    const existingTaskCount = await prisma.deliveryTask.count({
      where: { tripId: activeTrip.id },
    });

    const adhocTask = await prisma.deliveryTask.create({
      data: {
        tripId: activeTrip.id,
        customerId: adhocCustomer.id,
        sequence: existingTaskCount + 1,
        status: 'PENDING',
        notes: validatedInput.notes || 'Ad-hoc customer delivery',
      },
    });

    let result;
    try {
      result = await DeliveryTransactionService.completeDelivery({
        taskId: adhocTask.id,
        items: resolvedItems,
        paymentMethod: validatedInput.paymentMethod,
        amountCollected: amount,
        paymentReference: validatedInput.paymentReference,
        gstRequired: validatedInput.gstRequired,
        notes: validatedInput.notes,
      });
    } catch (err) {
      await prisma.deliveryTask.delete({ where: { id: adhocTask.id } }).catch(() => null);
      if (err instanceof InsufficientStockError) {
        return badRequestResponse(err.message);
      }
      throw err;
    }

    return successResponse({
      message: 'Ad-hoc customer delivery completed and reconciled with customer ledger & inventory.',
      ...result,
    }, 200);
  }

  return notFoundResponse('Delivery task');
});
