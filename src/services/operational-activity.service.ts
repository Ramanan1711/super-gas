import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { resolveBranchDepot, buildBranchCustomerWhere } from '@/lib/branch';

type DecimalLike = Prisma.Decimal | number;

export interface OperationalActivityItem {
  id: string;
  dateTime: string;
  activityType: 'delivery' | 'payment' | 'invoice' | 'expense' | 'handover';
  activityLabel: string;
  referenceId: string;
  entityName: string;
  entitySubtitle: string;
  amountVolume: string;
  amountGreen?: boolean;
  amountHighlight?: boolean;
  status: string;
  statusType: 'completed' | 'verified' | 'partial' | 'approved' | 'discrepancy';
  createdAt: string;
}

export interface GetActivitiesParams {
  page?: number;
  limit?: number;
  activityType?: string;
  search?: string;
  period?: string;
  startDate?: string;
  endDate?: string;
  from?: string;
  to?: string;
  branch?: string;
}

export interface PaginatedActivitiesResult {
  items: OperationalActivityItem[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

interface DeliveryItemType {
  id: string;
  createdAt: Date;
  status: string;
  amount: DecimalLike;
  quantity: number;
  cylinderType: string;
  paymentMethod: string;
  customer: { name: string; customerCode: string | null } | null;
}

interface InvoiceItemType {
  id: string;
  createdAt: Date;
  invoiceNumber: string;
  totalAmount: DecimalLike;
  balanceDue: DecimalLike;
  paymentStatus: string;
  customer: { name: string; customerCode: string | null } | null;
}

interface LedgerItemType {
  id: string;
  createdAt: Date;
  referenceNumber: string | null;
  runningBalance: DecimalLike;
  credit: DecimalLike;
  debit: DecimalLike;
  notes: string | null;
  customer: { name: string; customerCode: string | null } | null;
}

interface ExpenseItemType {
  id: string;
  createdAt: Date;
  claimDate: Date;
  claimNumber: string;
  amount: DecimalLike;
  category: string;
  categoryLabel: string | null;
  status: string;
  partner: { name: string; partnerCode: string } | null;
  vehicle: { regNumber: string } | null;
}

interface HandoverItemType {
  id: string;
  createdAt: Date;
  handoverTime: Date;
  handoverCode: string;
  amount: DecimalLike;
  partner: { name: string; partnerCode: string } | null;
  settlement: { shortfallAmount: DecimalLike } | null;
}

function formatActivityDateTime(d: Date): string {
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const timeStr = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (isToday) {
    return `Today, ${timeStr}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    return `Yesterday, ${timeStr}`;
  }

  const dateStr = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });

  return `${dateStr}, ${timeStr}`;
}

export class OperationalActivityService {
  static async getPaginatedActivities(
    params: GetActivitiesParams
  ): Promise<PaginatedActivitiesResult> {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(params.limit) || 5));
    const offset = (page - 1) * limit;
    const filter = (params.activityType || 'all').toLowerCase();
    const search = (params.search || '').trim();

    const startInput = params.startDate || params.from;
    const endInput = params.endDate || params.to;

    let dateFilter: { gte?: Date; lte?: Date } | undefined = undefined;
    if (startInput || endInput) {
      dateFilter = {};
      if (startInput) {
        const d = new Date(startInput);
        if (!isNaN(d.getTime())) dateFilter.gte = d;
      }
      if (endInput) {
        const d = new Date(endInput);
        if (!isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          dateFilter.lte = d;
        }
      }
    } else if (params.period) {
      const now = new Date();
      const norm = params.period.toLowerCase();
      if (norm.includes('today')) {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        dateFilter = { gte: start, lte: end };
      } else if (norm.includes('7') || norm.includes('week')) {
        const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        dateFilter = { gte: start, lte: now };
      } else if (norm.includes('prev') || norm.includes('last_month') || norm.includes('oct')) {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
        dateFilter = { gte: start, lte: end };
      } else if (norm.includes('q3')) {
        const start = new Date(now.getFullYear(), 6, 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), 8, 30, 23, 59, 59, 999);
        dateFilter = { gte: start, lte: end };
      } else if (norm.includes('q4') || norm.includes('quarter')) {
        const start = new Date(now.getFullYear(), 9, 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
        dateFilter = { gte: start, lte: end };
      } else if (norm.includes('month')) {
        const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        dateFilter = { gte: start, lte: end };
      }
    }

    try {
      const selectedDepot = await resolveBranchDepot(params.branch);
      const customerBranchFilter = selectedDepot
        ? { customer: buildBranchCustomerWhere(selectedDepot) }
        : {};
      const partnerBranchFilter = selectedDepot
        ? { partner: { depotId: selectedDepot.id } }
        : {};

      // 1. Specific domain pagination with database-level skip/take
      if (filter === 'delivery') {
        const legacyWhere = {
          ...customerBranchFilter,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(search
            ? {
                OR: [
                  { cylinderType: { contains: search, mode: 'insensitive' as const } },
                  { customer: { name: { contains: search, mode: 'insensitive' as const } } },
                  { customer: { customerCode: { contains: search, mode: 'insensitive' as const } } },
                  { id: { contains: search, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        };
        const taskWhere = {
          ...customerBranchFilter,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(search
            ? {
                OR: [
                  { customer: { name: { contains: search, mode: 'insensitive' as const } } },
                  { customer: { customerCode: { contains: search, mode: 'insensitive' as const } } },
                  { id: { contains: search, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        };

        const [tasks, taskCount, deliveries, legacyCount] = await Promise.all([
          prisma.deliveryTask.findMany({
            where: taskWhere,
            include: {
              customer: true,
              items: { include: { product: { select: { label: true, code: true } } } },
              invoice: { include: { payments: { select: { paymentMethod: true } } } },
            },
            orderBy: { createdAt: 'desc' },
            take: offset + limit,
          }),
          prisma.deliveryTask.count({ where: taskWhere }),
          prisma.delivery.findMany({
            where: legacyWhere,
            include: { customer: true },
            orderBy: { createdAt: 'desc' },
            take: offset + limit,
          }),
          prisma.delivery.count({ where: legacyWhere }),
        ]);

        const taskItems: OperationalActivityItem[] = tasks.map((t) => {
          const itemSummary =
            t.items.map((it) => `${it.filledDelivered}x ${it.product?.label || it.product?.code || 'Cylinder'}`).join(', ') ||
            'LPG Cylinder';
          const amt = Number(
            t.invoice?.totalAmount ?? t.items.reduce((s, it) => s + Number(it.totalPrice || 0), 0)
          );
          const payMethod = t.invoice?.payments?.[0]?.paymentMethod || 'CASH';
          return {
            id: t.id,
            dateTime: formatActivityDateTime(new Date(t.createdAt)),
            activityType: 'delivery',
            activityLabel: 'Cylinder Delivery',
            referenceId: t.invoice?.invoiceNumber || `DEL-${t.id.slice(-6).toUpperCase()}`,
            entityName: `${t.customer?.name || 'Customer'} (${t.customer?.customerCode || 'CUS-001'})`,
            entitySubtitle: `Payment: ${payMethod} • Refill: ${itemSummary}`,
            amountVolume: `${itemSummary} (₹${amt.toLocaleString('en-IN')})`,
            status: t.status === 'COMPLETED' ? 'Completed' : t.status,
            statusType: t.status === 'COMPLETED' ? 'completed' : 'partial',
            createdAt: t.createdAt.toISOString(),
          };
        });

        const legacyItems: OperationalActivityItem[] = (deliveries as DeliveryItemType[]).map((d: DeliveryItemType) => ({
          id: d.id,
          dateTime: formatActivityDateTime(new Date(d.createdAt)),
          activityType: 'delivery',
          activityLabel: 'Cylinder Delivery',
          referenceId: `DEL-${d.id.slice(-6).toUpperCase()}`,
          entityName: `${d.customer?.name || 'Customer'} (${d.customer?.customerCode || 'CUS-001'})`,
          entitySubtitle: `Payment: ${d.paymentMethod} • Refill: ${d.cylinderType}`,
          amountVolume: `${d.quantity}x ${d.cylinderType} (₹${Number(d.amount).toLocaleString('en-IN')})`,
          status: d.status === 'DELIVERED' ? 'Completed' : d.status,
          statusType: d.status === 'DELIVERED' ? 'completed' : 'partial',
          createdAt: d.createdAt.toISOString(),
        }));

        const merged = [...taskItems, ...legacyItems]
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(offset, offset + limit);
        const totalCount = taskCount + legacyCount;

        return {
          items: merged,
          totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit) || 1,
        };
      }

      if (filter === 'invoice') {
        const where = {
          ...customerBranchFilter,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(search
            ? {
                OR: [
                  { invoiceNumber: { contains: search, mode: 'insensitive' as const } },
                  { customer: { name: { contains: search, mode: 'insensitive' as const } } },
                  { customer: { customerCode: { contains: search, mode: 'insensitive' as const } } },
                ],
              }
            : {}),
        };

        const [invoices, totalCount] = await Promise.all([
          prisma.invoice.findMany({
            where,
            include: { customer: true },
            orderBy: { createdAt: 'desc' },
            skip: offset,
            take: limit,
          }),
          prisma.invoice.count({ where }),
        ]);

        const items: OperationalActivityItem[] = (invoices as InvoiceItemType[]).map((inv: InvoiceItemType) => ({
          id: inv.id,
          dateTime: formatActivityDateTime(new Date(inv.createdAt)),
          activityType: 'invoice',
          activityLabel: 'Invoice Generated',
          referenceId: inv.invoiceNumber,
          entityName: `${inv.customer?.name || 'Customer'} (${inv.customer?.customerCode || 'CUS-001'})`,
          entitySubtitle: `Due: ₹${Number(inv.balanceDue).toLocaleString('en-IN')} • Status: ${inv.paymentStatus}`,
          amountVolume: `₹${Number(inv.totalAmount).toLocaleString('en-IN')}`,
          status:
            inv.paymentStatus === 'PAID'
              ? 'Fully Paid'
              : inv.paymentStatus === 'PARTIALLY_PAID'
              ? 'Partially Paid'
              : 'Unpaid',
          statusType: inv.paymentStatus === 'PAID' ? 'completed' : 'partial',
          createdAt: inv.createdAt.toISOString(),
        }));

        return {
          items,
          totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit) || 1,
        };
      }

      if (filter === 'payment') {
        const where = {
          type: 'PAYMENT' as const,
          ...customerBranchFilter,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(search
            ? {
                OR: [
                  { referenceNumber: { contains: search, mode: 'insensitive' as const } },
                  { customer: { name: { contains: search, mode: 'insensitive' as const } } },
                  { notes: { contains: search, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        };

        const [ledgerEntries, totalCount] = await Promise.all([
          prisma.customerLedgerEntry.findMany({
            where,
            include: { customer: true },
            orderBy: { createdAt: 'desc' },
            skip: offset,
            take: limit,
          }),
          prisma.customerLedgerEntry.count({ where }),
        ]);

        const items: OperationalActivityItem[] = (ledgerEntries as LedgerItemType[]).map((l: LedgerItemType) => ({
          id: l.id,
          dateTime: formatActivityDateTime(new Date(l.createdAt)),
          activityType: 'payment',
          activityLabel: 'Customer Payment',
          referenceId: l.referenceNumber || `PAY-${l.id.slice(-6).toUpperCase()}`,
          entityName: `${l.customer?.name || 'Customer'} (${l.customer?.customerCode || 'CUS-001'})`,
          entitySubtitle: `Running Bal: ₹${Number(l.runningBalance).toLocaleString('en-IN')}${l.notes ? ' • ' + l.notes : ''}`,
          amountVolume: `₹${(Number(l.credit) > 0 ? Number(l.credit) : Number(l.debit)).toLocaleString('en-IN')}`,
          amountGreen: true,
          status: 'Verified (FIFO)',
          statusType: 'verified',
          createdAt: l.createdAt.toISOString(),
        }));

        return {
          items,
          totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit) || 1,
        };
      }

      if (filter === 'expense') {
        const where = {
          ...partnerBranchFilter,
          ...(dateFilter ? { claimDate: dateFilter } : {}),
          ...(search
            ? {
                OR: [
                  { claimNumber: { contains: search, mode: 'insensitive' as const } },
                  { description: { contains: search, mode: 'insensitive' as const } },
                  { partner: { name: { contains: search, mode: 'insensitive' as const } } },
                ],
              }
            : {}),
        };

        const [expenses, totalCount] = await Promise.all([
          prisma.expenseClaim.findMany({
            where,
            include: { partner: true, vehicle: true },
            orderBy: { claimDate: 'desc' },
            skip: offset,
            take: limit,
          }),
          prisma.expenseClaim.count({ where }),
        ]);

        const items: OperationalActivityItem[] = (expenses as ExpenseItemType[]).map((exp: ExpenseItemType) => ({
          id: exp.id,
          dateTime: formatActivityDateTime(new Date(exp.claimDate || exp.createdAt)),
          activityType: 'expense',
          activityLabel: 'Expense Claim',
          referenceId: exp.claimNumber,
          entityName: `${exp.partner?.name || 'Driver'} (${exp.partner?.partnerCode || 'DP-001'})`,
          entitySubtitle: `${exp.vehicle ? exp.vehicle.regNumber + ' • ' : ''}${exp.categoryLabel || exp.category}`,
          amountVolume: `₹${Number(exp.amount).toLocaleString('en-IN')}`,
          status:
            exp.status === 'APPROVED'
              ? 'Approved'
              : exp.status === 'PENDING'
              ? 'Pending Approval'
              : 'Rejected',
          statusType:
            exp.status === 'APPROVED'
              ? 'approved'
              : exp.status === 'PENDING'
              ? 'partial'
              : 'discrepancy',
          createdAt: exp.createdAt.toISOString(),
        }));

        return {
          items,
          totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit) || 1,
        };
      }

      if (filter === 'handover') {
        const where = {
          ...partnerBranchFilter,
          ...(dateFilter ? { handoverTime: dateFilter } : {}),
          ...(search
            ? {
                OR: [
                  { handoverCode: { contains: search, mode: 'insensitive' as const } },
                  { partner: { name: { contains: search, mode: 'insensitive' as const } } },
                ],
              }
            : {}),
        };

        const [handovers, totalCount] = await Promise.all([
          prisma.cashHandoverEvent.findMany({
            where,
            include: { partner: true, settlement: true },
            orderBy: { handoverTime: 'desc' },
            skip: offset,
            take: limit,
          }),
          prisma.cashHandoverEvent.count({ where }),
        ]);

        const items: OperationalActivityItem[] = (handovers as HandoverItemType[]).map((h: HandoverItemType) => {
          const shortage = Number(h.settlement?.shortfallAmount || 0);
          return {
            id: h.id,
            dateTime: formatActivityDateTime(new Date(h.handoverTime || h.createdAt)),
            activityType: 'handover',
            activityLabel: 'Depot Cash Handover',
            referenceId: h.handoverCode,
            entityName: `${h.partner?.name || 'Partner'} (${h.partner?.partnerCode || 'DP-001'})`,
            entitySubtitle: shortage > 0 ? `Shortage: ₹${shortage.toLocaleString('en-IN')}` : 'Full Handover Verified',
            amountVolume: `₹${Number(h.amount).toLocaleString('en-IN')}`,
            amountHighlight: shortage > 0,
            status: shortage > 0 ? 'Discrepancy Flagged' : 'Verified',
            statusType: shortage > 0 ? 'discrepancy' : 'verified',
            createdAt: h.createdAt.toISOString(),
          };
        });

        return {
          items,
          totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit) || 1,
        };
      }

      // 2. Cross-domain Unified Query ('all') with database-level fetch & pagination
      const fetchDepth = offset + limit;

      const unifiedDeliveryWhere = {
        ...customerBranchFilter,
        ...(dateFilter ? { createdAt: dateFilter } : {}),
        ...(search
          ? {
              OR: [
                { cylinderType: { contains: search, mode: 'insensitive' as const } },
                { customer: { name: { contains: search, mode: 'insensitive' as const } } },
                { customer: { customerCode: { contains: search, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      };

      const unifiedDeliveryCountWhere = unifiedDeliveryWhere;

      const unifiedInvoiceWhere = {
        ...customerBranchFilter,
        ...(dateFilter ? { createdAt: dateFilter } : {}),
        ...(search
          ? {
              OR: [
                { invoiceNumber: { contains: search, mode: 'insensitive' as const } },
                { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      };

      const unifiedLedgerWhere = {
        type: 'PAYMENT' as const,
        ...customerBranchFilter,
        ...(dateFilter ? { createdAt: dateFilter } : {}),
        ...(search
          ? {
              OR: [
                { referenceNumber: { contains: search, mode: 'insensitive' as const } },
                { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      };

      const unifiedExpenseWhere = {
        ...partnerBranchFilter,
        ...(dateFilter ? { claimDate: dateFilter } : {}),
        ...(search
          ? {
              OR: [
                { claimNumber: { contains: search, mode: 'insensitive' as const } },
                { description: { contains: search, mode: 'insensitive' as const } },
                { partner: { name: { contains: search, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      };

      const unifiedHandoverWhere = {
        ...partnerBranchFilter,
        ...(dateFilter ? { handoverTime: dateFilter } : {}),
        ...(search
          ? {
              OR: [
                { handoverCode: { contains: search, mode: 'insensitive' as const } },
                { partner: { name: { contains: search, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      };

      const unifiedTaskWhere = {
        ...customerBranchFilter,
        ...(dateFilter ? { createdAt: dateFilter } : {}),
        ...(search
          ? {
              OR: [
                { customer: { name: { contains: search, mode: 'insensitive' as const } } },
                { customer: { customerCode: { contains: search, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      };

      const [
        tasks,
        taskCount,
        deliveries,
        deliveryCount,
        invoices,
        invoiceCount,
        ledgerEntries,
        ledgerCount,
        expenses,
        expenseCount,
        handovers,
        handoverCount,
      ] = await Promise.all([
        prisma.deliveryTask.findMany({
          where: unifiedTaskWhere,
          include: {
            customer: true,
            items: { include: { product: { select: { label: true, code: true } } } },
            invoice: { include: { payments: { select: { paymentMethod: true } } } },
          },
          orderBy: { createdAt: 'desc' },
          take: fetchDepth,
        }),
        prisma.deliveryTask.count({
          where: unifiedTaskWhere,
        }),
        prisma.delivery.findMany({
          where: unifiedDeliveryWhere,
          include: { customer: true },
          orderBy: { createdAt: 'desc' },
          take: fetchDepth,
        }),
        prisma.delivery.count({
          where: unifiedDeliveryCountWhere,
        }),

        prisma.invoice.findMany({
          where: unifiedInvoiceWhere,
          include: { customer: true },
          orderBy: { createdAt: 'desc' },
          take: fetchDepth,
        }),
        prisma.invoice.count({
          where: unifiedInvoiceWhere,
        }),

        prisma.customerLedgerEntry.findMany({
          where: unifiedLedgerWhere,
          include: { customer: true },
          orderBy: { createdAt: 'desc' },
          take: fetchDepth,
        }),
        prisma.customerLedgerEntry.count({
          where: unifiedLedgerWhere,
        }),

        prisma.expenseClaim.findMany({
          where: unifiedExpenseWhere,
          include: { partner: true, vehicle: true },
          orderBy: { claimDate: 'desc' },
          take: fetchDepth,
        }),
        prisma.expenseClaim.count({
          where: unifiedExpenseWhere,
        }),

        prisma.cashHandoverEvent.findMany({
          where: unifiedHandoverWhere,
          include: { partner: true, settlement: true },
          orderBy: { handoverTime: 'desc' },
          take: fetchDepth,
        }),
        prisma.cashHandoverEvent.count({
          where: unifiedHandoverWhere,
        }),
      ]);

      const unified: OperationalActivityItem[] = [
        ...tasks.map((t) => {
          const itemSummary =
            t.items.map((it) => `${it.filledDelivered}x ${it.product?.label || it.product?.code || 'Cylinder'}`).join(', ') ||
            'LPG Cylinder';
          const amt = Number(
            t.invoice?.totalAmount ?? t.items.reduce((s, it) => s + Number(it.totalPrice || 0), 0)
          );
          const payMethod = t.invoice?.payments?.[0]?.paymentMethod || 'CASH';
          return {
            id: t.id,
            dateTime: formatActivityDateTime(new Date(t.createdAt)),
            activityType: 'delivery' as const,
            activityLabel: 'Cylinder Delivery',
            referenceId: t.invoice?.invoiceNumber || `DEL-${t.id.slice(-6).toUpperCase()}`,
            entityName: `${t.customer?.name || 'Customer'} (${t.customer?.customerCode || 'CUS-001'})`,
            entitySubtitle: `Payment: ${payMethod} • Refill: ${itemSummary}`,
            amountVolume: `${itemSummary} (₹${amt.toLocaleString('en-IN')})`,
            status: t.status === 'COMPLETED' ? 'Completed' : t.status,
            statusType: t.status === 'COMPLETED' ? ('completed' as const) : ('partial' as const),
            createdAt: t.createdAt.toISOString(),
          };
        }),
        ...(deliveries as DeliveryItemType[]).map((d: DeliveryItemType) => ({
          id: d.id,
          dateTime: formatActivityDateTime(new Date(d.createdAt)),
          activityType: 'delivery' as const,
          activityLabel: 'Cylinder Delivery',
          referenceId: `DEL-${d.id.slice(-6).toUpperCase()}`,
          entityName: `${d.customer?.name || 'Customer'} (${d.customer?.customerCode || 'CUS-001'})`,
          entitySubtitle: `Payment: ${d.paymentMethod} • Refill: ${d.cylinderType}`,
          amountVolume: `${d.quantity}x ${d.cylinderType} (₹${Number(d.amount).toLocaleString('en-IN')})`,
          status: d.status === 'DELIVERED' ? 'Completed' : d.status,
          statusType: d.status === 'DELIVERED' ? ('completed' as const) : ('partial' as const),
          createdAt: d.createdAt.toISOString(),
        })),
        ...(invoices as InvoiceItemType[]).map((inv: InvoiceItemType) => ({
          id: inv.id,
          dateTime: formatActivityDateTime(new Date(inv.createdAt)),
          activityType: 'invoice' as const,
          activityLabel: 'Invoice Generated',
          referenceId: inv.invoiceNumber,
          entityName: `${inv.customer?.name || 'Customer'} (${inv.customer?.customerCode || 'CUS-001'})`,
          entitySubtitle: `Due: ₹${Number(inv.balanceDue).toLocaleString('en-IN')} • Status: ${inv.paymentStatus}`,
          amountVolume: `₹${Number(inv.totalAmount).toLocaleString('en-IN')}`,
          status:
            inv.paymentStatus === 'PAID'
              ? 'Fully Paid'
              : inv.paymentStatus === 'PARTIALLY_PAID'
              ? 'Partially Paid'
              : 'Unpaid',
          statusType: inv.paymentStatus === 'PAID' ? ('completed' as const) : ('partial' as const),
          createdAt: inv.createdAt.toISOString(),
        })),
        ...(ledgerEntries as LedgerItemType[]).map((l: LedgerItemType) => ({
          id: l.id,
          dateTime: formatActivityDateTime(new Date(l.createdAt)),
          activityType: 'payment' as const,
          activityLabel: 'Customer Payment',
          referenceId: l.referenceNumber || `PAY-${l.id.slice(-6).toUpperCase()}`,
          entityName: `${l.customer?.name || 'Customer'} (${l.customer?.customerCode || 'CUS-001'})`,
          entitySubtitle: `Running Bal: ₹${Number(l.runningBalance).toLocaleString('en-IN')}${l.notes ? ' • ' + l.notes : ''}`,
          amountVolume: `₹${(Number(l.credit) > 0 ? Number(l.credit) : Number(l.debit)).toLocaleString('en-IN')}`,
          amountGreen: true,
          status: 'Verified (FIFO)',
          statusType: 'verified' as const,
          createdAt: l.createdAt.toISOString(),
        })),
        ...(expenses as ExpenseItemType[]).map((exp: ExpenseItemType) => ({
          id: exp.id,
          dateTime: formatActivityDateTime(new Date(exp.claimDate || exp.createdAt)),
          activityType: 'expense' as const,
          activityLabel: 'Expense Claim',
          referenceId: exp.claimNumber,
          entityName: `${exp.partner?.name || 'Driver'} (${exp.partner?.partnerCode || 'DP-001'})`,
          entitySubtitle: `${exp.vehicle ? exp.vehicle.regNumber + ' • ' : ''}${exp.categoryLabel || exp.category}`,
          amountVolume: `₹${Number(exp.amount).toLocaleString('en-IN')}`,
          status:
            exp.status === 'APPROVED'
              ? 'Approved'
              : exp.status === 'PENDING'
              ? 'Pending Approval'
              : 'Rejected',
          statusType:
            exp.status === 'APPROVED'
              ? ('approved' as const)
              : exp.status === 'PENDING'
              ? ('partial' as const)
              : ('discrepancy' as const),
          createdAt: exp.createdAt.toISOString(),
        })),
        ...(handovers as HandoverItemType[]).map((h: HandoverItemType) => {
          const shortage = Number(h.settlement?.shortfallAmount || 0);
          return {
            id: h.id,
            dateTime: formatActivityDateTime(new Date(h.handoverTime || h.createdAt)),
            activityType: 'handover' as const,
            activityLabel: 'Depot Cash Handover',
            referenceId: h.handoverCode,
            entityName: `${h.partner?.name || 'Partner'} (${h.partner?.partnerCode || 'DP-001'})`,
            entitySubtitle: shortage > 0 ? `Shortage: ₹${shortage.toLocaleString('en-IN')}` : 'Full Handover Verified',
            amountVolume: `₹${Number(h.amount).toLocaleString('en-IN')}`,
            amountHighlight: shortage > 0,
            status: shortage > 0 ? 'Discrepancy Flagged' : 'Verified',
            statusType: shortage > 0 ? ('discrepancy' as const) : ('verified' as const),
            createdAt: h.createdAt.toISOString(),
          };
        }),
      ];

      // Sort by creation time descending
      unified.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const totalCount =
        taskCount + deliveryCount + invoiceCount + ledgerCount + expenseCount + handoverCount;

      // Slice the requested window
      const paginatedItems = unified.slice(offset, offset + limit);

      return {
        items: paginatedItems,
        totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
      };
    } catch (error) {
      console.warn('Error fetching paginated operational activities:', error);
      return {
        items: [],
        totalCount: 0,
        page,
        limit,
        totalPages: 1,
      };
    }
  }
}
