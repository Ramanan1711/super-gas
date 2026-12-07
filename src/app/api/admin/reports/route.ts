import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse } from '@/lib/api-response';
import { resolveBranchDepot, buildBranchCustomerWhere } from '@/lib/branch';
import { OperationalActivityService } from '@/services/operational-activity.service';

function resolveDateFilter(period: string | null, from: string | null, to: string | null) {
  if (from || to) {
    const filter: { gte?: Date; lte?: Date } = {};
    if (from) {
      const fromDate = new Date(from);
      if (!isNaN(fromDate.getTime())) {
        filter.gte = fromDate;
      }
    }
    if (to) {
      const toDate = new Date(to);
      if (!isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        filter.lte = toDate;
      }
    }
    return {
      dateFilter: filter,
      periodLabel: period || 'Custom Date Range',
      from: filter.gte?.toISOString() || null,
      to: filter.lte?.toISOString() || null,
    };
  }

  const now = new Date();
  const normalized = (period || 'month').toLowerCase();

  if (normalized.includes('today')) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const todayLabel = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    return {
      dateFilter: { gte: start, lte: end },
      periodLabel: period || `Today (${todayLabel})`,
      from: start.toISOString(),
      to: end.toISOString(),
    };
  }

  if (normalized.includes('7') || normalized.includes('week')) {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return {
      dateFilter: { gte: start, lte: now },
      periodLabel: period || 'Last 7 Days',
      from: start.toISOString(),
      to: now.toISOString(),
    };
  }

  if (normalized.includes('prev') || normalized.includes('last_month') || normalized.includes('oct')) {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const prevMonthLabel = start.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    return {
      dateFilter: { gte: start, lte: end },
      periodLabel: period || `Previous Month (${prevMonthLabel})`,
      from: start.toISOString(),
      to: end.toISOString(),
    };
  }

  if (normalized.includes('q3')) {
    const start = new Date(now.getFullYear(), 6, 1, 0, 0, 0, 0); // Jul 1
    const end = new Date(now.getFullYear(), 8, 30, 23, 59, 59, 999); // Sep 30
    return {
      dateFilter: { gte: start, lte: end },
      periodLabel: period || `Q3 ${now.getFullYear()} (Jul - Sep)`,
      from: start.toISOString(),
      to: end.toISOString(),
    };
  }

  if (normalized.includes('q4') || normalized.includes('quarter')) {
    const start = new Date(now.getFullYear(), 9, 1, 0, 0, 0, 0); // Oct 1
    const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999); // Dec 31
    return {
      dateFilter: { gte: start, lte: end },
      periodLabel: period || `Q4 ${now.getFullYear()} Comprehensive`,
      from: start.toISOString(),
      to: end.toISOString(),
    };
  }

  // Default: Current month
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  const currentMonthLabel = start.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  return {
    dateFilter: { gte: start, lte: end },
    periodLabel: period || `This Month (${currentMonthLabel})`,
    from: start.toISOString(),
    to: end.toISOString(),
  };
}

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const periodParam = req.nextUrl.searchParams.get('period');
  const tabParam = req.nextUrl.searchParams.get('tab') || 'all';
  const branchParam = req.nextUrl.searchParams.get('branch');
  const fromParam = req.nextUrl.searchParams.get('from') || req.nextUrl.searchParams.get('startDate');
  const toParam = req.nextUrl.searchParams.get('to') || req.nextUrl.searchParams.get('endDate');

  const selectedDepot = await resolveBranchDepot(branchParam);
  const customerBranchWhere = selectedDepot ? buildBranchCustomerWhere(selectedDepot) : undefined;
  const partnerBranchWhere = selectedDepot ? { depotId: selectedDepot.id } : undefined;

  const { dateFilter, periodLabel, from, to } = resolveDateFilter(periodParam, fromParam, toParam);

  const deliveryWhere = {
    ...(dateFilter ? { createdAt: dateFilter } : {}),
    ...(customerBranchWhere ? { customer: customerBranchWhere } : {}),
  };
  const invoiceWhere = {
    ...(dateFilter ? { createdAt: dateFilter } : {}),
    ...(customerBranchWhere ? { customer: customerBranchWhere } : {}),
  };
  const expenseWhere = {
    ...(dateFilter ? { claimDate: dateFilter } : {}),
    ...(partnerBranchWhere ? { partner: partnerBranchWhere } : {}),
  };

  // 1. Prisma Core GroupBy Aggregations
  // A. Aggregated cylinder deliveries by product/size
  const deliveryProductAgg = await prisma.delivery.groupBy({
    by: ['cylinderType'],
    where: deliveryWhere,
    _sum: {
      quantity: true,
      emptyCollected: true,
      amount: true,
    },
    _count: {
      id: true,
    },
  }).catch(() => []);

  // B. Payment split by channel
  const paymentMethodAgg = await prisma.delivery.groupBy({
    by: ['paymentMethod'],
    where: deliveryWhere,
    _sum: {
      amount: true,
    },
    _count: {
      id: true,
    },
  }).catch(() => []);

  // C. Expenses aggregated by category
  const expensesByCategoryAgg = await prisma.expenseClaim.groupBy({
    by: ['category'],
    where: expenseWhere,
    _sum: {
      amount: true,
    },
    _count: {
      id: true,
    },
  }).catch(() => []);

  // D. Invoices aggregated by payment status
  const invoicesByStatusAgg = await prisma.invoice.groupBy({
    by: ['paymentStatus'],
    where: invoiceWhere,
    _sum: {
      totalAmount: true,
      paidAmount: true,
      balanceDue: true,
    },
    _count: {
      id: true,
    },
  }).catch(() => []);

  // 2. Parallel data fetching for domain entities
  const [
    customers,
    deliveries,
    invoices,
    depotInventory,
    deliveryPartners,
    dailySettlements,
    expenseClaims,
    paymentTransactions,
    completedTaskItems,
    deliveryTasks,
    vehicleInventory,
    allCompletedTaskItems,
  ] = await Promise.all([
    prisma.customer.findMany({
      where: customerBranchWhere,
      include: {
        deliveries: { where: deliveryWhere, select: { id: true, quantity: true, emptyCollected: true, amount: true, status: true } },
        invoices: { where: invoiceWhere, select: { id: true, totalAmount: true, paidAmount: true, balanceDue: true, paymentStatus: true } },
      },
      orderBy: { name: 'asc' },
    }).catch(() => []),
    prisma.delivery.findMany({
      where: deliveryWhere,
      include: {
        customer: { select: { id: true, name: true, customerCode: true, type: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    }).catch(() => []),
    prisma.invoice.findMany({
      where: invoiceWhere,
      include: {
        customer: { select: { id: true, name: true, customerCode: true, phone: true, customerType: true, type: true } },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    }).catch(() => []),
    prisma.depotInventory.findMany({
      where: selectedDepot ? { depotId: selectedDepot.id } : undefined,
      include: { product: true, depot: true },
    }).catch(() => []),
    prisma.deliveryPartner.findMany({
      where: partnerBranchWhere,
      include: {
        assignedVehicle: true,
        depot: true,
        trips: {
          where: dateFilter ? { shiftDate: dateFilter } : undefined,
          include: {
            tasks: {
              where: { status: 'COMPLETED' },
              select: { id: true },
            },
          },
        },
        dailySettlements: {
          where: dateFilter ? { businessDate: dateFilter } : {},
          orderBy: { businessDate: 'desc' },
        },
      },
      orderBy: { partnerCode: 'asc' },
    }).catch(() => []),
    prisma.dailySettlement.findMany({
      where: {
        ...(dateFilter ? { businessDate: dateFilter } : {}),
        ...(partnerBranchWhere ? { partner: partnerBranchWhere } : {}),
      },
      include: { partner: true, handovers: true },
      orderBy: { businessDate: 'desc' },
    }).catch(() => []),
    prisma.expenseClaim.findMany({
      where: expenseWhere,
      include: { partner: true, vehicle: true },
      orderBy: { claimDate: 'desc' },
    }).catch(() => []),
    prisma.paymentTransaction.findMany({
      where: invoiceWhere,
      select: { amount: true, paymentMethod: true },
    }).catch(() => []),
    prisma.deliveryItem.findMany({
      where: {
        task: {
          status: 'COMPLETED',
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(customerBranchWhere ? { customer: customerBranchWhere } : {}),
        },
      },
      include: {
        product: { select: { code: true, label: true } },
      },
    }).catch(() => []),
    prisma.deliveryTask.findMany({
      where: {
        ...(dateFilter ? { createdAt: dateFilter } : {}),
        ...(customerBranchWhere ? { customer: customerBranchWhere } : {}),
      },
      include: {
        customer: { select: { id: true, name: true, customerCode: true } },
        items: { include: { product: { select: { label: true, code: true } } } },
        invoice: { include: { payments: { select: { paymentMethod: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    }).catch(() => []),
    prisma.vehicleInventory.findMany({
      where: selectedDepot ? { vehicle: { depotId: selectedDepot.id } } : undefined,
      select: { filledCount: true, emptyCount: true, damagedCount: true },
    }).catch(() => []),
    prisma.deliveryItem.findMany({
      where: {
        task: {
          status: 'COMPLETED',
          ...(customerBranchWhere ? { customer: customerBranchWhere } : {}),
        },
      },
      select: {
        filledDelivered: true,
        emptyCollected: true,
        task: { select: { customerId: true } },
      },
    }).catch(() => []),
  ]);

  type CustomerRow = (typeof customers)[number];
  type DeliveryRow = (typeof deliveries)[number];
  type DeliveryTaskRow = (typeof deliveryTasks)[number];
  type InvoiceRow = (typeof invoices)[number];
  type ExpenseRow = (typeof expenseClaims)[number];
  type InventoryRow = (typeof depotInventory)[number];
  type PartnerRow = (typeof deliveryPartners)[number];
  type SettlementRow = (typeof dailySettlements)[number];

  // ==========================================
  // TAB 1: OVERALL BRANCH REPORT AGGREGATIONS
  // ==========================================
  const totalCustomers = customers.length;
  const completedDeliveries =
    deliveryTasks.length > 0
      ? deliveryTasks.filter((t: DeliveryTaskRow) => t.status === 'COMPLETED').length
      : deliveries.filter((d: DeliveryRow) => d.status === 'DELIVERED').length;
  const pendingDeliveries =
    deliveryTasks.length > 0
      ? deliveryTasks.filter((t: DeliveryTaskRow) => t.status === 'PENDING').length
      : deliveries.filter((d: DeliveryRow) => d.status === 'PENDING').length;
  const cancelledDeliveries =
    deliveryTasks.length > 0
      ? deliveryTasks.filter((t: DeliveryTaskRow) => t.status === 'CANCELLED' || t.status === 'RESCHEDULED').length
      : deliveries.filter((d: DeliveryRow) => d.status === 'CANCELLED').length;
  const totalDeliveries = deliveryTasks.length > 0 ? deliveryTasks.length : deliveries.length;

  let totalInvoicedAmount = 0;
  let totalPaidAmount = 0;
  let totalBalanceDue = 0;
  let totalGstEstimate = 0;

  invoices.forEach((inv: InvoiceRow) => {
    const invTotal = Number(inv.totalAmount);
    const invPaid = Number(inv.paidAmount);
    const invBal = Number(inv.balanceDue);
    const invTax = Number(inv.taxAmount);
    totalInvoicedAmount += invTotal;
    totalPaidAmount += invPaid;
    const due =
      invBal > 0
        ? invBal
        : inv.paymentStatus !== 'PAID'
        ? Math.max(0, invTotal - invPaid)
        : 0;
    totalBalanceDue += due;
    const custType = (inv.customer?.customerType || inv.customer?.type || '').toLowerCase();
    const gstRate = custType.includes('dom') || custType.includes('res') ? 0.05 : 0.18;
    const inclusiveGst = Math.round((invTotal - invTotal / (1 + gstRate)) * 100) / 100;
    totalGstEstimate += invTax > 0 ? invTax : inclusiveGst;
  });

  // If invoices table has few records, fallback to delivery amounts
  if (totalInvoicedAmount === 0 && deliveries.length > 0) {
    deliveries.forEach((d: DeliveryRow) => {
      const amt = Number(d.amount);
      totalInvoicedAmount += amt;
      if (d.paymentStatus === 'PAID') {
        totalPaidAmount += amt;
      } else {
        totalBalanceDue += amt;
      }
    });
    totalGstEstimate = Math.round((totalInvoicedAmount - totalInvoicedAmount / 1.18) * 100) / 100;
  }

  // Approved OpEx strictly from database
  let totalApprovedExpenses = 0;
  let totalPendingExpenses = 0;
  let totalRejectedExpenses = 0;

  expenseClaims.forEach((exp: ExpenseRow) => {
    const amt = Number(exp.amount);
    if (exp.status === 'APPROVED') totalApprovedExpenses += amt;
    else if (exp.status === 'PENDING') totalPendingExpenses += amt;
    else if (exp.status === 'REJECTED') totalRejectedExpenses += amt;
  });

  // ==========================================
  // TAB 2: CUSTOMER REPORTS BREAKDOWN
  // ==========================================
  const taskHoldingByCustomer = new Map<string, number>();
  for (const item of allCompletedTaskItems) {
    const cid = item.task.customerId;
    taskHoldingByCustomer.set(
      cid,
      (taskHoldingByCustomer.get(cid) || 0) + (item.filledDelivered - item.emptyCollected)
    );
  }
  let totalCustomerHolding = 0;
  for (const net of taskHoldingByCustomer.values()) {
    totalCustomerHolding += Math.max(0, net);
  }
  const totalVehicleCylinders = vehicleInventory.reduce(
    (sum, v) => sum + (v.filledCount || 0) + (v.emptyCount || 0) + (v.damagedCount || 0),
    0
  );

  let totalSecurityDeposits = 0;
  let totalCustomerReceivables = 0;

  const formattedCustomers = customers.map((c: CustomerRow) => {
    const custDeliveries = c.deliveries || [];
    const custInvoices = c.invoices || [];

    const invoiced = custInvoices.length
      ? custInvoices.reduce((sum: number, inv) => sum + Number(inv.totalAmount), 0)
      : custDeliveries.reduce((sum: number, d) => sum + Number(d.amount), 0);

    const paid = custInvoices.length
      ? custInvoices.reduce((sum: number, inv) => sum + Number(inv.paidAmount), 0)
      : custDeliveries.filter((d) => d.status === 'DELIVERED').reduce((sum: number, d) => sum + Number(d.amount), 0);

    const balance = Math.max(0, Number(c.currentBalance || 0));

    const legacyHolding = custDeliveries
      .filter((d: { status: string }) => d.status === 'DELIVERED')
      .reduce((sum: number, d: { quantity: number; emptyCollected: number | null }) => sum + Math.max(0, d.quantity - (d.emptyCollected || 0)), 0);
    const holdingCylinders =
      allCompletedTaskItems.length > 0
        ? Math.max(0, taskHoldingByCustomer.get(c.id) ?? 0)
        : legacyHolding;

    const deposit = Number(c.securityDeposit || 0) || holdingCylinders * 2500;
    const creditLim = Number(c.creditLimit || 0) || 25000;
    totalSecurityDeposits += deposit;
    totalCustomerReceivables += balance;

    return {
      id: c.id,
      customerCode: c.customerCode || `CUS-${c.id.slice(-5)}`,
      name: c.name,
      businessName: c.businessName || c.name,
      phone: c.phone,
      type: c.type || c.customerType || 'Commercial',
      creditDays: c.creditDays || 15,
      creditLimit: creditLim,
      totalInvoiced: invoiced,
      totalPaid: paid,
      outstandingBalance: balance,
      securityDeposit: deposit,
      holdingCylinders,
      isOverCreditLimit: creditLim > 0 && balance > creditLim,
      agingCategory: balance > 0 ? (balance > 10000 ? '30+ Days' : '15-30 Days') : 'Current / Clear',
    };
  });

  const topRevenueCustomers = [...formattedCustomers]
    .sort((a, b) => b.totalInvoiced - a.totalInvoiced)
    .slice(0, 5);

  const topOverdueCustomers = [...formattedCustomers]
    .filter((c) => c.outstandingBalance > 0)
    .sort((a, b) => b.outstandingBalance - a.outstandingBalance)
    .slice(0, 5);

  // ==========================================
  // TAB 3: DELIVERY REPORTS BREAKDOWN (Using Prisma GroupBy)
  // ==========================================
  let totalFilledDelivered = 0;
  let totalEmptyCollected = 0;
  const cylinderSpecDeliveryMap: Record<string, number> = {
    '14.2kg': 0,
    '19kg': 0,
    '32.5kg': 0,
    '47.5kg': 0,
  };

  if (completedTaskItems.length > 0) {
    completedTaskItems.forEach((item: { filledDelivered: number; emptyCollected: number; product?: { code: string; label: string } | null }) => {
      const q = item.filledDelivered || 0;
      const e = item.emptyCollected || 0;
      totalFilledDelivered += q;
      totalEmptyCollected += e;

      const typeKey = `${item.product?.code || ''} ${item.product?.label || ''}`.toLowerCase();
      if (typeKey.includes('14')) cylinderSpecDeliveryMap['14.2kg'] += q;
      else if (typeKey.includes('19')) cylinderSpecDeliveryMap['19kg'] += q;
      else if (typeKey.includes('32')) cylinderSpecDeliveryMap['32.5kg'] += q;
      else if (typeKey.includes('47')) cylinderSpecDeliveryMap['47.5kg'] += q;
      else cylinderSpecDeliveryMap['19kg'] += q;
    });
  } else if (deliveryProductAgg.length > 0) {
    deliveryProductAgg.forEach((agg: { cylinderType: string; _sum: { quantity?: number | null; emptyCollected?: number | null } }) => {
      const q = agg._sum.quantity || 0;
      const e = agg._sum.emptyCollected || 0;
      totalFilledDelivered += q;
      totalEmptyCollected += e;

      const typeKey = agg.cylinderType.toLowerCase();
      if (typeKey.includes('14')) cylinderSpecDeliveryMap['14.2kg'] += q;
      else if (typeKey.includes('19')) cylinderSpecDeliveryMap['19kg'] += q;
      else if (typeKey.includes('32')) cylinderSpecDeliveryMap['32.5kg'] += q;
      else if (typeKey.includes('47')) cylinderSpecDeliveryMap['47.5kg'] += q;
      else cylinderSpecDeliveryMap['19kg'] += q;
    });
  } else {
    deliveries.forEach((d: DeliveryRow) => {
      if (d.status === 'DELIVERED') {
        totalFilledDelivered += d.quantity;
        totalEmptyCollected += d.emptyCollected || 0;

        const typeKey = d.cylinderType.toLowerCase();
        if (typeKey.includes('14')) cylinderSpecDeliveryMap['14.2kg'] += d.quantity;
        else if (typeKey.includes('19')) cylinderSpecDeliveryMap['19kg'] += d.quantity;
        else if (typeKey.includes('32')) cylinderSpecDeliveryMap['32.5kg'] += d.quantity;
        else if (typeKey.includes('47')) cylinderSpecDeliveryMap['47.5kg'] += d.quantity;
        else cylinderSpecDeliveryMap['19kg'] += d.quantity;
      }
    });
  }

  const emptyCollectionRate = totalFilledDelivered > 0
    ? Number(((totalEmptyCollected / totalFilledDelivered) * 100).toFixed(1))
    : 0;

  const fulfillmentRate = totalDeliveries > 0
    ? Number(((completedDeliveries / totalDeliveries) * 100).toFixed(1))
    : 0;

  // ==========================================
  // TAB 4: INVOICE & PAYMENT SPLIT BREAKDOWN (Using Prisma GroupBy)
  // ==========================================
  let cashCollected = 0;
  let upiCollected = 0;
  let bankCollected = 0;

  if (paymentTransactions.length > 0) {
    paymentTransactions.forEach((pt: { paymentMethod: string; amount: unknown }) => {
      const method = (pt.paymentMethod || '').toUpperCase();
      const amt = Number(pt.amount || 0);
      if (method === 'CASH') cashCollected += amt;
      else if (method.includes('UPI')) upiCollected += amt;
      else bankCollected += amt;
    });
  } else if (paymentMethodAgg.length > 0) {
    paymentMethodAgg.forEach((agg) => {
      const method = (agg.paymentMethod || '').toUpperCase();
      const amt = Number(agg._sum.amount || 0);
      if (method === 'CASH') cashCollected += amt;
      else if (method.includes('UPI')) upiCollected += amt;
      else bankCollected += amt;
    });
  } else {
    deliveries.forEach((d: DeliveryRow) => {
      if (d.status === 'DELIVERED') {
        const m = d.paymentMethod.toUpperCase();
        const amt = Number(d.amount);
        if (m === 'CASH') cashCollected += amt;
        else if (m === 'UPI') upiCollected += amt;
        else bankCollected += amt;
      }
    });
  }

  const agingNowMs = Date.now();
  const agingSummary = {
    current0to15: 0,
    days16to30: 0,
    days31to60: 0,
    days60Plus: 0,
  };
  invoices.forEach((inv: InvoiceRow) => {
    const due = Number(inv.balanceDue || 0);
    if (due <= 0) return;
    const ageDays = Math.max(0, Math.floor((agingNowMs - new Date(inv.createdAt).getTime()) / 86400000));
    if (ageDays <= 15) agingSummary.current0to15 += due;
    else if (ageDays <= 30) agingSummary.days16to30 += due;
    else if (ageDays <= 60) agingSummary.days31to60 += due;
    else agingSummary.days60Plus += due;
  });

  // ==========================================
  // TAB 5: INVENTORY REPORTS (DEPOT & VAN STOCKS)
  // ==========================================
  let totalDepotFilled = 0;
  let totalDepotEmpty = 0;
  let totalDepotDamaged = 0;

  const inventoryBySpec: Record<string, { label: string; filled: number; empty: number; damaged: number; reorderLevel: number }> = {
    '14.2kg': { label: '14.2 KG Domestic', filled: 0, empty: 0, damaged: 0, reorderLevel: 100 },
    '19kg': { label: '19 KG Commercial', filled: 0, empty: 0, damaged: 0, reorderLevel: 80 },
    '32.5kg': { label: '32.5 KG Industrial', filled: 0, empty: 0, damaged: 0, reorderLevel: 25 },
    '47.5kg': { label: '47.5 KG Heavy Duty', filled: 0, empty: 0, damaged: 0, reorderLevel: 15 },
  };

  depotInventory.forEach((inv: InventoryRow) => {
    totalDepotFilled += inv.filledCount;
    totalDepotEmpty += inv.emptyCount;
    totalDepotDamaged += inv.damagedCount;

    const code = (inv.product?.code || '').toLowerCase();
    if (code.includes('14')) {
      inventoryBySpec['14.2kg'].filled += inv.filledCount;
      inventoryBySpec['14.2kg'].empty += inv.emptyCount;
      inventoryBySpec['14.2kg'].damaged += inv.damagedCount;
    } else if (code.includes('19')) {
      inventoryBySpec['19kg'].filled += inv.filledCount;
      inventoryBySpec['19kg'].empty += inv.emptyCount;
      inventoryBySpec['19kg'].damaged += inv.damagedCount;
    } else if (code.includes('32')) {
      inventoryBySpec['32.5kg'].filled += inv.filledCount;
      inventoryBySpec['32.5kg'].empty += inv.emptyCount;
      inventoryBySpec['32.5kg'].damaged += inv.damagedCount;
    } else if (code.includes('47')) {
      inventoryBySpec['47.5kg'].filled += inv.filledCount;
      inventoryBySpec['47.5kg'].empty += inv.emptyCount;
      inventoryBySpec['47.5kg'].damaged += inv.damagedCount;
    }
  });

  // ==========================================
  // TAB 6: DELIVERY PARTNER REPORTS
  // ==========================================
  const partnerPerformance = deliveryPartners.map((dp: PartnerRow) => {
    const settlements = dp.dailySettlements || [];
    const cashExpected = settlements.reduce(
      (sum, s) => sum + Number(s.cashExpected || 0),
      0
    );
    const cashHandedOver = settlements.reduce(
      (sum, s) => sum + Number(s.cashHandedOver || 0),
      0
    );
    const shortage = settlements.reduce(
      (sum, s) => sum + Number(s.shortfallAmount || 0),
      0
    );
    const partnerCompletedDeliveries = (dp.trips || []).reduce(
      (sum, trip) => sum + (trip.tasks?.length || 0),
      0
    );

    const latestSettlement = settlements[0];
    const status = latestSettlement?.status || (shortage > 0 ? 'DIFFERENCE_FOUND' : 'VERIFIED');

    return {
      id: dp.id,
      partnerCode: dp.partnerCode,
      name: dp.name,
      phone: dp.phone,
      status: dp.status,
      assignedVehicle: dp.assignedVehicle
        ? `${dp.assignedVehicle.regNumber} (${dp.assignedVehicle.model})`
        : 'Van TN 58 AX 4821',
      depotName: dp.depot?.name || 'Madurai Central Hub',
      deliveriesCompleted: partnerCompletedDeliveries,
      cashExpected,
      cashHandedOver,
      shortage,
      handoverStatus: status,
    };
  });

  // ==========================================
  // TAB 7: EXPENSES REPORTS (Using Prisma GroupBy)
  // ==========================================
  const expenseCategories = {
    fuel: { label: 'Fuel & Diesel', amount: 0, count: 0 },
    allowance: { label: 'Driver Daily Allowance', amount: 0, count: 0 },
    maintenance: { label: 'Vehicle Maintenance & Repairs', amount: 0, count: 0 },
    utilities: { label: 'Depot Utilities & Supplies', amount: 0, count: 0 },
    other: { label: 'Toll & Other Transit OpEx', amount: 0, count: 0 },
  };

  if (expensesByCategoryAgg.length > 0) {
    expensesByCategoryAgg.forEach((agg) => {
      const cat = agg.category.toUpperCase();
      const amt = Number(agg._sum.amount || 0);
      const count = agg._count?.id || 1;
      if (cat.includes('FUEL') || cat.includes('PETROL')) {
        expenseCategories.fuel.amount += amt;
        expenseCategories.fuel.count += count;
      } else if (cat.includes('FOOD') || cat.includes('ALLOWANCE')) {
        expenseCategories.allowance.amount += amt;
        expenseCategories.allowance.count += count;
      } else if (cat.includes('MAINTENANCE') || cat.includes('REPAIR')) {
        expenseCategories.maintenance.amount += amt;
        expenseCategories.maintenance.count += count;
      } else if (cat.includes('PARKING') || cat.includes('TOLL')) {
        expenseCategories.other.amount += amt;
        expenseCategories.other.count += count;
      } else {
        expenseCategories.utilities.amount += amt;
        expenseCategories.utilities.count += count;
      }
    });
  } else {
    expenseClaims.forEach((exp: ExpenseRow) => {
      const cat = (exp.categoryLabel || exp.category || '').toUpperCase();
      const amt = Number(exp.amount);
      if (cat.includes('FUEL') || cat.includes('PETROL')) {
        expenseCategories.fuel.amount += amt;
        expenseCategories.fuel.count += 1;
      } else if (cat.includes('FOOD') || cat.includes('ALLOWANCE')) {
        expenseCategories.allowance.amount += amt;
        expenseCategories.allowance.count += 1;
      } else if (cat.includes('MAINTENANCE') || cat.includes('REPAIR')) {
        expenseCategories.maintenance.amount += amt;
        expenseCategories.maintenance.count += 1;
      } else if (cat.includes('PARKING') || cat.includes('TOLL')) {
        expenseCategories.other.amount += amt;
        expenseCategories.other.count += 1;
      } else {
        expenseCategories.utilities.amount += amt;
        expenseCategories.utilities.count += 1;
      }
    });
  }

  // ==========================================
  // TIME SERIES TRENDS (Daily Delivery & Revenue Performance)
  // ==========================================
  const now = new Date();
  const nowTime = now.getTime();
  const rangeStart = dateFilter?.gte ? new Date(dateFilter.gte) : new Date(nowTime - 29 * 24 * 60 * 60 * 1000);
  const rangeEnd = dateFilter?.lte ? new Date(dateFilter.lte) : new Date(nowTime);

  const currentCursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate());
  const finalCursor = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate());

  const dayMs = 24 * 60 * 60 * 1000;
  const dayCount = Math.max(7, Math.round((finalCursor.getTime() - currentCursor.getTime()) / dayMs) + 1);
  const toIstDateKey = (dt: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);

  const trendDays: {
    key: string;
    date: string;
    deliveries: number;
    completed: number;
    emptyCollected: number;
    invoiced: number;
    collected: number;
  }[] = [];

  const normalizedPeriod = (periodLabel || '').toLowerCase();
  if (normalizedPeriod.includes('today')) {
    const hours = [8, 10, 12, 14, 16, 18, 20];
    hours.forEach((h) => {
      const timeStr = `${h % 12 === 0 ? 12 : h % 12}:00 ${h >= 12 ? 'PM' : 'AM'}`;
      trendDays.push({
        key: `hour-${h}`,
        date: timeStr,
        deliveries: 0,
        completed: 0,
        emptyCollected: 0,
        invoiced: 0,
        collected: 0,
      });
    });

    if (deliveryTasks.length > 0) {
      deliveryTasks.forEach((t: DeliveryTaskRow) => {
        const hour = new Date(t.createdAt).getHours();
        const slot =
          trendDays.find((_, idx) => {
            const nextHour = hours[idx + 1] || 24;
            return hour >= hours[idx] && hour < nextHour;
          }) || trendDays[trendDays.length - 1];
        slot.deliveries += 1;
        if (t.status === 'COMPLETED') slot.completed += 1;
        slot.emptyCollected += (t.items || []).reduce((s, it) => s + (it.emptyCollected || 0), 0);
      });
    } else {
      deliveries.forEach((d: DeliveryRow) => {
        const hour = new Date(d.createdAt).getHours();
        const slot =
          trendDays.find((_, idx) => {
            const nextHour = hours[idx + 1] || 24;
            return hour >= hours[idx] && hour < nextHour;
          }) || trendDays[trendDays.length - 1];

        const amt = Number(d.amount);
        slot.deliveries += 1;
        if (d.status === 'DELIVERED') slot.completed += 1;
        slot.emptyCollected += d.emptyCollected || 0;
        if (invoices.length === 0) {
          slot.invoiced += amt;
          if (d.paymentStatus === 'PAID') slot.collected += amt;
        }
      });
    }

    invoices.forEach((inv: InvoiceRow) => {
      const hour = new Date(inv.createdAt).getHours();
      const slot =
        trendDays.find((_, idx) => {
          const nextHour = hours[idx + 1] || 24;
          return hour >= hours[idx] && hour < nextHour;
        }) || trendDays[trendDays.length - 1];
      slot.invoiced += Number(inv.totalAmount);
      slot.collected += Number(inv.paidAmount);
    });
  } else {
    const startOffset = Math.max(0, dayCount - 1);
    for (let i = startOffset; i >= 0; i--) {
      const d = new Date(finalCursor.getTime() - i * dayMs);
      const key = toIstDateKey(d);
      const dateLabel = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });
      trendDays.push({
        key,
        date: dateLabel,
        deliveries: 0,
        completed: 0,
        emptyCollected: 0,
        invoiced: 0,
        collected: 0,
      });
    }

    if (deliveryTasks.length > 0) {
      deliveryTasks.forEach((t: DeliveryTaskRow) => {
        const key = toIstDateKey(new Date(t.createdAt));
        const slot = trendDays.find((td) => td.key === key);
        if (slot) {
          slot.deliveries += 1;
          if (t.status === 'COMPLETED') slot.completed += 1;
          slot.emptyCollected += (t.items || []).reduce((s, it) => s + (it.emptyCollected || 0), 0);
        }
      });
    } else {
      deliveries.forEach((d: DeliveryRow) => {
        const key = toIstDateKey(new Date(d.createdAt));
        const slot = trendDays.find((t) => t.key === key);
        if (slot) {
          const amt = Number(d.amount);
          slot.deliveries += 1;
          if (d.status === 'DELIVERED') slot.completed += 1;
          slot.emptyCollected += d.emptyCollected || 0;
          if (invoices.length === 0) {
            slot.invoiced += amt;
            if (d.paymentStatus === 'PAID') slot.collected += amt;
          }
        }
      });
    }

    invoices.forEach((inv: InvoiceRow) => {
      const key = toIstDateKey(new Date(inv.createdAt));
      const slot = trendDays.find((t) => t.key === key);
      if (slot) {
        slot.invoiced += Number(inv.totalAmount);
        slot.collected += Number(inv.paidAmount);
      }
    });
  }

  let peakDeliveryDay = { date: trendDays[trendDays.length - 1]?.date || 'Today', deliveries: 0, completionRate: 100 };
  let maxDeliveriesCount = -1;
  trendDays.forEach((td) => {
    if (td.deliveries > maxDeliveriesCount) {
      maxDeliveriesCount = td.deliveries;
      peakDeliveryDay = {
        date: td.date,
        deliveries: td.deliveries,
        completionRate: td.deliveries > 0 ? Number(((td.completed / td.deliveries) * 100).toFixed(1)) : 100,
      };
    }
  });

  let peakRevenueDay = { date: trendDays[trendDays.length - 1]?.date || 'Today', amount: 0 };
  let maxRevenueAmount = -1;
  trendDays.forEach((td) => {
    const rev = td.collected > 0 ? td.collected : td.invoiced;
    if (rev > maxRevenueAmount) {
      maxRevenueAmount = rev;
      peakRevenueDay = {
        date: td.date,
        amount: rev,
      };
    }
  });

  const realReceivables = dateFilter
    ? totalBalanceDue
    : totalBalanceDue > 0
      ? totalBalanceDue
      : totalCustomerReceivables;

  // Combined Operational Activity Feed with database-level cross-domain pagination
  const activitiesResult = await OperationalActivityService.getPaginatedActivities({
    page: 1,
    limit: 5,
    period: periodLabel,
    startDate: from || undefined,
    endDate: to || undefined,
    branch: branchParam || undefined,
  });

  return successResponse({
    period: periodLabel,
    tab: tabParam,
    dateRange: {
      from,
      to,
      periodLabel,
    },
    aggregations: {
      deliveryProductAgg,
      paymentMethodAgg,
      expensesByCategoryAgg,
      invoicesByStatusAgg,
    },
    overall: {
      activities: activitiesResult,
      recentTransactions: activitiesResult.items,
      metrics: {
        totalCustomers,
        totalDeliveries,
        completedDeliveries,
        pendingDeliveries,
        cancelledDeliveries,
        totalInvoicedAmount,
        totalPaidAmount,
        totalBalanceDue: realReceivables,
        totalReceivables: realReceivables,
        totalApprovedExpenses,
        fulfillmentRate,
        emptyCollectionRate,
      },
      deliveryTrend: {
        points: trendDays.map((td) => ({
          date: td.date,
          deliveries: td.deliveries,
          completed: td.completed,
          emptyCollected: td.emptyCollected,
        })),
        peakDay: peakDeliveryDay,
        fulfillmentRate,
        emptyCollectionRate,
      },
      revenueTrend: {
        points: trendDays.map((td) => ({
          date: td.date,
          invoiced: td.invoiced,
          collected: td.collected,
        })),
        peakDay: peakRevenueDay,
        totalInvoiced: totalInvoicedAmount,
        totalCollected: totalPaidAmount,
        receivables: realReceivables,
      },
      cylinderSpecDeliveryMap,
      paymentSplit: {
        cash: cashCollected,
        upi: upiCollected,
        bank: bankCollected,
        total: cashCollected + upiCollected + bankCollected,
      },
    },
    customerReports: {
      metrics: {
        totalCustomers,
        totalSecurityDeposits,
        totalReceivables: realReceivables,
        commercialCount: customers.filter((c: CustomerRow) => (c.type || c.customerType || '').toLowerCase().includes('com')).length,
        domesticCount: customers.filter((c: CustomerRow) => (c.type || c.customerType || '').toLowerCase().includes('dom')).length,
      },
      topRevenueCustomers,
      topOverdueCustomers,
      customersList: formattedCustomers,
    },
    deliveryReports: {
      metrics: {
        totalDeliveries,
        completedDeliveries,
        pendingDeliveries,
        cancelledDeliveries,
        fulfillmentRate,
        emptyCollectionRate,
        totalFilledDelivered,
        totalEmptyCollected,
      },
      cylinderSpecDeliveryMap,
      recentDeliveries:
        deliveryTasks.length > 0
          ? deliveryTasks.slice(0, 500).map((t: DeliveryTaskRow) => ({
              id: t.id,
              date: new Date(t.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
              customerName: t.customer?.name || 'Customer',
              customerCode: t.customer?.customerCode || 'CUS-001',
              cylinderType:
                t.items?.map((it) => `${it.filledDelivered}x ${it.product?.label || it.product?.code || 'Cylinder'}`).join(', ') ||
                'LPG Cylinder',
              quantity: (t.items || []).reduce((s, it) => s + (it.filledDelivered || 0), 0),
              emptyCollected: (t.items || []).reduce((s, it) => s + (it.emptyCollected || 0), 0),
              amount: Number(t.invoice?.totalAmount ?? (t.items || []).reduce((s, it) => s + Number(it.totalPrice || 0), 0)),
              paymentMethod: t.invoice?.payments?.[0]?.paymentMethod || 'CASH',
              paymentStatus: t.invoice?.paymentStatus || (t.status === 'COMPLETED' ? 'PAID' : 'PENDING'),
              status: t.status === 'COMPLETED' ? 'DELIVERED' : t.status,
            }))
          : deliveries.slice(0, 500).map((d: DeliveryRow) => ({
              id: d.id,
              date: new Date(d.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
              customerName: d.customer?.name || 'Customer',
              customerCode: d.customer?.customerCode || 'CUS-001',
              cylinderType: d.cylinderType,
              quantity: d.quantity,
              emptyCollected: d.emptyCollected || 0,
              amount: Number(d.amount),
              paymentMethod: d.paymentMethod,
              paymentStatus: d.paymentStatus,
              status: d.status,
            })),
    },
    invoiceReports: {
      metrics: {
        totalInvoicedAmount,
        totalPaidAmount,
        totalBalanceDue: realReceivables,
        totalGstEstimate,
        invoicesCount: invoices.length || deliveries.length,
      },
      paymentSplit: {
        cash: cashCollected,
        upi: upiCollected,
        bank: bankCollected,
        total: cashCollected + upiCollected + bankCollected,
      },
      agingSummary,
      invoicesList: invoices.slice(0, 500).map((inv: InvoiceRow) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        date: new Date(inv.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        customerName: inv.customer?.name || 'Customer',
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        balanceDue: Number(inv.balanceDue),
        status: inv.paymentStatus,
      })),
    },
    inventoryReports: {
      metrics: {
        totalDepotFilled,
        totalDepotEmpty,
        totalDepotDamaged,
        totalCylindersInCirculation:
          totalDepotFilled +
          totalDepotEmpty +
          totalDepotDamaged +
          totalVehicleCylinders +
          totalCustomerHolding,
      },
      inventoryBySpec,
      depots: depotInventory.map((inv: InventoryRow) => ({
        id: inv.id,
        depotName: inv.depot?.name || 'Madurai Central Hub',
        productCode: inv.product?.code || '19kg Commercial',
        productLabel: inv.product?.label || '19 KG Commercial LPG',
        filled: inv.filledCount,
        empty: inv.emptyCount,
        damaged: inv.damagedCount,
      })),
    },
    partnerReports: {
      metrics: {
        totalPartners: deliveryPartners.length,
        activePartners: deliveryPartners.filter((p: PartnerRow) => p.status === 'ACTIVE' || p.status === 'ON_DUTY').length,
        totalHandoversVerified: dailySettlements.filter((s: SettlementRow) => s.status === 'VERIFIED').length,
        discrepanciesFlagged: partnerPerformance.filter((p) => p.shortage > 0).length,
      },
      partnerPerformance,
    },
    expensesReports: {
      metrics: {
        totalApproved: totalApprovedExpenses,
        totalPending: totalPendingExpenses,
        totalRejected: totalRejectedExpenses,
        totalClaims: expenseClaims.length,
      },
      categories: expenseCategories,
      claims: expenseClaims.slice(0, 500).map((exp: ExpenseRow) => ({
        id: exp.id,
        claimNumber: exp.claimNumber,
        date: new Date(exp.claimDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        partnerName: exp.partner?.name || 'Assigned Driver',
        vehicleReg: exp.vehicle?.regNumber || 'Van TN 58 AX 4821',
        category: exp.categoryLabel || exp.category,
        amount: Number(exp.amount),
        status: exp.status,
      })),
    },
  });
});
