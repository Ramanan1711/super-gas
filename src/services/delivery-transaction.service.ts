import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getAgencySettings, getGstPercentForCustomerType } from '@/lib/agency-settings';
import { generateDailyCode } from '@/lib/code-generator';
import type { CompleteDeliveryInput } from '@/lib/validations/delivery.schema';
import type { CreateHandoverEventInput } from '@/lib/validations/settlement.schema';
import type { StockTransferInput } from '@/lib/validations/inventory.schema';

/**
 * Service providing atomic database transactions (using prisma.$transaction)
 * to ensure absolute data consistency across orders, inventory, customer ledger,
 * invoicing, and cash settlement balances.
 */
export class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientStockError';
  }
}

export class DeliveryTransactionService {
  /**
   * Completes a customer cylinder delivery atomically:
   * 1. Updates DeliveryTask status to COMPLETED
   * 2. Inserts DeliveryItem records
   * 3. Creates/updates Invoice & PaymentTransaction
   * 4. Updates Customer currentBalance & creates CustomerLedgerEntry
   * 5. Adjusts VehicleInventory (filled decremented, empty incremented)
   * 6. Updates driver's DailySettlement cashExpected if cash was collected
   */
  static async completeDelivery(input: CompleteDeliveryInput) {
    return await prisma.$transaction(
      async (tx) => {
        // 1. Fetch task and relations
        const task = await tx.deliveryTask.findUnique({
          where: { id: input.taskId },
          include: {
            customer: true,
            trip: {
              include: {
                partner: true,
                vehicle: true,
              },
            },
          },
        });

        if (!task) {
          throw new Error(`Delivery task with ID ${input.taskId} was not found.`);
        }

        if (task.status === 'COMPLETED') {
          throw new Error(`Delivery task ${input.taskId} is already marked as COMPLETED.`);
        }

        const now = new Date();
        // Atomically claim the task as COMPLETED to prevent concurrent double-completion
        const claim = await tx.deliveryTask.updateMany({
          where: { id: task.id, status: { not: 'COMPLETED' } },
          data: {
            status: 'COMPLETED',
            deliveredAt: now,
            notes: input.notes || task.notes,
          },
        });
        if (claim.count === 0) {
          throw new Error(`Delivery task ${input.taskId} is already marked as COMPLETED.`);
        }
      const settings = await getAgencySettings(tx);

      // 2. Calculate item totals & apply configured GST rate by customer type
      const items = input.items && input.items.length > 0 ? input.items : [];
      let subtotal = 0;
      for (const item of items) {
        subtotal += item.filledDelivered * item.unitPrice;
      }

      const applyGst = input.gstRequired !== false;
      const gstPercent = applyGst
        ? getGstPercentForCustomerType(
            task.customer.customerType,
            settings.commercialPricing
          )
        : 0;
      const taxAmount = Math.round(subtotal * (gstPercent / 100) * 100) / 100;
      const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

      // 3. Task status already atomically claimed above

      // 4. Delete existing items if any and insert fresh items
      await tx.deliveryItem.deleteMany({
        where: { taskId: task.id },
      });

      for (const item of items) {
        const productId = item.productId || '';
        await tx.deliveryItem.create({
          data: {
            taskId: task.id,
            productId,
            filledDelivered: item.filledDelivered,
            emptyCollected: item.emptyCollected,
            unitPrice: item.unitPrice,
            totalPrice: item.filledDelivered * item.unitPrice,
          },
        });

        // 5. Adjust Vehicle Inventory
        const currentInv = await tx.vehicleInventory.findUnique({
          where: {
            vehicleId_productId: {
              vehicleId: task.trip.vehicleId,
              productId,
            },
          },
        });

        if (!currentInv) {
          if (item.filledDelivered > 0) {
            throw new InsufficientStockError(
              `No vehicle inventory found for product ${productId} (requested: ${item.filledDelivered}).`
            );
          }
          if (item.emptyCollected > 0) {
            await tx.vehicleInventory.create({
              data: {
                vehicleId: task.trip.vehicleId,
                productId,
                filledCount: 0,
                emptyCount: item.emptyCollected,
              },
            });
          }
        } else {
          if (currentInv.filledCount < item.filledDelivered) {
            throw new InsufficientStockError(
              `Insufficient filled stock on vehicle (available: ${currentInv.filledCount}, delivered: ${item.filledDelivered}).`
            );
          }
          await tx.vehicleInventory.update({
            where: {
              vehicleId_productId: {
                vehicleId: task.trip.vehicleId,
                productId,
              },
            },
            data: {
              filledCount: currentInv.filledCount - item.filledDelivered,
              emptyCount: currentInv.emptyCount + item.emptyCollected,
            },
          });
        }
      }

      // 6. Allocate collected amount FIFO: oldest prior unpaid invoices first, then the new invoice
      let remainingCollection = Math.max(0, Math.round(input.amountCollected * 100) / 100);
      const baseRef = input.paymentReference || `REC-${Date.now().toString().slice(-6)}`;
      let settledPriorCount = 0;

      if (remainingCollection > 0 && typeof tx.invoice.findMany === 'function') {
        const priorUnpaidInvoices = await tx.invoice.findMany({
          where: {
            customerId: task.customerId,
            paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
            balanceDue: { gt: 0 },
          },
          orderBy: { createdAt: 'asc' },
        });
        for (const oldInv of priorUnpaidInvoices) {
          if (remainingCollection <= 0) break;
          const oldDue = Number(oldInv.balanceDue || 0);
          if (oldDue <= 0) continue;
          const applyAmt = Math.min(remainingCollection, oldDue);
          const nextPaid = Math.round((Number(oldInv.paidAmount || 0) + applyAmt) * 100) / 100;
          const nextDue = Math.max(0, Math.round((oldDue - applyAmt) * 100) / 100);
          await tx.invoice.update({
            where: { id: oldInv.id },
            data: {
              paidAmount: nextPaid,
              balanceDue: nextDue,
              paymentStatus: nextDue === 0 ? 'PAID' : 'PARTIALLY_PAID',
            },
          });
          await tx.paymentTransaction.create({
            data: {
              invoiceId: oldInv.id,
              customerId: task.customerId,
              partnerId: task.trip.partnerId,
              amount: applyAmt,
              paymentMethod: input.paymentMethod,
              paymentStatus: nextDue === 0 ? 'PAID' : 'PARTIALLY_PAID',
              referenceNumber: `${baseRef}-F${settledPriorCount + 1}`,
              transactionDate: now,
              notes: `FIFO settlement toward prior invoice ${oldInv.invoiceNumber}`,
            },
          });
          settledPriorCount += 1;
          remainingCollection = Math.round((remainingCollection - applyAmt) * 100) / 100;
        }
      }

      const paidAmount = Math.min(remainingCollection, totalAmount);
      const balanceDue = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
      const paymentStatus =
        balanceDue === 0 ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

      // 7. Generate collision-proof Invoice Number
      const invoiceNumber = generateDailyCode('INV', now);

      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          customerId: task.customerId,
          taskId: task.id,
          subtotal,
          taxAmount,
          totalAmount,
          paidAmount,
          balanceDue,
          paymentStatus,
          creditDueDate:
            balanceDue > 0
              ? new Date(Date.now() + (task.customer.creditDays || settings.commercialPricing.defaultCreditDays || 15) * 86400000)
              : null,
        },
      });

      // 7b. Record Payment Transaction for the remaining amount applied to this invoice (or advance surplus)
      let paymentTx = null;
      if (remainingCollection > 0) {
        paymentTx = await tx.paymentTransaction.create({
          data: {
            invoiceId: invoice.id,
            customerId: task.customerId,
            partnerId: task.trip.partnerId,
            amount: remainingCollection,
            paymentMethod: input.paymentMethod,
            paymentStatus: paidAmount >= totalAmount ? 'PAID' : 'PARTIALLY_PAID',
            referenceNumber: baseRef,
            transactionDate: now,
            notes: `Delivery payment for invoice ${invoice.invoiceNumber}`,
          },
        });
      }

      // 8. Update Customer Ledger & Outstanding Balance
      const prevCustomerBalance = Number(task.customer.currentBalance);
      const newBalance = prevCustomerBalance + totalAmount - input.amountCollected;
      await tx.customer.update({
        where: { id: task.customerId },
        data: { currentBalance: newBalance },
      });

      // Record invoice debit in ledger
      await tx.customerLedgerEntry.create({
        data: {
          customerId: task.customerId,
          type: 'INVOICE',
          referenceNumber: invoice.invoiceNumber,
          debit: totalAmount,
          credit: 0,
          runningBalance: prevCustomerBalance + totalAmount,
          notes: `Cylinder delivery charges for ${invoice.invoiceNumber}`,
        },
      });

      // If paid, record payment credit in ledger
      if (input.amountCollected > 0) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: task.customerId,
            type: 'PAYMENT',
            referenceNumber: input.paymentReference || invoice.invoiceNumber,
            debit: 0,
            credit: input.amountCollected,
            runningBalance: newBalance,
            notes: `Settlement via ${input.paymentMethod}`,
          },
        });
      }

      // 9. Update Driver Cash Settlement if cash was received (IST businessDate)
      if (input.paymentMethod === 'CASH' && input.amountCollected > 0) {
        const istDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
        const todayDate = new Date(istDateStr);

        const settlement = await tx.dailySettlement.findUnique({
          where: {
            businessDate_partnerId: {
              businessDate: todayDate,
              partnerId: task.trip.partnerId,
            },
          },
        });

        if (settlement) {
          const newExpected = Number(settlement.cashExpected) + input.amountCollected;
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
              partnerId: task.trip.partnerId,
              cashExpected: input.amountCollected,
              cashHandedOver: 0,
              remainingBalance: input.amountCollected,
              shortfallAmount: 0,
              status: 'PARTIALLY_HANDED_OVER',
            },
          });
        }
      }

      return {
        task,
        invoice,
        payment: paymentTx,
        newCustomerBalance: newBalance,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  /**
   * Records physical cash handover from driver to depot admin atomically
   */
  static async recordCashHandover(
    input: CreateHandoverEventInput & {
      isAdminRecorded?: boolean;
      recordedByAdminId?: string | null;
    }
  ) {
    const partnerId = input.partnerId;
    const isAdminRecorded = input.isAdminRecorded ?? false;
    const recordedByAdminId = input.recordedByAdminId ?? null;
    if (!partnerId) {
      throw new Error('partnerId is required to record a cash handover.');
    }

    return await prisma.$transaction(async (tx) => {
      const now = new Date();
      const istDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
      const todayDate = new Date(istDateStr);

      // 1. Get or create daily settlement
      let settlement = await tx.dailySettlement.findUnique({
        where: {
          businessDate_partnerId: {
            businessDate: todayDate,
            partnerId,
          },
        },
      });

      if (!settlement) {
        settlement = await tx.dailySettlement.create({
          data: {
            businessDate: todayDate,
            partnerId,
            cashExpected: 0,
            cashHandedOver: 0,
            remainingBalance: 0,
            status: 'PENDING_VERIFICATION',
          },
        });
      }

      // 2. Generate collision-proof handover code #HND-YYYYMMDD-XXXXXX
      const handoverCode = generateDailyCode('#HND', now);

      // 3. Create handover event (only admin-recorded handovers are pre-verified; driver drops require admin verification)
      const handoverEvent = await tx.cashHandoverEvent.create({
        data: {
          handoverCode,
          settlementId: settlement.id,
          partnerId,
          amount: input.amount,
          dropType: input.dropType,
          receivedByAdminId: isAdminRecorded ? recordedByAdminId : null,
          receivedByName: input.receivedByName,
          stampNumber: input.stampNumber || null,
          status: isAdminRecorded ? 'Verified' : 'Pending Verification',
          handoverTime: input.handoverTime ? new Date(input.handoverTime) : now,
        },
      });

      // 4. Recalculate settlement balances
      const newHandedOver = Number(settlement.cashHandedOver) + input.amount;
      const newRemaining = Math.max(0, Number(settlement.cashExpected) - newHandedOver);
      const isCleared = newRemaining === 0;

      const pendingHandoversCount = isCleared && isAdminRecorded
        ? await tx.cashHandoverEvent.count({
            where: {
              settlementId: settlement.id,
              status: 'Pending Verification',
            },
          })
        : 0;
      const canVerifySettlement = isCleared && isAdminRecorded && pendingHandoversCount === 0;

      const nextStatus = isCleared
        ? (canVerifySettlement ? 'VERIFIED' : 'PENDING_VERIFICATION')
        : 'PARTIALLY_HANDED_OVER';

      const nextRemarks = isCleared
        ? (canVerifySettlement ? 'Fully Cleared' : 'Awaiting Admin Verification')
        : settlement.auditRemarks;

      const updatedSettlement = await tx.dailySettlement.update({
        where: { id: settlement.id },
        data: {
          cashHandedOver: newHandedOver,
          remainingBalance: newRemaining,
          status: nextStatus,
          auditRemarks: nextRemarks,
        },
      });

      // 5. If this is an end-of-shift drop, update delivery partner duty status to OFF_DUTY
      if (input.dropType === 'END_OF_SHIFT') {
        await tx.deliveryPartner.update({
          where: { id: partnerId },
          data: { status: 'OFF_DUTY' },
        });
      }

      return {
        handoverEvent,
        settlement: updatedSettlement,
        partnerStatus: input.dropType === 'END_OF_SHIFT' ? 'OFF_DUTY' : undefined,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  /**
   * Executes depot-to-vehicle or vehicle-to-depot cylinder transfers atomically
   */
  static async recordStockTransfer(
    input: StockTransferInput & { maxVanCapacity?: number }
  ) {
    const depotId = input.depotId;
    const vehicleId = input.vehicleId || undefined;
    if (!depotId) {
      throw new Error('depotId is required for stock transfer.');
    }
    if (
      (input.transferType === 'LOAD_VEHICLE' || input.transferType === 'UNLOAD_VEHICLE') &&
      !vehicleId
    ) {
      throw new Error('vehicleId is required for vehicle load/unload stock transfers.');
    }

    return await prisma.$transaction(
      async (tx) => {
        const now = new Date();
        const transferCode = generateDailyCode('TRF', now);

        // Enforce maxVanCapacity inside the Serializable transaction to prevent TOCTOU races
        if (input.transferType === 'LOAD_VEHICLE' && vehicleId && input.maxVanCapacity) {
          const currentVehicleStock = await tx.vehicleInventory.findMany({
            where: { vehicleId },
            select: { filledCount: true, emptyCount: true, damagedCount: true },
          });
          const currentTotal = currentVehicleStock.reduce(
            (sum: number, v: { filledCount: number; emptyCount: number; damagedCount: number }) =>
              sum + (v.filledCount || 0) + (v.emptyCount || 0) + (v.damagedCount || 0),
            0
          );
          const loadQty = input.items.reduce((sum, i) => sum + (i.filledQuantity || 0), 0);
          const projectedTotal = currentTotal + loadQty;
          if (projectedTotal > input.maxVanCapacity) {
            throw new InsufficientStockError(
              `Loading ${loadQty} filled cylinders would exceed max van capacity (${projectedTotal}/${input.maxVanCapacity}).`
            );
          }
        }

      // 1. Create Transfer Log
      const transferLog = await tx.stockTransferLog.create({
        data: {
          transferCode,
          depotId,
          vehicleId,
          partnerId: input.partnerId || null,
          transferType: input.transferType,
          notes: input.notes || null,
          transferDate: now,
        },
      });

      // 2. Process each cylinder product
      for (const item of input.items) {
        const productId = item.productId;
        if (!productId) {
          throw new Error('productId is required for each transfer item.');
        }

        await tx.stockTransferItem.create({
          data: {
            transferId: transferLog.id,
            productId,
            filledQuantity: item.filledQuantity,
            emptyQuantity: item.emptyQuantity,
            damagedQuantity: item.damagedQuantity,
          },
        });

        const depotInv = await tx.depotInventory.findUnique({
          where: {
            depotId_productId: {
              depotId,
              productId,
            },
          },
        });

        const vehicleInv = vehicleId
          ? await tx.vehicleInventory.findUnique({
              where: {
                vehicleId_productId: {
                  vehicleId,
                  productId,
                },
              },
            })
          : null;

        if (input.transferType === 'LOAD_VEHICLE' && vehicleId) {
          // Depot -> Vehicle: validate sufficient depot filled stock, then deduct and add to vehicle
          const availableFilled = depotInv?.filledCount ?? 0;
          if (item.filledQuantity > 0 && availableFilled < item.filledQuantity) {
            throw new InsufficientStockError(
              `Insufficient filled stock in depot (available: ${availableFilled}, requested: ${item.filledQuantity}).`
            );
          }
          if (depotInv && item.filledQuantity > 0) {
            await tx.depotInventory.update({
              where: { id: depotInv.id },
              data: { filledCount: availableFilled - item.filledQuantity },
            });
          }
          await tx.vehicleInventory.upsert({
            where: {
              vehicleId_productId: {
                vehicleId,
                productId,
              },
            },
            update: { filledCount: { increment: item.filledQuantity } },
            create: {
              vehicleId,
              productId,
              filledCount: item.filledQuantity,
              emptyCount: 0,
              damagedCount: 0,
            },
          });
        } else if (input.transferType === 'UNLOAD_VEHICLE' && vehicleId) {
          // Vehicle -> Depot: validate sufficient vehicle stock, then deduct and add to depot
          const availableEmpty = vehicleInv?.emptyCount ?? 0;
          const availableDamaged = vehicleInv?.damagedCount ?? 0;
          const damagedFromDamaged = Math.min(availableDamaged, item.damagedQuantity);
          const damagedFromEmpty = item.damagedQuantity - damagedFromDamaged;
          const totalEmptyNeeded = item.emptyQuantity + damagedFromEmpty;

          if (totalEmptyNeeded > 0 && availableEmpty < totalEmptyNeeded) {
            throw new InsufficientStockError(
              `Insufficient empty/defective cylinders on vehicle (available: ${availableEmpty}, requested: ${totalEmptyNeeded}).`
            );
          }
          if (vehicleInv) {
            await tx.vehicleInventory.update({
              where: { id: vehicleInv.id },
              data: {
                emptyCount: availableEmpty - totalEmptyNeeded,
                damagedCount: availableDamaged - damagedFromDamaged,
              },
            });
          }
          await tx.depotInventory.upsert({
            where: {
              depotId_productId: {
                depotId,
                productId,
              },
            },
            update: {
              emptyCount: { increment: item.emptyQuantity },
              damagedCount: { increment: item.damagedQuantity },
            },
            create: {
              depotId,
              productId,
              filledCount: 0,
              emptyCount: item.emptyQuantity,
              damagedCount: item.damagedQuantity,
            },
          });
        }
      }

      return transferLog;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
