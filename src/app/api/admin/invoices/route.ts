import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse, errorResponse } from '@/lib/api-response';
import { getAgencySettings, getDefaultCylinderPrice, getGstPercentForCustomerType } from '@/lib/agency-settings';
import { resolveBranchDepot, buildBranchCustomerWhere } from '@/lib/branch';
import { Prisma, PaymentStatus, PaymentMethod } from '@prisma/client';

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const search = req.nextUrl.searchParams.get('search')?.trim().toLowerCase();
  const status = req.nextUrl.searchParams.get('status')?.trim().toUpperCase();
  const branchParam = req.nextUrl.searchParams.get('branch');
  const selectedDepot = await resolveBranchDepot(branchParam);

  const whereClause: Prisma.InvoiceWhereInput = {};
  if (status && status !== 'ALL' && Object.values(PaymentStatus).includes(status as PaymentStatus)) {
    whereClause.paymentStatus = status as PaymentStatus;
  }
  if (selectedDepot) {
    whereClause.OR = [
      { task: { trip: { partner: { depotId: selectedDepot.id } } } },
      { customer: buildBranchCustomerWhere(selectedDepot) },
    ];
  }
  if (search) {
    const searchFilter: Prisma.InvoiceWhereInput = {
      OR: [
        { invoiceNumber: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { phone: { contains: search, mode: 'insensitive' } } },
      ],
    };
    whereClause.AND = [searchFilter];
  }

  const settings = await getAgencySettings();

  const [invoices, payments, customersWithLedger, verifiedSettlements] = await Promise.all([
    prisma.invoice.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: true,
        task: {
          include: {
            trip: {
              include: {
                partner: true,
                vehicle: true,
              },
            },
            items: {
              include: {
                product: true,
              },
            },
          },
        },
        payments: true,
      },
    }),
    prisma.paymentTransaction.findMany({
      where: selectedDepot
        ? {
            OR: [
              { partner: { depotId: selectedDepot.id } },
              { customer: buildBranchCustomerWhere(selectedDepot) },
            ],
          }
        : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: true,
        partner: true,
        invoice: true,
      },
    }),
    prisma.customer.findMany({
      where: selectedDepot ? buildBranchCustomerWhere(selectedDepot) : undefined,
      include: {
        ledgerEntries: {
          orderBy: { createdAt: 'desc' },
        },
        invoices: true,
        deliveryTasks: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          include: {
            trip: {
              include: {
                partner: true,
                vehicle: true,
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.dailySettlement.findMany({
      where: { status: 'VERIFIED' },
      select: { partnerId: true, businessDate: true },
    }).catch(() => []),
  ]);

  const verifiedSettlementKeys = new Set<string>(
    (verifiedSettlements || []).map(
      (s: { partnerId: string; businessDate: Date }) =>
        `${s.partnerId}:${new Date(s.businessDate).toISOString().slice(0, 10)}`
    )
  );

  let totalInvoiced = 0;
  let totalPaid = 0;
  let totalBalanceDue = 0;

  type InvoiceWithRelations = (typeof invoices)[number];
  type TaskItemWithProduct = NonNullable<NonNullable<InvoiceWithRelations['task']>['items']>[number];
  type PaymentRecordItem = InvoiceWithRelations['payments'][number];
  type PaymentWithRelations = (typeof payments)[number];
  type CustomerWithLedger = (typeof customersWithLedger)[number];
  type LedgerEntryItem = CustomerWithLedger['ledgerEntries'][number];
  type CustomerInvoiceItem = CustomerWithLedger['invoices'][number];

  const formattedInvoices = invoices.map((inv: InvoiceWithRelations) => {
    totalInvoiced += Number(inv.totalAmount);
    totalPaid += Number(inv.paidAmount);
    totalBalanceDue += Number(inv.balanceDue);

    const partnerName = inv.task?.trip?.partner?.name || 'Depot Admin';
    const partnerCode = inv.task?.trip?.partner?.partnerCode || 'ADMIN';
    const vehicleReg = inv.task?.trip?.vehicle?.regNumber || '—';

    const itemsSummary = inv.task?.items?.length
      ? inv.task.items.map((it: TaskItemWithProduct) => `${it.filledDelivered}x ${it.product?.code || '19kg'}`)
      : ['Manual / Ad-hoc Invoice'];

    const formattedDate = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(inv.createdAt));

    const formattedTime = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(inv.createdAt));

    const statusMap: Record<string, 'Paid' | 'Partially Paid' | 'Unpaid'> = {
      PAID: 'Paid',
      PARTIALLY_PAID: 'Partially Paid',
      PARTIAL: 'Partially Paid',
      UNPAID: 'Unpaid',
      OVERDUE: 'Unpaid',
    };

    const custType = (inv.customer.customerType || inv.customer.type || '').toUpperCase();
    const categoryLabel =
      custType === 'INDUSTRIAL'
        ? 'Industrial'
        : custType === 'COMMERCIAL'
        ? 'Commercial'
        : 'Domestic';

    return {
      id: inv.id,
      invoiceNo: inv.invoiceNumber,
      date: formattedDate,
      time: formattedTime,
      customerName: inv.customer.name,
      customerCode: inv.customer.customerCode || 'CUS-001',
      category: categoryLabel,
      deliveryPartnerName: partnerName,
      deliveryPartnerCode: partnerCode,
      vehicle: vehicleReg,
      cylinders: itemsSummary,
      invoiceAmount: Number(inv.totalAmount),
      subtotal: Number(inv.subtotal),
      taxAmount: Number(inv.taxAmount),
      paidAmount: Number(inv.paidAmount),
      balanceDue: Number(inv.balanceDue),
      status: statusMap[inv.paymentStatus] || 'Unpaid',
      phone: inv.customer.phone,
      address: inv.customer.address,
      emptyCollected:
        inv.task?.items?.reduce((sum: number, it: TaskItemWithProduct) => sum + (it.emptyCollected || 0), 0) || 0,
      payments: inv.payments.map((p: PaymentRecordItem) => ({
        id: p.id,
        reference: p.referenceNumber,
        amount: Number(p.amount),
        method: p.paymentMethod,
        status: p.paymentStatus,
        date: p.createdAt,
      })),
    };
  });

  const formattedPayments = payments.map((p: PaymentWithRelations) => {
    const formattedDate = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(p.createdAt));

    const formattedTime = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(p.createdAt));

    const partnerLabel = p.partner
      ? `${p.partner.partnerCode} ${p.partner.name}`
      : 'Depot Admin Counter';

    const methodMap: Record<string, string> = {
      CASH: 'Cash',
      UPI_QR: 'UPI',
      UPI: 'UPI',
      BANK_TRANSFER: 'Bank Transfer',
      CREDIT_TERMS: 'Credit Terms',
    };
    const displayMethod = methodMap[String(p.paymentMethod).toUpperCase()] || 'Cash';

    let allocatedAmount = Number(p.amount);
    let advanceAmount = 0;
    let relatedInvoicesText = p.invoice ? p.invoice.invoiceNumber : 'Direct Payment';
    let cleanNote = p.notes || 'Automated FIFO settlement from collection entry.';
    let fifoSteps = [
      {
        title: 'Direct Invoice Allocation',
        invoiceNo: p.invoice ? p.invoice.invoiceNumber : 'Account Balance Clearance',
        amount: Number(p.amount),
        statusBadge: 'Paid',
        note: cleanNote,
      },
    ];

    const fifoMatch = p.notes?.match(/\[FIFO:(\{.*\})\]/);
    if (fifoMatch) {
      try {
        const parsed = JSON.parse(fifoMatch[1]) as {
          allocated?: Array<{ invoiceNumber: string; amount: number }>;
          advance?: number;
        };
        cleanNote = (p.notes || '').replace(/\s*\|?\s*\[FIFO:\{.*\}\]/, '').trim() || cleanNote;
        const allocList = Array.isArray(parsed.allocated) ? parsed.allocated : [];
        const adv = Number(parsed.advance || 0);
        if (allocList.length > 0 || adv > 0) {
          allocatedAmount = allocList.reduce((sum, item) => sum + Number(item.amount || 0), 0);
          advanceAmount = adv;
          relatedInvoicesText =
            allocList.length > 0
              ? allocList.map((a) => a.invoiceNumber).join(', ')
              : 'Customer Advance';
          fifoSteps = [
            ...allocList.map((a, idx) => ({
              title: idx === 0 ? 'Oldest Invoice Allocation' : `FIFO Invoice #${idx + 1}`,
              invoiceNo: a.invoiceNumber,
              amount: Number(a.amount || 0),
              statusBadge: 'Paid',
              note: cleanNote,
            })),
            ...(adv > 0
              ? [
                  {
                    title: 'Unallocated Advance Surplus',
                    invoiceNo: 'Customer Credit Balance',
                    amount: adv,
                    statusBadge: 'Advance',
                    note: 'Credited to customer ledger for future invoices.',
                  },
                ]
              : []),
          ];
        }
      } catch {
        // ignore malformed FIFO metadata tag
      }
    }

    const istPayDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date(p.createdAt));
    const isCashVerified =
      p.paymentMethod !== 'CASH' ||
      !p.partnerId ||
      verifiedSettlementKeys.has(`${p.partnerId}:${istPayDate}`);

    return {
      id: p.id,
      paymentRef: p.referenceNumber || `PAY-${p.id.slice(-6).toUpperCase()}`,
      date: formattedDate,
      time: formattedTime,
      customerName: p.customer.name,
      customerCode: p.customer.customerCode || 'CUS-001',
      relatedInvoicesText,
      deliveryPartner: partnerLabel,
      receivedAmount: Number(p.amount),
      method: displayMethod,
      allocatedAmount,
      advanceAmount,
      verification: isCashVerified ? 'Verified' : 'Pending Verif.',
      phone: p.customer.phone,
      route: p.customer.address || 'Madurai Route Beat',
      cashDepotVerified: isCashVerified,
      fifoSteps,
      auditTrail: [
        p.partner
          ? `Collection: Registered via Driver Terminal #SG-${p.partner.partnerCode}.`
          : 'Collection: Recorded directly at Depot Admin Counter.',
        'Allocation: Cleared against outstanding balance in database.',
        p.paymentMethod !== 'CASH' || !p.partnerId
          ? p.paymentMethod === 'CASH'
            ? 'Depot Counter: Direct Cash Verified.'
            : 'Electronic UPI Auto-Confirmed.'
          : 'Depot Audit: Handover verification pending.',
      ],
    };
  });

  const formattedLedgers = customersWithLedger.map((c: CustomerWithLedger) => {
    let totalDebit = 0;
    let totalCredit = 0;
    const history = c.ledgerEntries.map((le: LedgerEntryItem) => {
      const debitVal = Number(le.debit);
      const creditVal = Number(le.credit);
      totalDebit += debitVal;
      totalCredit += creditVal;
      const dateFormatted = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date(le.createdAt));

      return {
        id: le.id,
        date: dateFormatted,
        dateTime: le.createdAt.toISOString(),
        refNo: le.referenceNumber,
        reference: le.referenceNumber,
        desc: le.notes || (le.type === 'INVOICE' ? 'LPG Cylinder Delivery' : 'Payment Received'),
        description: le.notes || (le.type === 'INVOICE' ? 'LPG Cylinder Delivery' : 'Payment Received'),
        type: le.type === 'INVOICE' ? ('Invoice' as const) : ('Payment' as const),
        debit: debitVal > 0 ? debitVal : null,
        credit: creditVal > 0 ? creditVal : null,
        runningBalance: Number(le.runningBalance),
      };
    });

    const outstanding = Math.max(0, totalDebit - totalCredit);
    const advance = Math.max(0, totalCredit - totalDebit);

    const assignedPartnerObj = c.deliveryTasks?.[0]?.trip?.partner;
    const assignedVehicleObj = c.deliveryTasks?.[0]?.trip?.vehicle;

    let partnerName = 'Unassigned';
    let partnerCode: string | undefined = undefined;

    if (assignedPartnerObj) {
      partnerName = assignedPartnerObj.name;
      partnerCode = assignedPartnerObj.partnerCode;
    } else if (c.route && c.route.includes('·')) {
      const parts = c.route.split('·');
      partnerName = parts[0].trim();
      partnerCode = parts[1].trim();
    } else if (c.route) {
      partnerName = c.route;
    }

    const partnerLabel = partnerCode ? `${partnerCode} ${partnerName}` : partnerName;
    const vehicleText = assignedVehicleObj?.regNumber || (partnerCode ? `${partnerCode} Delivery Vehicle` : undefined);

    const paidInvoicesCount = c.invoices?.filter((inv: CustomerInvoiceItem) => inv.paymentStatus === 'PAID').length || 0;
    const pendingInvoicesCount = c.invoices?.filter((inv: CustomerInvoiceItem) => inv.paymentStatus !== 'PAID').length || 0;

    let ledgerStatus: 'Outstanding' | 'Advance Available' | 'Settled' | 'Inactive' = 'Settled';
    if (outstanding > 0) {
      ledgerStatus = 'Outstanding';
    } else if (advance > 0) {
      ledgerStatus = 'Advance Available';
    }

    return {
      id: c.id,
      name: c.name,
      customerName: c.name,
      customerCode: c.customerCode || 'CUS-001',
      phone: c.phone,
      address: c.address || '',
      route: c.address || 'Madurai Route',
      category:
        (c.customerType || c.type || '').toUpperCase() === 'INDUSTRIAL'
          ? 'Industrial Client'
          : (c.customerType || c.type || '').toUpperCase() === 'COMMERCIAL'
          ? 'Commercial Client'
          : 'Domestic Consumer',
      assignedPartner: partnerName,
      assignedPartnerCode: partnerCode,
      assignedPartnerLabel: partnerLabel,
      partnerVehicle: vehicleText,
      totalInvoiced: totalDebit,
      totalPurchases: totalDebit,
      paymentsReceived: totalCredit,
      totalPaid: totalCredit,
      totalAmountPaid: totalCredit,
      outstandingBalance: outstanding,
      availableAdvance: advance,
      paidInvoicesCount,
      pendingInvoicesCount,
      status: ledgerStatus,
      creditLimit: Number(c.creditLimit) || settings.commercialPricing.defaultCreditLimit,
      transactions: history.length > 0 ? history : [
        {
          id: `hist-${c.id}`,
          date: 'Live Record',
          dateTime: new Date().toISOString(),
          refNo: c.customerCode || 'CUS-001',
          reference: c.customerCode || 'CUS-001',
          desc: 'Current Balance Clearance',
          description: 'Current Balance Clearance',
          type: 'Payment' as const,
          debit: null,
          credit: totalCredit > 0 ? totalCredit : null,
          runningBalance: outstanding,
        },
      ],
      history: history.length > 0 ? history : [
        {
          id: `hist-${c.id}`,
          date: 'Live Record',
          refNo: c.customerCode || 'CUS-001',
          desc: 'Current Balance Clearance',
          type: 'Payment' as const,
          debit: 0,
          credit: totalCredit,
          runningBalance: outstanding,
        },
      ],
    };
  });

  return successResponse({
    metrics: {
      totalInvoiced,
      totalPaid,
      totalBalanceDue,
      count: formattedInvoices.length,
    },
    agency: settings.agency,
    invoices: formattedInvoices,
    payments: formattedPayments,
    customerLedgers: formattedLedgers,
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '').toUpperCase();

  // Helper to find customer by id, code, or name
  const resolveCustomer = async (input: string, tx: Prisma.TransactionClient) => {
    if (!input) return null;
    const trimmed = input.trim();

    // 1. Try by ID
    let customer = await tx.customer.findUnique({ where: { id: trimmed } });
    if (customer) return customer;

    // 2. Try by customerCode directly
    customer = await tx.customer.findUnique({ where: { customerCode: trimmed } });
    if (customer) return customer;

    // 3. Extract CUS-XXXXX pattern from string (e.g. "Mohammed Ali (CUS-00125)")
    const codeMatch = trimmed.match(/CUS-\d+/i);
    if (codeMatch) {
      customer = await tx.customer.findFirst({
        where: { customerCode: { equals: codeMatch[0], mode: 'insensitive' } },
      });
      if (customer) return customer;
    }

    // 4. Try by name
    const cleanName = trimmed.replace(/\(CUS-.*?\)/gi, '').trim();
    if (cleanName) {
      customer = await tx.customer.findFirst({
        where: {
          OR: [
            { name: { contains: cleanName, mode: 'insensitive' } },
            { businessName: { contains: cleanName, mode: 'insensitive' } },
          ],
        },
      });
      if (customer) return customer;
    }

    // 5. Do not fall back to an arbitrary customer on lookup miss
    return null;
  };

  // Case 1: RECORD_PAYMENT (Offline Payment with FIFO Allocation)
  if (action === 'RECORD_PAYMENT') {
    const customerInput = body.customerId || body.customer || body.customerName;
    const rawAmount = String(body.amount || '').replace(/,/g, '').trim();
    const amount = parseFloat(rawAmount);

    if (isNaN(amount) || amount <= 0) {
      return errorResponse('Valid positive payment amount is required', 'BAD_REQUEST', 400);
    }

    let paymentMethod: PaymentMethod = PaymentMethod.CASH;
    const rawMode = String(body.paymentMode || body.paymentMethod || '').toUpperCase();
    if (rawMode.includes('UPI') || rawMode.includes('QR')) {
      paymentMethod = PaymentMethod.UPI_QR;
    } else if (rawMode.includes('BANK') || rawMode.includes('NEFT') || rawMode.includes('TRANSFER')) {
      paymentMethod = PaymentMethod.BANK_TRANSFER;
    } else if (rawMode.includes('CREDIT')) {
      paymentMethod = PaymentMethod.CREDIT_TERMS;
    } else {
      paymentMethod = PaymentMethod.CASH;
    }

    const refNumber =
      body.referenceNumber ||
      body.paymentRef ||
      `PAY-${Math.floor(100000 + Math.random() * 900000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const customer = await resolveCustomer(customerInput, tx);
      if (!customer) {
        return null;
      }

      // Fetch unpaid or partially paid invoices in FIFO order (oldest first)
      const unpaidInvoices = await tx.invoice.findMany({
        where: {
          customerId: customer.id,
          paymentStatus: { in: [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID] },
        },
        orderBy: { createdAt: 'asc' },
      });

      let remainingPayment = amount;
      const allocatedInvoices: Array<{
        invoiceId: string;
        invoiceNumber: string;
        allocatedAmount: number;
        newBalanceDue: number;
      }> = [];

      for (const inv of unpaidInvoices) {
        if (remainingPayment <= 0) break;
        const invBalanceDue = Number(inv.balanceDue);
        const invTotalAmount = Number(inv.totalAmount);
        const invPaidAmount = Number(inv.paidAmount);
        const due = invBalanceDue > 0 ? invBalanceDue : Math.max(0, invTotalAmount - invPaidAmount);
        if (due <= 0) continue;

        const payForThis = Math.min(due, remainingPayment);
        const newPaid = Math.round((invPaidAmount + payForThis) * 100) / 100;
        const newBalance = Math.max(0, Math.round((invTotalAmount - newPaid) * 100) / 100);
        const newStatus = newBalance === 0 ? PaymentStatus.PAID : PaymentStatus.PARTIALLY_PAID;

        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            paidAmount: newPaid,
            balanceDue: newBalance,
            paymentStatus: newStatus,
          },
        });

        allocatedInvoices.push({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          allocatedAmount: payForThis,
          newBalanceDue: newBalance,
        });

        remainingPayment = Math.round((remainingPayment - payForThis) * 100) / 100;
      }

      // Create PaymentTransaction
      const baseNote =
        body.notes ||
        `Admin offline payment (FIFO: ${allocatedInvoices.length} bills updated, unallocated surplus: ₹${remainingPayment})`;
      const fifoMeta =
        allocatedInvoices.length > 1 || remainingPayment > 0
          ? ` | [FIFO:${JSON.stringify({
              allocated: allocatedInvoices.map((a) => ({
                invoiceNumber: a.invoiceNumber,
                amount: a.allocatedAmount,
              })),
              advance: Math.round(remainingPayment * 100) / 100,
            })}]`
          : '';
      const paymentTx = await tx.paymentTransaction.create({
        data: {
          customerId: customer.id,
          invoiceId: allocatedInvoices.length > 0 ? allocatedInvoices[0].invoiceId : null,
          amount,
          paymentMethod,
          paymentStatus: PaymentStatus.PAID,
          referenceNumber: refNumber,
          notes: `${baseNote}${fifoMeta}`,
        },
      });

      // Update customer ledger
      const prevBalance = Number(customer.currentBalance || 0);
      const newCustomerBalance = Math.round((prevBalance - amount) * 100) / 100;

      await tx.customerLedgerEntry.create({
        data: {
          customerId: customer.id,
          type: 'PAYMENT',
          referenceNumber: refNumber,
          debit: 0,
          credit: amount,
          runningBalance: newCustomerBalance,
          notes: `Payment recorded via ${paymentMethod} (${allocatedInvoices.length} invoices cleared/settled)`,
        },
      });

      // Update customer outstanding currentBalance atomically
      await tx.customer.update({
        where: { id: customer.id },
        data: { currentBalance: { decrement: amount } },
      });

      return {
        customer,
        paymentTx,
        allocatedInvoices,
        remainingPayment,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!result) {
      return errorResponse('Customer not found for payment recording', 'NOT_FOUND', 404);
    }

    return successResponse(
      {
        payment: result.paymentTx,
        allocatedInvoices: result.allocatedInvoices,
        unallocatedAmount: result.remainingPayment,
        customerName: result.customer.name,
      },
      201
    );
  }

  // Case 2: CREATE_INVOICE (Ad-hoc Invoice Generation)
  const createInvoiceSchema = z.object({
    customerId: z.string().min(1).optional(),
    customer: z.string().min(1).optional(),
    customerName: z.string().min(1).optional(),
    cylinderType: z.string().min(1).default('19kg Commercial'),
    quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').default(1),
    rate: z.coerce.number().min(0, 'Rate cannot be negative').optional(),
    taxAmount: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : v),
      z.coerce.number().min(0, 'Tax amount cannot be negative').optional()
    ),
  });

  const validatedInvoice = createInvoiceSchema.parse(body);
  const settings = await getAgencySettings();
  const customerInput =
    validatedInvoice.customerId || validatedInvoice.customer || validatedInvoice.customerName;
  if (!customerInput) {
    return errorResponse('Customer is required to create an invoice', 'BAD_REQUEST', 400);
  }
  const cylinderType = validatedInvoice.cylinderType;
  const quantity = validatedInvoice.quantity;
  const rate =
    validatedInvoice.rate !== undefined && validatedInvoice.rate >= 0
      ? validatedInvoice.rate
      : getDefaultCylinderPrice(cylinderType, settings.commercialPricing);
  const subtotal = Math.round(quantity * rate * 100) / 100;

  const result = await prisma.$transaction(async (tx) => {
    const customer = await resolveCustomer(customerInput, tx);
    if (!customer) {
      return null;
    }

    const gstPercent = getGstPercentForCustomerType(customer.customerType, settings.commercialPricing);
    const taxAmount =
      validatedInvoice.taxAmount !== undefined
        ? validatedInvoice.taxAmount
        : Math.round(subtotal * (gstPercent / 100) * 100) / 100;
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

    // Generate unique invoice number
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let invoiceNumber = `INV-${todayStr}-${Math.floor(100 + Math.random() * 900)}`;
    let collision = await tx.invoice.findUnique({ where: { invoiceNumber } });
    while (collision) {
      invoiceNumber = `INV-${todayStr}-${Math.floor(100 + Math.random() * 900)}`;
      collision = await tx.invoice.findUnique({ where: { invoiceNumber } });
    }

    const prevBalance = Number(customer.currentBalance || 0);
    const newBalance = prevBalance + totalAmount;

    // Create Invoice
    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber,
        customerId: customer.id,
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount: 0,
        balanceDue: totalAmount,
        paymentStatus: PaymentStatus.UNPAID,
      },
    });

    // Create CustomerLedgerEntry
    await tx.customerLedgerEntry.create({
      data: {
        customerId: customer.id,
        type: 'INVOICE',
        referenceNumber: invoice.invoiceNumber,
        debit: totalAmount,
        credit: 0,
        runningBalance: newBalance,
        notes: `${quantity}x ${cylinderType} ad-hoc invoice generated by admin`,
      },
    });

    // Update customer currentBalance
    await tx.customer.update({
      where: { id: customer.id },
      data: { currentBalance: newBalance },
    });

    return {
      customer,
      invoice,
    };
  });

  if (!result) {
    return errorResponse('Customer not found for invoice creation', 'NOT_FOUND', 404);
  }

  return successResponse(
    {
      invoice: result.invoice,
      agency: settings.agency,
      customerName: result.customer.name,
      message: `Invoice ${result.invoice.invoiceNumber} created successfully`,
    },
    201
  );
});
