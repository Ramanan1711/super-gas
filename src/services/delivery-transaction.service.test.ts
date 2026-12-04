import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DeliveryTransactionService,
  InsufficientStockError,
} from '@/services/delivery-transaction.service';
import { prisma } from '@/lib/prisma';

describe('DeliveryTransactionService', () => {
  it('completes delivery: deducts vehicle filled stock, creates GST invoice, updates customer ledger & cash settlement', async (t) => {
    const calls = {
      vehicleInventoryUpdates: [] as Array<Record<string, unknown>>,
      invoicesCreated: [] as Array<Record<string, unknown>>,
      customerUpdates: [] as Array<Record<string, unknown>>,
      ledgerEntries: [] as Array<Record<string, unknown>>,
      settlementCreates: [] as Array<Record<string, unknown>>,
    };

    const mockTx = {
      agencyConfig: {
        findUnique: async () => null, // uses DEFAULT_AGENCY_SETTINGS (18% commercial GST)
      },
      deliveryTask: {
        findUnique: async () => ({
          id: 'task_1',
          status: 'PENDING',
          notes: null,
          customerId: 'cust_1',
          customer: {
            id: 'cust_1',
            name: 'Hotel Annapoorna',
            customerType: 'COMMERCIAL',
            creditDays: 15,
            currentBalance: 500,
          },
          trip: {
            id: 'trip_1',
            partnerId: 'partner_1',
            vehicleId: 'veh_1',
          },
        }),
        updateMany: async () => ({ count: 1 }),
        update: async () => ({ id: 'task_1', status: 'COMPLETED' }),
      },
      deliveryItem: {
        deleteMany: async () => ({ count: 0 }),
        create: async () => ({ id: 'di_1' }),
      },
      vehicleInventory: {
        findUnique: async () => ({
          vehicleId: 'veh_1',
          productId: 'prod_19kg',
          filledCount: 20,
          emptyCount: 3,
        }),
        update: async (args: Record<string, unknown>) => {
          calls.vehicleInventoryUpdates.push(args);
          return args;
        },
      },
      invoice: {
        count: async () => 4,
        create: async (args: { data: Record<string, unknown> }) => {
          calls.invoicesCreated.push(args.data);
          return { id: 'inv_1', ...args.data };
        },
      },
      paymentTransaction: {
        create: async (args: { data: Record<string, unknown> }) => ({ id: 'pay_1', ...args.data }),
      },
      customer: {
        update: async (args: { data: Record<string, unknown> }) => {
          calls.customerUpdates.push(args.data);
          return args.data;
        },
      },
      customerLedgerEntry: {
        create: async (args: { data: Record<string, unknown> }) => {
          calls.ledgerEntries.push(args.data);
          return args.data;
        },
      },
      dailySettlement: {
        findUnique: async () => null,
        create: async (args: { data: Record<string, unknown> }) => {
          calls.settlementCreates.push(args.data);
          return args.data;
        },
      },
    };

    const origTx = prisma.$transaction;
    (prisma as { $transaction: unknown }).$transaction = async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx);
    t.after(() => {
      prisma.$transaction = origTx;
    });

    // 2 cylinders @ 1000 = 2000 subtotal + 18% GST (360) = 2360 total; collect 1360 cash -> 1000 balanceDue
    const result = await DeliveryTransactionService.completeDelivery({
      taskId: 'task_1',
      paymentMethod: 'CASH',
      amountCollected: 1360,
      items: [
        {
          productId: 'prod_19kg',
          filledDelivered: 2,
          emptyCollected: 2,
          unitPrice: 1000,
        },
      ],
    });

    // 1. Stock deduction: 20 - 2 = 18 filled, 3 + 2 = 5 empty
    assert.equal(calls.vehicleInventoryUpdates.length, 1);
    assert.deepEqual(calls.vehicleInventoryUpdates[0].data, {
      filledCount: 18,
      emptyCount: 5,
    });

    // 2. Invoice GST & partial payment status
    assert.equal(calls.invoicesCreated.length, 1);
    assert.equal(calls.invoicesCreated[0].subtotal, 2000);
    assert.equal(calls.invoicesCreated[0].taxAmount, 360);
    assert.equal(calls.invoicesCreated[0].totalAmount, 2360);
    assert.equal(calls.invoicesCreated[0].paidAmount, 1360);
    assert.equal(calls.invoicesCreated[0].balanceDue, 1000);
    assert.equal(calls.invoicesCreated[0].paymentStatus, 'PARTIALLY_PAID');

    // 3. Customer balance updated: 500 + 1000 = 1500, and 2 ledger entries (INVOICE + PAYMENT)
    assert.equal(result.newCustomerBalance, 1500);
    assert.equal(calls.customerUpdates[0].currentBalance, 1500);
    assert.equal(calls.ledgerEntries.length, 2);
    assert.equal(calls.ledgerEntries[0].type, 'INVOICE');
    assert.equal(calls.ledgerEntries[1].type, 'PAYMENT');

    // 4. Daily settlement cashExpected incremented by cash collected
    assert.equal(calls.settlementCreates.length, 1);
    assert.equal(calls.settlementCreates[0].cashExpected, 1360);
    assert.equal(calls.settlementCreates[0].remainingBalance, 1360);
  });

  it('records cash handover and transitions settlement from PARTIALLY_HANDED_OVER to VERIFIED', async (t) => {
    let settlementState = {
      id: 'set_1',
      businessDate: new Date('2026-11-30'),
      partnerId: 'partner_1',
      cashExpected: 5000,
      cashHandedOver: 2000,
      remainingBalance: 3000,
      status: 'PARTIALLY_HANDED_OVER',
      auditRemarks: null as string | null,
    };

    const mockTx = {
      dailySettlement: {
        findUnique: async () => settlementState,
        update: async ({ data }: { data: Partial<typeof settlementState> }) => {
          settlementState = { ...settlementState, ...data };
          return settlementState;
        },
      },
      cashHandoverEvent: {
        count: async (args?: { where?: { status?: string } }) =>
          args?.where?.status === 'Pending Verification' ? 0 : 1,
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'hnd_2', ...data }),
      },
      deliveryPartner: {
        update: async () => ({ id: 'partner_1', status: 'OFF_DUTY' }),
      },
    };

    const origTx = prisma.$transaction;
    (prisma as { $transaction: unknown }).$transaction = async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx);
    t.after(() => {
      prisma.$transaction = origTx;
    });

    const res1 = await DeliveryTransactionService.recordCashHandover({
      partnerId: 'partner_1',
      amount: 1000,
      dropType: 'AFTERNOON_DROP',
      receivedByName: 'S. Raman (Admin)',
      isAdminRecorded: false,
    });
    assert.equal(res1.handoverEvent.status, 'Pending Verification');
    assert.equal(res1.settlement.cashHandedOver, 3000);
    assert.equal(res1.settlement.remainingBalance, 2000);
    assert.equal(res1.settlement.status, 'PARTIALLY_HANDED_OVER');

    const res2 = await DeliveryTransactionService.recordCashHandover({
      partnerId: 'partner_1',
      amount: 2000,
      dropType: 'END_OF_SHIFT',
      receivedByName: 'S. Raman (Admin)',
      isAdminRecorded: false,
    });
    assert.equal(res2.handoverEvent.status, 'Pending Verification');
    assert.equal(res2.settlement.cashHandedOver, 5000);
    assert.equal(res2.settlement.remainingBalance, 0);
    assert.equal(res2.settlement.status, 'PENDING_VERIFICATION');

    const res3 = await DeliveryTransactionService.recordCashHandover({
      partnerId: 'partner_1',
      amount: 0,
      dropType: 'END_OF_SHIFT',
      receivedByName: 'S. Raman (Admin)',
      isAdminRecorded: true,
      recordedByAdminId: 'admin_1',
    });
    assert.equal(res3.handoverEvent.status, 'Verified');
    assert.equal(res3.settlement.status, 'VERIFIED');
  });

  it('initializes cashExpected to 0 and keeps PENDING_VERIFICATION when no dailySettlement exists yet for driver handover', async (t) => {
    let createdSettlement: Record<string, unknown> | null = null;
    let updatedSettlement: Record<string, unknown> | null = null;

    const mockTx = {
      dailySettlement: {
        findUnique: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          createdSettlement = { id: 'set_new', ...data };
          return createdSettlement;
        },
        update: async ({ data }: { data: Record<string, unknown> }) => {
          updatedSettlement = { ...(createdSettlement ?? {}), ...data };
          return updatedSettlement;
        },
      },
      cashHandoverEvent: {
        count: async () => 0,
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'hnd_1', ...data }),
      },
    };

    const origTx = prisma.$transaction;
    (prisma as { $transaction: unknown }).$transaction = async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx);
    t.after(() => {
      prisma.$transaction = origTx;
    });

    const res = await DeliveryTransactionService.recordCashHandover({
      partnerId: 'partner_1',
      amount: 1500,
      dropType: 'AFTERNOON_DROP',
      receivedByName: 'Depot Cashier',
    });

    assert.ok(createdSettlement);
    assert.equal((createdSettlement as Record<string, unknown>).cashExpected, 0);
    assert.equal(res.handoverEvent.status, 'Pending Verification');
    assert.equal(res.settlement.status, 'PENDING_VERIFICATION');
  });

  it('rejects LOAD_VEHICLE when depot filled stock is insufficient', async (t) => {
    const mockTx = {
      stockTransferLog: {
        count: async () => 0,
        create: async () => ({ id: 'trf_1', transferCode: 'TRF-1' }),
      },
      stockTransferItem: {
        create: async () => ({ id: 'sti_1' }),
      },
      depotInventory: {
        findUnique: async () => ({ id: 'di_1', filledCount: 5, emptyCount: 0, damagedCount: 0 }),
      },
      vehicleInventory: {
        findUnique: async () => null,
      },
    };

    const origTx = prisma.$transaction;
    (prisma as { $transaction: unknown }).$transaction = async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx);
    t.after(() => {
      prisma.$transaction = origTx;
    });

    await assert.rejects(
      () =>
        DeliveryTransactionService.recordStockTransfer({
          depotId: 'depot_1',
          vehicleId: 'veh_1',
          transferType: 'LOAD_VEHICLE',
          items: [{ productId: 'prod_1', filledQuantity: 20, emptyQuantity: 0, damagedQuantity: 0 }],
        }),
      (err: unknown) =>
        err instanceof InsufficientStockError &&
        err.message.includes('available: 5, requested: 20')
    );
  });

  it('rejects UNLOAD_VEHICLE when vehicle empty stock is insufficient', async (t) => {
    const mockTx = {
      stockTransferLog: {
        count: async () => 0,
        create: async () => ({ id: 'trf_2', transferCode: 'TRF-2' }),
      },
      stockTransferItem: {
        create: async () => ({ id: 'sti_2' }),
      },
      depotInventory: {
        findUnique: async () => null,
      },
      vehicleInventory: {
        findUnique: async () => ({ id: 'vi_1', filledCount: 0, emptyCount: 2, damagedCount: 0 }),
      },
    };

    const origTx = prisma.$transaction;
    (prisma as { $transaction: unknown }).$transaction = async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx);
    t.after(() => {
      prisma.$transaction = origTx;
    });

    await assert.rejects(
      () =>
        DeliveryTransactionService.recordStockTransfer({
          depotId: 'depot_1',
          vehicleId: 'veh_1',
          transferType: 'UNLOAD_VEHICLE',
          items: [{ productId: 'prod_1', filledQuantity: 0, emptyQuantity: 10, damagedQuantity: 0 }],
        }),
      (err: unknown) =>
        err instanceof InsufficientStockError &&
        err.message.includes('available: 2, requested: 10')
    );
  });

  it('skips GST when gstRequired is false and marks invoice PAID for exact pre-tax collection', async (t) => {
    const invoicesCreated: Array<Record<string, unknown>> = [];

    const mockTx = {
      agencyConfig: {
        findUnique: async () => null,
      },
      deliveryTask: {
        findUnique: async () => ({
          id: 'task_nogst',
          status: 'PENDING',
          notes: null,
          customerId: 'cust_1',
          customer: {
            id: 'cust_1',
            name: 'Hotel Annapoorna',
            customerType: 'COMMERCIAL',
            creditDays: 15,
            currentBalance: 0,
          },
          trip: {
            id: 'trip_1',
            partnerId: 'partner_1',
            vehicleId: 'veh_1',
          },
        }),
        updateMany: async () => ({ count: 1 }),
        update: async () => ({ id: 'task_nogst', status: 'COMPLETED' }),
      },
      deliveryItem: {
        deleteMany: async () => ({ count: 0 }),
        create: async () => ({ id: 'di_1' }),
      },
      vehicleInventory: {
        findUnique: async () => ({
          vehicleId: 'veh_1',
          productId: 'prod_19kg',
          filledCount: 10,
          emptyCount: 0,
        }),
        update: async (args: Record<string, unknown>) => args,
      },
      invoice: {
        count: async () => 1,
        create: async (args: { data: Record<string, unknown> }) => {
          invoicesCreated.push(args.data);
          return { id: 'inv_nogst', ...args.data };
        },
      },
      paymentTransaction: {
        create: async (args: { data: Record<string, unknown> }) => ({ id: 'pay_nogst', ...args.data }),
      },
      customer: {
        update: async (args: { data: Record<string, unknown> }) => args.data,
      },
      customerLedgerEntry: {
        create: async (args: { data: Record<string, unknown> }) => args.data,
      },
      dailySettlement: {
        findUnique: async () => null,
        create: async (args: { data: Record<string, unknown> }) => args.data,
      },
    };

    const origTx = prisma.$transaction;
    (prisma as { $transaction: unknown }).$transaction = async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
      fn(mockTx);
    t.after(() => {
      prisma.$transaction = origTx;
    });

    await DeliveryTransactionService.completeDelivery({
      taskId: 'task_nogst',
      paymentMethod: 'CASH',
      amountCollected: 1850,
      gstRequired: false,
      items: [
        {
          productId: 'prod_19kg',
          filledDelivered: 1,
          emptyCollected: 1,
          unitPrice: 1850,
        },
      ],
    });

    assert.equal(invoicesCreated.length, 1);
    assert.equal(invoicesCreated[0].subtotal, 1850);
    assert.equal(invoicesCreated[0].taxAmount, 0);
    assert.equal(invoicesCreated[0].totalAmount, 1850);
    assert.equal(invoicesCreated[0].paidAmount, 1850);
    assert.equal(invoicesCreated[0].balanceDue, 0);
    assert.equal(invoicesCreated[0].paymentStatus, 'PAID');
  });
});
