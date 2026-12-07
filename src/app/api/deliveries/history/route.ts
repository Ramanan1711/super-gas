import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse } from '@/lib/api-response';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const search = req.nextUrl.searchParams.get('search')?.toLowerCase().trim() || '';
  const filter = req.nextUrl.searchParams.get('filter') || 'Today';
  const customerId = req.nextUrl.searchParams.get('customerId')?.trim() || '';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const whereClause: any = { status: 'COMPLETED' };
  if (customerId) {
    whereClause.customerId = customerId;
  } else if (filter && filter !== 'All') {
    const now = new Date();
    const istDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
    const startOfToday = new Date(new Date(istDateStr).getTime() - 5.5 * 60 * 60 * 1000);
    if (filter === 'Today') {
      whereClause.deliveredAt = { gte: startOfToday };
    } else if (filter === 'Yesterday') {
      const startOfYesterday = new Date(startOfToday);
      startOfYesterday.setDate(startOfYesterday.getDate() - 1);
      whereClause.deliveredAt = { gte: startOfYesterday, lt: startOfToday };
    } else if (filter === 'Last 7 Days') {
      const sevenDaysAgo = new Date(startOfToday);
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      whereClause.deliveredAt = { gte: sevenDaysAgo };
    } else if (filter === 'Last 30 Days') {
      const thirtyDaysAgo = new Date(startOfToday);
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      whereClause.deliveredAt = { gte: thirtyDaysAgo };
    } else if (filter === 'This Month') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      whereClause.deliveredAt = { gte: startOfMonth };
    }
  }
  if (auth.user.role === 'DELIVERY_PARTNER') {
    const partner = await getPartnerForUser(auth.user.id);
    if (!partner) {
      return successResponse({
        summary: { totalDeliveries: 0, totalCylindersGiven: 0, totalEmptyReturned: 0 },
        records: [],
        filter,
      });
    }
    whereClause.trip = { partnerId: partner.id };
  }

  // Fetch completed tasks and invoices
  const tasks = await prisma.deliveryTask.findMany({
    where: whereClause,
    include: {
      customer: true,
      items: {
        include: {
          product: true,
        },
      },
      invoice: {
        include: {
          payments: true,
        },
      },
      trip: {
        include: {
          partner: true,
        },
      },
    },
    orderBy: { deliveredAt: 'desc' },
  });

  // Calculate totals
  let totalCylindersGiven = 0;
  let totalEmptyReturned = 0;

  tasks.forEach((t: { items: Array<{ filledDelivered: number; emptyCollected: number }> }) => {
    t.items.forEach((item: { filledDelivered: number; emptyCollected: number }) => {
      totalCylindersGiven += item.filledDelivered;
      totalEmptyReturned += item.emptyCollected;
    });
  });

  // Format into screen record structure
  const formattedRecords = tasks.map((t) => {
    const inv = t.invoice;
    const invNumber = inv?.invoiceNumber || `INV-${t.id.slice(-6)}`;
    const totalFilled = t.items.reduce((s: number, i: { filledDelivered: number }) => s + i.filledDelivered, 0);
    const totalEmpty = t.items.reduce((s: number, i: { emptyCollected: number }) => s + i.emptyCollected, 0);
    const breakdown = t.items.map((i: { filledDelivered: number; product: { label: string } }) => `${i.filledDelivered}x ${i.product.label.split(' ')[0]}`).join(', ');

    const payment = inv?.payments?.[0];
    const isShortage = totalEmpty < totalFilled;

    return {
      id: t.id,
      invoiceNumber: invNumber,
      timestamp: t.deliveredAt ? t.deliveredAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'Today',
      customerName: t.customer.name,
      customerCode: t.customer.customerCode || 'CUS-00000',
      customerPhone: t.customer.phone,
      status: 'Completed',
      filledDeliveredCount: totalFilled,
      filledBreakdown: `${breakdown} Cylinders`,
      categoriesCount: t.items.length,
      emptyCollectedText: isShortage
        ? `${totalEmpty} Collected`
        : `${totalEmpty} Cylinders (Zero balance)`,
      emptyType: isShortage ? 'shortage' : 'zero-balance',
      billType: inv?.paymentStatus === 'PAID'
        ? (payment?.paymentMethod === 'CASH' ? 'Counter Receipt' : 'Settled Bill')
        : (inv?.paymentStatus === 'PARTIALLY_PAID' ? 'Invoice Balance' : 'Pending Invoice'),
      amount: Number(inv?.totalAmount || 0),
      paymentStatus: inv?.paymentStatus === 'PAID'
        ? 'Paid'
        : (inv?.paymentStatus === 'PARTIALLY_PAID' ? 'Partially Paid' : 'Unpaid'),
      settlementMethod: payment?.notes || (payment?.paymentMethod === 'UPI_QR' ? 'UPI / QR Settlement' : 'Cash on Counter'),
      paidAmount: Number(inv?.paidAmount || 0),
      dueAmount: Number(inv?.balanceDue || 0),
      subtotal: Number(inv?.subtotal || inv?.totalAmount || 0),
      taxAmount: Number(inv?.taxAmount || 0),
      deliveredAtIso: t.deliveredAt ? t.deliveredAt.toISOString() : t.createdAt.toISOString(),
      partnerName: t.trip?.partner?.name || 'Delivery Partner',
      partnerCode: t.trip?.partner?.partnerCode || 'DP',
      items: t.items.map((i) => ({
        label: i.product.label,
        filledDelivered: i.filledDelivered,
        emptyCollected: i.emptyCollected,
        unitPrice: Number(i.unitPrice),
        totalPrice: Number(i.totalPrice),
      })),
      payments: (inv?.payments || []).map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        paymentMethod: p.paymentMethod,
        referenceNumber: p.referenceNumber || undefined,
        transactionDate: p.transactionDate.toISOString(),
        notes: p.notes || undefined,
      })),
      creditPeriod: inv?.creditDueDate ? '15-Day Net Period' : undefined,
    };
  });

  // Filter if search query passed
  const filtered = formattedRecords.filter((r: { customerName: string; customerCode: string; invoiceNumber: string; customerPhone: string }) => {
    if (!search) return true;
    return (
      r.customerName.toLowerCase().includes(search) ||
      r.customerCode.toLowerCase().includes(search) ||
      r.invoiceNumber.toLowerCase().includes(search) ||
      r.customerPhone.includes(search)
    );
  });

  const customerOutstandingBalance = customerId
    ? await prisma.customer
        .findUnique({
          where: { id: customerId },
          select: { currentBalance: true },
        })
        .then((c) => Math.max(0, Number(c?.currentBalance || 0)))
        .catch(() => 0)
    : undefined;

  return successResponse({
    metrics: {
      totalDeliveries: tasks.length,
      cylindersGiven: totalCylindersGiven,
      emptyReturned: totalEmptyReturned,
      filterPeriod: filter,
    },
    ...(customerOutstandingBalance !== undefined ? { customerOutstandingBalance } : {}),
    records: filtered,
  });
});
