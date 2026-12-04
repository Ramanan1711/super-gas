'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import AdminSidebar from '@/components/AdminSidebar';
import AdminProfileBranchMenu from '@/components/AdminProfileBranchMenu';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { useAdminPermissions } from '@/hooks/useAdminPermissions';
import { paginateItems, getVisiblePageNumbers } from '@/lib/pagination';
import { downloadCsv, printVoucherHtml } from '@/lib/export-utils';
import {
  Bell,
  Download,
  CreditCard,
  Receipt,
  Clock,
  Wallet,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Search,
  Filter,
  Calendar,
  Eye,
  Printer,
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Zap,
  Sparkles,
  X,
  Plus,
  Truck,
  Phone,
  MapPin,
  FileText,
  FileDown,
  History,
  BookOpen,
  Hourglass,
  Check,
  QrCode,
  Banknote,
  ShieldCheck,
  RefreshCw,
  MoreVertical,
  Info,
  ArrowLeft,
  ClipboardList,
  GitBranch,
} from 'lucide-react';

export interface InvoiceRecord {
  id: string;
  invoiceNo: string;
  date: string;
  time: string;
  customerName: string;
  customerCode: string;
  category: 'Domestic' | 'Commercial' | 'Industrial' | 'Bulk Commercial' | 'Small Business';
  deliveryPartnerName: string;
  deliveryPartnerCode: string;
  vehicle: string;
  cylinders: string[];
  invoiceAmount: number;
  subtotal?: number;
  taxAmount?: number;
  paidAmount: number;
  balanceDue: number;
  status: 'Paid' | 'Partially Paid' | 'Unpaid';
  phone?: string;
  address?: string;
  deliveryPass?: string;
  unitRate?: string;
  emptyCollected?: number;
  allocationHistory?: Array<{
    amount: number;
    time: string;
    note: string;
    type: 'settled' | 'pending';
  }>;
}

export interface PaymentRecord {
  id: string;
  paymentRef: string;
  date: string;
  time: string;
  customerName: string;
  customerCode: string;
  relatedInvoicesText: string;
  isSpecialRelated?: boolean;
  deliveryPartner: string;
  receivedAmount: number;
  method: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit Terms';
  allocatedAmount: number;
  advanceAmount: number;
  verification: 'Verified' | 'Pending Verif.' | 'Not Applicable';
  phone?: string;
  route?: string;
  cashDepotVerified?: boolean;
  fifoSteps?: Array<{
    title: string;
    invoiceNo: string;
    amount: number;
    statusBadge: 'Paid' | 'Credited';
    note: string;
    isSurplus?: boolean;
  }>;
  auditTrail?: string[];
}

const detailedInvoicesList: InvoiceRecord[] = [];

export interface CashBreakdownItem {
  paymentRef: string;
  invoiceNo: string;
  customerName: string;
  time: string;
  amount: number;
}

export interface CashReconciliationRecord {
  id: string;
  reconciliationId: string;
  collectionDate: string;
  partnerName: string;
  partnerCode: string;
  partnerInitials: string;
  partnerAvatarBg: string;
  partnerAvatarText: string;
  cashReported: number;
  cashReceived: number | null;
  difference: number | null;
  status: 'Pending Verification' | 'Verified' | 'Discrepancy Found' | 'Under Investigation';
  
  settlementRef: string;
  vehicle: string;
  route: string;
  timestamp: string;
  depot: string;
  invoicesBatchText: string;
  
  breakdown: CashBreakdownItem[];
  totalReportedCash: number;
  
  cashCounted: number;
  shortfall: number;
  discrepancyNotes: string;
  
  cashierName: string;
  investigationSteps: Array<{
    title: string;
    subtitle: string;
    isFlagged?: boolean;
  }>;
  statusBadgeText: string;
}

export interface LedgerTransaction {
  date: string;
  dateTime?: string;
  type: 'Invoice Created' | 'Payment Received' | 'Invoice' | 'Payment' | 'Advance Credit';
  reference: string;
  description: string;
  debit: number | null;
  credit: number | null;
  runningBalance: number;
  note?: string;
  actionText?: string;
}

export interface CustomerLedgerRecord {
  id: string;
  name: string;
  customerName?: string;
  customerCode: string;
  phone: string;
  address?: string;
  partnerVehicle?: string;
  category?: string;
  assignedPartner: string;
  assignedPartnerCode?: string;
  totalInvoiced: number;
  paymentsReceived: number;
  outstandingBalance: number;
  availableAdvance: number;
  totalAmountPaid?: number;
  paidInvoicesCount?: number;
  pendingInvoicesCount?: number;
  status: 'Outstanding' | 'Advance Available' | 'Settled' | 'Inactive';
  transactions: LedgerTransaction[];
}

interface AdminInvoicesPageProps {
  initialTab?: 'Overview' | 'Invoices' | 'Payments' | 'Cash Reconciliation' | 'Customer Ledger';
}

export default function AdminInvoicesPage({
  initialTab = 'Overview',
}: AdminInvoicesPageProps) {
  const { can } = useAdminPermissions();
  const { selectedBranch } = useAdminBranch();
  const [activeTab, setActiveTab] = useState<'Overview' | 'Invoices' | 'Payments' | 'Cash Reconciliation' | 'Customer Ledger'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [partnerFilter, setPartnerFilter] = useState('All Delivery Partners');
  const [customerFilter, setCustomerFilter] = useState('All Customers');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Invoices Tab Table Selection & Inspection
  const [invoicesList, setInvoicesList] = useState<InvoiceRecord[]>(detailedInvoicesList);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [inspectedInvoice, setInspectedInvoice] = useState<InvoiceRecord | null>(null);

  // Payments Tab State
  const [paymentsList, setPaymentsList] = useState<PaymentRecord[]>([]);
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]);
  const [inspectedPayment, setInspectedPayment] = useState<PaymentRecord | null>(null);
  const [paymentSearchQuery, setPaymentSearchQuery] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('All Methods');
  const [paymentPartnerFilter, setPaymentPartnerFilter] = useState('All Delivery Partners');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All Statuses');

  // Cash Reconciliation Tab State
  const [cashReconciliationsList, setCashReconciliationsList] = useState<CashReconciliationRecord[]>([]);
  const [inspectedCashRecord, setInspectedCashRecord] = useState<CashReconciliationRecord | null>(null);
  const [cashSearchQuery, setCashSearchQuery] = useState('');
  const [cashPartnerFilter, setCashPartnerFilter] = useState('All Delivery Partners');
  const [cashStatusFilter, setCashStatusFilter] = useState('All Statuses');
  const [cashCountedInput, setCashCountedInput] = useState('');

  // Pagination state per tab
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [invoicesPage, setInvoicesPage] = useState(1);
  const [cashRecPage, setCashRecPage] = useState(1);
  const [cashRecPageSize, setCashRecPageSize] = useState(10);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);
  const [discrepancyMemoInput, setDiscrepancyMemoInput] = useState('');

  // Customer Ledger Tab State
  const [customerLedgerList, setCustomerLedgerList] = useState<CustomerLedgerRecord[]>([]);
  const [activeCustomerLedgerId, setActiveCustomerLedgerId] = useState<string | null>(null);
  const [individualTxFilter, setIndividualTxFilter] = useState('All Transactions');
  const [individualTxSearch, setIndividualTxSearch] = useState('');
  const [ledgerSearchQuery, setLedgerSearchQuery] = useState('');
  const [ledgerPartnerFilter, setLedgerPartnerFilter] = useState('All Partners');
  const [ledgerBalanceFilter, setLedgerBalanceFilter] = useState('Balance: All');
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState('Active');
  const [selectedLedgerCustomer, setSelectedLedgerCustomer] = useState<CustomerLedgerRecord | null>(null);

  // Modals
  const [showCreateInvoiceModal, setShowCreateInvoiceModal] = useState(false);
  const [showRecordPaymentModal, setShowRecordPaymentModal] = useState(false);
  const [showInvestigateModal, setShowInvestigateModal] = useState(false);
  const [investigatingCashRecord, setInvestigatingCashRecord] = useState<CashReconciliationRecord | null>(null);
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  // Record Payment form
  const [paymentCustomer, setPaymentCustomer] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer'>('Cash');
  const [paymentRef, setPaymentRef] = useState('');

  // Create Invoice form
  const [newCustomer, setNewCustomer] = useState('');
  const [newCylinderType, setNewCylinderType] = useState('19kg Commercial');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newRate, setNewRate] = useState('');

  const [partnerOptions, setPartnerOptions] = useState<Array<{ code: string; name: string }>>([]);

  const reloadInvoicesData = async () => {
    try {
      const branchQuery =
        selectedBranch && selectedBranch !== 'ALL'
          ? `?branch=${encodeURIComponent(selectedBranch)}`
          : '';
      const branchParam =
        selectedBranch && selectedBranch !== 'ALL'
          ? `&branch=${encodeURIComponent(selectedBranch)}`
          : '';
      const [res, driversRes, settleRes] = await Promise.all([
        fetch(`/api/admin/invoices${branchQuery}`),
        fetch(`/api/drivers${branchQuery}`),
        fetch(`/api/settlements/history?partnerCode=ALL${branchParam}`),
      ]);
      const settleJson = await settleRes.json().catch(() => null);
      if (settleJson?.success && Array.isArray(settleJson.data?.settlements)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapped: CashReconciliationRecord[] = settleJson.data.settlements.map((s: any) => ({
          id: s.id,
          reconciliationId: `REC-${s.id.slice(-6).toUpperCase()}`,
          date: s.date,
          partnerName: s.partnerName || 'Assigned Driver',
          partnerCode: s.partnerCode || 'DP-003',
          cashExpected: s.expectedAmount ?? s.cashExpected ?? 0,
          cashReported: s.handedOverAmount ?? s.cashHandedOver ?? 0,
          cashReceived: s.handedOverAmount ?? s.cashHandedOver ?? 0,
          difference: (s.handedOverAmount ?? s.cashHandedOver ?? 0) - (s.expectedAmount ?? s.cashExpected ?? 0),
          status:
            s.rawStatus === 'VERIFIED' || s.status === 'Verified'
              ? ('Verified' as const)
              : s.rawStatus === 'DIFFERENCE_FOUND' || s.status === 'Discrepancy Found'
                ? ('Discrepancy Found' as const)
                : ('Pending Verification' as const),
          settlementRef: `#SET-${s.id.slice(-6).toUpperCase()}`,
          vehicle: s.vehicleReg || 'Assigned Vehicle',
          route: 'Madurai Route Beat',
          timestamp: s.date,
          depot: 'HQ Central Vault',
          invoicesBatchText: `${s.deliveriesCount || 1} Deliveries`,
          breakdown: [],
          totalReportedCash: s.expectedAmount ?? s.cashExpected ?? 0,
          cashCounted: s.handedOverAmount ?? s.cashHandedOver ?? 0,
          shortfall: (s.expectedAmount ?? s.cashExpected ?? 0) - (s.handedOverAmount ?? s.cashHandedOver ?? 0),
          discrepancyNotes: 'Handover record from live delivery cycle.',
          cashierName: 'Admin S. Raman (Staff ID #8841)',
          investigationSteps: [
            {
              title: 'Field Cash Dropped',
              subtitle: `${s.date} • Gate Handover Point`,
            },
          ],
          statusBadgeText:
            s.rawStatus === 'VERIFIED' || s.status === 'Verified'
              ? 'Audit Clearance Passed'
              : s.rawStatus === 'DIFFERENCE_FOUND' || s.status === 'Discrepancy Found'
                ? 'Discrepancy Flagged'
                : 'Pending Verification',
        }));
        setCashReconciliationsList(mapped);
      }
      const driversJson = await driversRes.json().catch(() => null);
      if (driversJson?.success && Array.isArray(driversJson.data?.partners)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setPartnerOptions(driversJson.data.partners.map((p: any) => ({ code: p.code, name: p.name })));
      }
      const json = await res.json();
      if (json?.success && json?.data) {
        if (Array.isArray(json.data.invoices)) {
          setInvoicesList(json.data.invoices);
        }
        if (Array.isArray(json.data.payments)) {
          setPaymentsList(json.data.payments);
        }
        if (Array.isArray(json.data.customerLedgers)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const normalizedLedgers: CustomerLedgerRecord[] = json.data.customerLedgers.map((cl: any) => ({
            id: cl.id,
            name: cl.name || cl.customerName || 'Customer',
            customerCode: cl.customerCode || 'CUS-001',
            phone: cl.phone || '',
            address: cl.address || '',
            partnerVehicle: cl.partnerVehicle,
            category: cl.category || 'Domestic Consumer',
            assignedPartner: cl.assignedPartner || 'Unassigned',
            assignedPartnerCode: cl.assignedPartnerCode,
            totalInvoiced: Number(cl.totalInvoiced ?? cl.totalPurchases ?? 0),
            paymentsReceived: Number(cl.paymentsReceived ?? cl.totalPaid ?? 0),
            outstandingBalance: Number(cl.outstandingBalance ?? 0),
            availableAdvance: Number(cl.availableAdvance ?? 0),
            totalAmountPaid: Number(cl.totalAmountPaid ?? cl.paymentsReceived ?? cl.totalPaid ?? 0),
            paidInvoicesCount: Number(cl.paidInvoicesCount ?? 0),
            pendingInvoicesCount: Number(cl.pendingInvoicesCount ?? 0),
            status: cl.status || (Number(cl.outstandingBalance || 0) > 0 ? 'Outstanding' : 'Settled'),
            transactions: Array.isArray(cl.transactions) ? cl.transactions : (Array.isArray(cl.history) ? cl.history : []),
          }));
          setCustomerLedgerList(normalizedLedgers);
        }
      }
    } catch (err) {
      console.error('Failed to reload live invoices:', err);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const branchQuery =
      selectedBranch && selectedBranch !== 'ALL'
        ? `?branch=${encodeURIComponent(selectedBranch)}`
        : '';
    fetch(`/api/drivers${branchQuery}`)
      .then((res) => res.json())
      .then((driversJson) => {
        if (!isMounted) return;
        if (driversJson?.success && Array.isArray(driversJson.data?.partners)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setPartnerOptions(driversJson.data.partners.map((p: any) => ({ code: p.code, name: p.name })));
        }
      })
      .catch(() => {});

    fetch(`/api/admin/invoices${branchQuery}`)
      .then((res) => res.json())
      .then((json) => {
        if (!isMounted) return;
        if (json?.success && json?.data) {
          if (Array.isArray(json.data.invoices)) {
            setInvoicesList(json.data.invoices);
            setInspectedInvoice(json.data.invoices[0] || null);
            setSelectedInvoiceIds([]);
          }
          if (Array.isArray(json.data.payments)) {
            setPaymentsList(json.data.payments);
            setInspectedPayment(json.data.payments[0] || null);
            setSelectedPaymentIds([]);
          }
          if (Array.isArray(json.data.customerLedgers)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const normalizedLedgers: CustomerLedgerRecord[] = json.data.customerLedgers.map((cl: any) => ({
              id: cl.id,
              name: cl.name || cl.customerName || 'Customer',
              customerCode: cl.customerCode || 'CUS-001',
              phone: cl.phone || '',
              address: cl.address || '',
              partnerVehicle: cl.partnerVehicle,
              category: cl.category || 'Domestic Consumer',
              assignedPartner: cl.assignedPartner || 'Unassigned',
              assignedPartnerCode: cl.assignedPartnerCode,
              totalInvoiced: Number(cl.totalInvoiced ?? cl.totalPurchases ?? 0),
              paymentsReceived: Number(cl.paymentsReceived ?? cl.totalPaid ?? 0),
              outstandingBalance: Number(cl.outstandingBalance ?? 0),
              availableAdvance: Number(cl.availableAdvance ?? 0),
              totalAmountPaid: Number(cl.totalAmountPaid ?? cl.paymentsReceived ?? cl.totalPaid ?? 0),
              paidInvoicesCount: Number(cl.paidInvoicesCount ?? 0),
              pendingInvoicesCount: Number(cl.pendingInvoicesCount ?? 0),
              status: cl.status || (Number(cl.outstandingBalance || 0) > 0 ? 'Outstanding' : 'Settled'),
              transactions: Array.isArray(cl.transactions) ? cl.transactions : (Array.isArray(cl.history) ? cl.history : []),
            }));
            setCustomerLedgerList(normalizedLedgers);
            if (normalizedLedgers.length > 0) {
              const firstCode = normalizedLedgers[0].customerCode || normalizedLedgers[0].id;
              setNewCustomer((prev) => (!prev || prev.includes('(CUS-00125)') ? firstCode : prev));
              setPaymentCustomer((prev) => (!prev || prev.includes('(CUS-00366)') ? firstCode : prev));
            }
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load live invoices:', err);
      });

    fetch(`/api/settlements/history${branchQuery}`)
      .then((res) => res.json())
      .then((json) => {
        if (!isMounted) return;
        const rawList = Array.isArray(json?.data?.settlements)
          ? json.data.settlements
          : Array.isArray(json?.data)
          ? json.data
          : [];
        if (json?.success) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mapped: CashReconciliationRecord[] = rawList.map((s: any) => ({
            id: s.id,
            reconciliationId: `CASH-${s.id.slice(-6).toUpperCase()}`,
            collectionDate: s.date,
            partnerName: s.partnerName || 'Delivery Partner',
            partnerCode: s.partnerCode || '—',
            partnerInitials: (s.partnerName || 'DP').slice(0, 2).toUpperCase(),
            partnerAvatarBg: 'bg-slate-100',
            partnerAvatarText: 'text-slate-700',
            cashReported: s.expectedAmount ?? s.cashExpected ?? 0,
            cashReceived: s.handedOverAmount ?? s.cashHandedOver ?? 0,
            difference: (s.handedOverAmount ?? s.cashHandedOver ?? 0) - (s.expectedAmount ?? s.cashExpected ?? 0),
            status:
              s.rawStatus === 'VERIFIED' || s.status === 'Verified'
                ? ('Verified' as const)
                : s.rawStatus === 'DIFFERENCE_FOUND' || s.status === 'Discrepancy Found'
                  ? ('Discrepancy Found' as const)
                  : ('Pending Verification' as const),
            settlementRef: `#SET-${s.id.slice(-6).toUpperCase()}`,
            vehicle: s.vehicleReg || 'Assigned Vehicle',
            route: 'Madurai Route Beat',
            timestamp: s.date,
            depot: 'HQ Central Vault',
            invoicesBatchText: `${s.deliveriesCount || 1} Deliveries`,
            breakdown: [],
            totalReportedCash: s.expectedAmount ?? s.cashExpected ?? 0,
            cashCounted: s.handedOverAmount ?? s.cashHandedOver ?? 0,
            shortfall: (s.expectedAmount ?? s.cashExpected ?? 0) - (s.handedOverAmount ?? s.cashHandedOver ?? 0),
            discrepancyNotes: 'Handover record from live delivery cycle.',
            cashierName: 'Admin S. Raman (Staff ID #8841)',
            investigationSteps: [
              {
                title: 'Field Cash Dropped',
                subtitle: `${s.date} • Gate Handover Point`,
              },
            ],
            statusBadgeText:
              s.rawStatus === 'VERIFIED' || s.status === 'Verified'
                ? 'Audit Clearance Passed'
                : s.rawStatus === 'DIFFERENCE_FOUND' || s.status === 'Discrepancy Found'
                  ? 'Discrepancy Flagged'
                  : 'Pending Verification',
          }));
          setCashReconciliationsList(mapped);
          setInspectedCashRecord(mapped.length > 0 ? mapped[0] : null);
        }
      })
      .catch((err) => {
        console.error('Failed to load settlements:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedBranch]);

  const currentLedgerCustomer = useMemo(() => {
    if (!activeCustomerLedgerId) return customerLedgerList[0] || null;
    return (
      customerLedgerList.find((c) => c.customerCode === activeCustomerLedgerId) ||
      customerLedgerList[0] ||
      null
    );
  }, [activeCustomerLedgerId, customerLedgerList]);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleVerifyCashRecord = async () => {
    if (!inspectedCashRecord) return;
    const rawCounted = cashCountedInput.replace(/[^0-9.-]/g, '').trim();
    const parsedCounted = rawCounted ? Number(rawCounted) : undefined;
    if (parsedCounted !== undefined && (!Number.isFinite(parsedCounted) || parsedCounted < 0)) {
      triggerToast('Enter a valid non-negative Cash Counted amount.');
      return;
    }
    const hasShortfall =
      inspectedCashRecord.shortfall > 0 ||
      (parsedCounted !== undefined && parsedCounted < inspectedCashRecord.cashReported);
    if (hasShortfall && !discrepancyMemoInput.trim()) {
      triggerToast('Discrepancy notes are required when verifying a shortfall.');
      return;
    }
    try {
      const res = await fetch('/api/settlements/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settlementId: inspectedCashRecord.id,
          cashCounted: parsedCounted,
          auditRemarks: discrepancyMemoInput.trim() || 'Verified by Admin in Cash Reconciliation',
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error?.message || 'Verification failed');
      }

      const updatedCounted = parsedCounted ?? inspectedCashRecord.cashCounted;
      const updatedShortfall = Math.max(0, inspectedCashRecord.totalReportedCash - updatedCounted);
      const updatedDiff = updatedCounted - inspectedCashRecord.totalReportedCash;

      setCashReconciliationsList((prev) =>
        prev.map((r) =>
          r.id === inspectedCashRecord.id
            ? {
                ...r,
                cashCounted: updatedCounted,
                cashReceived: updatedCounted,
                difference: updatedDiff,
                shortfall: updatedShortfall,
                status: 'Verified',
                statusBadgeText: 'Audit Clearance Passed',
              }
            : r
        )
      );
      setInspectedCashRecord((prev) =>
        prev
          ? {
              ...prev,
              cashCounted: updatedCounted,
              cashReceived: updatedCounted,
              difference: updatedDiff,
              shortfall: updatedShortfall,
              status: 'Verified',
              statusBadgeText: 'Audit Clearance Passed',
            }
          : null
      );
      triggerToast(`Vault cash for ${inspectedCashRecord.reconciliationId} signed off & verified!`);
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error verifying settlement');
    }
  };

  const handleFlagCashDiscrepancy = async (
    settlementId: string,
    reconciliationId: string,
    remarks: string
  ) => {
    try {
      const res = await fetch('/api/settlements/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settlementId,
          action: 'FLAG_DISCREPANCY',
          auditRemarks: remarks,
        }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(result?.error?.message || 'Failed to flag discrepancy');
      }

      setCashReconciliationsList((prev) =>
        prev.map((r) =>
          r.id === settlementId
            ? {
                ...r,
                status: 'Discrepancy Found',
                statusBadgeText: 'Discrepancy Flagged',
                discrepancyNotes: remarks,
              }
            : r
        )
      );
      setInspectedCashRecord((prev) =>
        prev && prev.id === settlementId
          ? {
              ...prev,
              status: 'Discrepancy Found',
              statusBadgeText: 'Discrepancy Flagged',
              discrepancyNotes: remarks,
            }
          : prev
      );
      triggerToast(`Discrepancy flagged for ${reconciliationId}`);
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error flagging discrepancy');
    }
  };

  const toggleSelectInvoice = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedInvoiceIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAllInvoices = () => {
    if (selectedInvoiceIds.length === invoicesList.length) {
      setSelectedInvoiceIds([]);
    } else {
      setSelectedInvoiceIds(invoicesList.map((i) => i.id));
    }
  };

  const toggleSelectPayment = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedPaymentIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAllPayments = () => {
    if (selectedPaymentIds.length === paymentsList.length) {
      setSelectedPaymentIds([]);
    } else {
      setSelectedPaymentIds(paymentsList.map((p) => p.id));
    }
  };

  const overviewFifoPreview = useMemo(() => {
    const latestPayment = paymentsList[0];
    if (!latestPayment) return null;
    const customerInvoices = invoicesList
      .filter(
        (inv) =>
          inv.customerCode === latestPayment.customerCode ||
          inv.customerName.toLowerCase() === latestPayment.customerName.toLowerCase()
      )
      .slice(0, 3);
    let remainingPool = latestPayment.receivedAmount;
    const steps = customerInvoices.map((inv, idx) => {
      const billAmount = inv.invoiceAmount || 0;
      const allocated = Math.min(remainingPool, billAmount);
      remainingPool = Math.max(0, remainingPool - allocated);
      const dueAfter = Math.max(0, billAmount - allocated);
      return {
        stepLabel:
          idx === 0
            ? 'STEP 1: OLDEST'
            : idx === 1
              ? 'STEP 2: INTERMEDIATE'
              : 'STEP 3: CURRENT',
        invoiceNo: inv.invoiceNo,
        date: inv.date,
        billAmount,
        allocated,
        remainingPool,
        dueAfter,
        fullyPaid: dueAfter === 0,
      };
    });
    return {
      payment: latestPayment,
      steps,
      excess: remainingPool,
    };
  }, [paymentsList, invoicesList]);

  const invoiceStats = useMemo(() => {
    const invoicesCount = invoicesList.length;
    const totalCylinders = invoicesList.reduce((sum, inv) => sum + (inv.cylinders?.length || 0), 0);

    const totalCollected = paymentsList.reduce((sum, p) => sum + (p.receivedAmount || 0), 0);
    const cashCollected = paymentsList
      .filter((p) => p.method === 'Cash')
      .reduce((sum, p) => sum + (p.receivedAmount || 0), 0);
    const upiCollected = paymentsList
      .filter((p) => p.method === 'UPI' || p.method === 'Bank Transfer')
      .reduce((sum, p) => sum + (p.receivedAmount || 0), 0);

    const cashPct = totalCollected > 0 ? Math.round((cashCollected / totalCollected) * 100) : 0;
    const upiPct = totalCollected > 0 ? 100 - cashPct : 0;

    const outstandingAccounts = customerLedgerList.filter(
      (c) => (c.outstandingBalance || 0) > 0
    );
    const outstandingCount = outstandingAccounts.length;
    const totalOutstanding = outstandingAccounts.reduce(
      (sum, c) => sum + (c.outstandingBalance || 0),
      0
    );

    const advanceAccounts = customerLedgerList.filter(
      (c) => (c.availableAdvance || 0) > 0
    );
    const advanceCount = advanceAccounts.length;
    const totalAdvances = advanceAccounts.reduce(
      (sum, c) => sum + (c.availableAdvance || 0),
      0
    );

    return {
      invoicesCount,
      totalCylinders,
      totalCollected,
      cashCollected,
      upiCollected,
      cashPct,
      upiPct,
      outstandingCount,
      totalOutstanding,
      advanceCount,
      totalAdvances,
    };
  }, [invoicesList, paymentsList, customerLedgerList]);

  const filteredInvoices = useMemo(() => {
    return invoicesList.filter((inv) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          inv.invoiceNo.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerCode.toLowerCase().includes(q) ||
          inv.deliveryPartnerName.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (statusFilter !== 'All' && statusFilter !== 'All Statuses') {
        if (inv.status !== statusFilter) return false;
      }
      if (partnerFilter !== 'All Delivery Partners') {
        if (!inv.deliveryPartnerName.toLowerCase().includes(partnerFilter.toLowerCase())) return false;
      }
      if (customerFilter !== 'All Customers') {
        if (customerFilter === 'Commercial' && !inv.category.includes('Commercial')) return false;
        if (customerFilter === 'Domestic' && inv.category !== 'Domestic') return false;
        if (customerFilter === 'Industrial' && !inv.category.includes('Industrial')) return false;
      }
      return true;
    });
  }, [invoicesList, searchQuery, statusFilter, partnerFilter, customerFilter]);

  const filteredPayments = useMemo(() => {
    return paymentsList.filter((pay) => {
      if (paymentSearchQuery.trim()) {
        const q = paymentSearchQuery.toLowerCase();
        const match =
          pay.paymentRef.toLowerCase().includes(q) ||
          pay.customerName.toLowerCase().includes(q) ||
          pay.customerCode.toLowerCase().includes(q) ||
          pay.relatedInvoicesText.toLowerCase().includes(q) ||
          pay.deliveryPartner.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (paymentMethodFilter !== 'All Methods' && paymentMethodFilter !== 'All Methods (Cash, UPI)') {
        if (pay.method !== paymentMethodFilter) return false;
      }
      if (paymentPartnerFilter !== 'All Delivery Partners') {
        if (!pay.deliveryPartner.toLowerCase().includes(paymentPartnerFilter.toLowerCase())) return false;
      }
      if (paymentStatusFilter !== 'All Statuses' && paymentStatusFilter !== 'All') {
        if (pay.verification !== paymentStatusFilter) return false;
      }
      return true;
    });
  }, [paymentsList, paymentSearchQuery, paymentMethodFilter, paymentPartnerFilter, paymentStatusFilter]);

  const filteredCashReconciliations = useMemo(() => {
    return cashReconciliationsList.filter((item) => {
      if (cashSearchQuery.trim()) {
        const q = cashSearchQuery.toLowerCase();
        const match =
          item.reconciliationId.toLowerCase().includes(q) ||
          item.partnerName.toLowerCase().includes(q) ||
          item.partnerCode.toLowerCase().includes(q) ||
          item.settlementRef.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (cashPartnerFilter !== 'All Delivery Partners') {
        const pLower = cashPartnerFilter.toLowerCase();
        const matchPartner =
          item.partnerName.toLowerCase().includes(pLower) ||
          item.partnerCode.toLowerCase().includes(pLower);
        if (!matchPartner) return false;
      }
      if (cashStatusFilter !== 'All Statuses' && cashStatusFilter !== 'All') {
        if (item.status !== cashStatusFilter) return false;
      }
      return true;
    });
  }, [cashReconciliationsList, cashSearchQuery, cashPartnerFilter, cashStatusFilter]);

  const filteredLedgerCustomers = useMemo(() => {
    return customerLedgerList.filter((item) => {
      if (ledgerSearchQuery.trim()) {
        const q = ledgerSearchQuery.toLowerCase();
        const match =
          item.name.toLowerCase().includes(q) ||
          item.customerCode.toLowerCase().includes(q) ||
          item.phone.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (ledgerPartnerFilter !== 'All Partners') {
        const pLower = ledgerPartnerFilter.toLowerCase();
        const matchPartner =
          item.assignedPartner.toLowerCase().includes(pLower) ||
          (item.assignedPartnerCode && item.assignedPartnerCode.toLowerCase().includes(pLower));
        if (!matchPartner) return false;
      }
      if (ledgerBalanceFilter === 'Has Balance (> ₹0)' || ledgerBalanceFilter === 'Outstanding Only') {
        if (item.outstandingBalance <= 0) return false;
      } else if (ledgerBalanceFilter === 'Settled (₹0)' || ledgerBalanceFilter === 'Settled Only') {
        if (item.outstandingBalance !== 0 || item.availableAdvance > 0) return false;
      } else if (ledgerBalanceFilter === 'Advance Available (< ₹0)' || ledgerBalanceFilter === 'Advance Available Only') {
        if (item.availableAdvance <= 0) return false;
      }
      if (ledgerStatusFilter === 'Active') {
        if (item.status === 'Inactive') return false;
      } else if (ledgerStatusFilter !== 'All Statuses' && ledgerStatusFilter !== 'All') {
        if (item.status !== ledgerStatusFilter) return false;
      }
      return true;
    });
  }, [customerLedgerList, ledgerSearchQuery, ledgerPartnerFilter, ledgerBalanceFilter, ledgerStatusFilter]);

  const handleCreateInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmittingModal(true);
      const res = await fetch('/api/admin/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_INVOICE',
          customerId: newCustomer,
          cylinderType: newCylinderType,
          quantity: parseInt(newQuantity, 10) || 1,
          rate: parseFloat(newRate) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to create invoice');
      }

      setShowCreateInvoiceModal(false);
      triggerToast(data.data?.message || `Invoice generated successfully!`);
      await reloadInvoicesData();
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error creating invoice');
    } finally {
      setIsSubmittingModal(false);
    }
  };

  const handleRecordPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmittingModal(true);
      const cleanAmount = parseFloat(String(paymentAmount).replace(/,/g, ''));
      if (isNaN(cleanAmount) || cleanAmount <= 0) {
        triggerToast('Please enter a valid positive payment amount');
        return;
      }

      const res = await fetch('/api/admin/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RECORD_PAYMENT',
          customerId: paymentCustomer,
          amount: cleanAmount,
          paymentMode,
          paymentRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to record payment');
      }

      setShowRecordPaymentModal(false);
      triggerToast(
        data.data?.message ||
          `Payment of ₹${paymentAmount} recorded successfully with FIFO allocation!`
      );
      await reloadInvoicesData();
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error recording payment');
    } finally {
      setIsSubmittingModal(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-800 font-sans antialiased">
      {/* 1. Left Sidebar Navigation */}
      <AdminSidebar
        className="sticky top-0 h-screen z-30 border-r border-slate-200/90 rounded-none shrink-0"
      />

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200/90 px-6 flex items-center justify-between sticky top-0 z-20">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-2 text-xs">
            <span className="w-4 h-4 rounded-full bg-[#E81B24] inline-block shrink-0"></span>
            <Link href="/admin" className="text-slate-500 hover:text-slate-800 transition">
              Dashboard
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/admin/invoices-payments" className="text-slate-500 hover:text-slate-800 transition">
              Invoices &amp; Payments
            </Link>
            {activeTab === 'Customer Ledger' && (
              <>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => setActiveCustomerLedgerId(null)}
                  className={`transition cursor-pointer ${
                    activeCustomerLedgerId
                      ? 'text-slate-500 hover:text-slate-800'
                      : 'font-bold text-slate-800'
                  }`}
                >
                  Customer Ledger
                </button>
                {activeCustomerLedgerId && (
                  <>
                    <span className="text-slate-300">/</span>
                    <span className="font-bold text-slate-800">
                      {currentLedgerCustomer?.name} ({currentLedgerCustomer?.customerCode})
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          {/* Right Header Status, Alerts & Admin Profile */}
          <div className="flex items-center gap-4">
            {/* Operational Pill */}
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Agency: Operational</span>
            </div>

            {/* Notification Bell */}
            <Link
              href="/admin/settlements"
              className="relative p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-full transition cursor-pointer"
              title="Pending Settlements & Alerts"
            >
              <Bell className="w-5 h-5" />
            </Link>

            {/* Profile Avatar & Branch Switcher */}
            <AdminProfileBranchMenu
              onBranchChange={(_, label) => triggerToast(`Switched branch to ${label}`)}
            />
          </div>
        </header>

        {/* Page Content */}
        <main className="p-6 sm:p-8 space-y-6 max-w-[1600px] w-full mx-auto pb-16">
          {/* Header Title Row */}
          {!(activeTab === 'Customer Ledger' && activeCustomerLedgerId) && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                    {activeTab === 'Customer Ledger'
                      ? 'Customer Ledger'
                      : activeTab === 'Cash Reconciliation'
                      ? 'Cash Reconciliation'
                      : activeTab === 'Invoices'
                      ? 'Invoices'
                      : activeTab === 'Payments'
                      ? 'Payments'
                      : 'Invoices & Payments'}
                  </h1>
                  {activeTab === 'Invoices' && (
                    <span className="bg-slate-100 text-slate-600 font-bold text-xs px-2.5 py-0.5 rounded-full">
                      {invoicesList.length} Total
                    </span>
                  )}
                  {activeTab === 'Payments' && (
                    <span className="bg-slate-100 text-slate-600 font-bold text-xs px-2.5 py-0.5 rounded-full">
                      {paymentsList.length} Entries
                    </span>
                  )}
                  {activeTab === 'Overview' && (
                    <span className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse"></span>
                      Live Sync Active
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
                  {activeTab === 'Customer Ledger'
                    ? 'View customer account balances, outstanding invoices, payments, and financial history.'
                    : activeTab === 'Cash Reconciliation'
                    ? 'Verify delivery partner cash handovers and investigate collection discrepancies.'
                    : activeTab === 'Invoices'
                    ? 'View and manage customer invoices, payment status, and outstanding balances.'
                    : activeTab === 'Payments'
                    ? 'Track customer payments, collection methods, invoice allocations, and customer credit balance.'
                    : 'Manage customer invoices, payment collections, outstanding balances, and customer advances with automated FIFO liquidation.'}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3 shrink-0">
                {activeTab === 'Customer Ledger' ? (
                  <button
                    type="button"
                    onClick={() => {
                      downloadCsv(
                        'supergas_customer_ledgers.csv',
                        ['Customer', 'Code', 'Phone', 'Assigned Partner', 'Total Invoiced', 'Paid', 'Outstanding'],
                        filteredLedgerCustomers.map((c) => [
                          c.name,
                          c.customerCode,
                          c.phone,
                          c.assignedPartner,
                          c.totalInvoiced,
                          c.paymentsReceived,
                          c.outstandingBalance,
                        ])
                      );
                      triggerToast('Exported customer ledger CSV!');
                    }}
                    className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-2xs transition flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 stroke-[2.2] text-slate-600" />
                    <span>Export Customer List</span>
                  </button>
                ) : activeTab === 'Cash Reconciliation' ? (
                  <button
                    type="button"
                    onClick={() => {
                      downloadCsv(
                        'supergas_cash_reconciliation.csv',
                        ['Ref', 'Date', 'Partner', 'Code', 'Reported', 'Received', 'Shortfall', 'Status'],
                        filteredCashReconciliations.map((r) => [
                          r.reconciliationId,
                          r.collectionDate,
                          r.partnerName,
                          r.partnerCode,
                          r.cashReported,
                          r.cashReceived ?? 0,
                          r.shortfall,
                          r.status,
                        ])
                      );
                      triggerToast('Exported cash reconciliation CSV!');
                    }}
                    className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-2xs transition flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 stroke-[2.2] text-slate-600" />
                    <span>Export Report</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTab === 'Payments') {
                          const targetPayments =
                            selectedPaymentIds.length > 0
                              ? filteredPayments.filter((p) => selectedPaymentIds.includes(p.id))
                              : filteredPayments;
                          downloadCsv(
                            'supergas_payments.csv',
                            ['Payment Ref', 'Date', 'Customer', 'Code', 'Method', 'Amount', 'Verification'],
                            targetPayments.map((p) => [
                              p.paymentRef,
                              p.date,
                              p.customerName,
                              p.customerCode,
                              p.method,
                              p.receivedAmount,
                              p.verification,
                            ])
                          );
                          triggerToast(
                            selectedPaymentIds.length > 0
                              ? `Exported ${targetPayments.length} selected payment(s)!`
                              : 'Exported payments registry CSV!'
                          );
                        } else {
                          const targetInvoices =
                            selectedInvoiceIds.length > 0
                              ? filteredInvoices.filter((inv) => selectedInvoiceIds.includes(inv.id))
                              : filteredInvoices;
                          downloadCsv(
                            'supergas_invoices.csv',
                            ['Invoice No', 'Date', 'Customer', 'Code', 'Partner', 'Total', 'Paid', 'Balance', 'Status'],
                            targetInvoices.map((inv) => [
                              inv.invoiceNo,
                              inv.date,
                              inv.customerName,
                              inv.customerCode,
                              inv.deliveryPartnerName,
                              inv.invoiceAmount,
                              inv.paidAmount,
                              inv.balanceDue,
                              inv.status,
                            ])
                          );
                          triggerToast(
                            selectedInvoiceIds.length > 0
                              ? `Exported ${targetInvoices.length} selected invoice(s)!`
                              : 'Exported invoices register CSV!'
                          );
                        }
                      }}
                      className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-2xs transition flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4 stroke-[2.2] text-slate-600" />
                      <span>
                        {activeTab === 'Payments'
                          ? selectedPaymentIds.length > 0
                            ? `Export Selected (${selectedPaymentIds.length})`
                            : 'Export Payments'
                          : selectedInvoiceIds.length > 0
                            ? `Export Selected (${selectedInvoiceIds.length})`
                            : 'Export'}
                      </span>
                    </button>

                    {can('invoices.payments') && (activeTab === 'Invoices' ? (
                      <button
                        type="button"
                        onClick={() => setShowCreateInvoiceModal(true)}
                        className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        <span>Create Invoice</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowRecordPaymentModal(true)}
                        className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4 stroke-[2.2]" />
                        <span>Record Payment</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Navigation Tabs Bar */}
          {!(activeTab === 'Customer Ledger' && activeCustomerLedgerId) && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs sm:text-sm font-bold border-b border-slate-200/80">
              {(['Overview', 'Invoices', 'Payments', 'Cash Reconciliation', 'Customer Ledger'] as const).map(
                (tab) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={`px-4 py-2 rounded-xl transition cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#FEE2E2] text-[#801317] font-black shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                }
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: PAYMENTS TAB (Exact matching attached Figma image)    */}
          {/* ========================================================= */}
          {activeTab === 'Payments' && (
            <div className="space-y-5">
              {/* Automatic FIFO Engine Active Banner */}
              <div className="bg-[#F0F5FF] rounded-2xl border border-blue-200/70 p-4 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4 fill-slate-700 text-slate-700" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs sm:text-sm font-black text-slate-900">
                        Automatic FIFO Engine Active
                      </h3>
                      <span className="bg-emerald-800 text-white text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded">
                        ENFORCED
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium mt-0.5 leading-relaxed">
                      Incoming payments strictly clear the oldest outstanding invoices first in chronological sequence. Admins and field delivery partners cannot manually override allocation order. Any surplus payment is automatically preserved and credited to Customer Advances for future billing.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => triggerToast('Opening FIFO Engine Audit Logic')}
                  className="text-xs font-bold text-[#BC0118] hover:underline flex items-center gap-1 shrink-0 self-end md:self-center cursor-pointer"
                >
                  <span>Audit Logic</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Payments Title & Reset Bar */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-black text-slate-900 tracking-tight">Payments</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentSearchQuery('');
                      setPaymentMethodFilter('All Methods');
                      setPaymentPartnerFilter('All Delivery Partners');
                      setPaymentStatusFilter('All Statuses');
                      triggerToast('Payments filters reset');
                    }}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Filters</span>
                  </button>
                </div>

                {/* Filter Controls Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                  {/* Search input */}
                  <div className="lg:col-span-4 relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={paymentSearchQuery}
                      onChange={(e) => setPaymentSearchQuery(e.target.value)}
                      placeholder="Search payment ref, customer name or invoice..."
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9.5 pr-4 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />
                  </div>

                  {/* Date range */}
                  <div className="lg:col-span-3">
                    <button
                      type="button"
                      onClick={() => reloadInvoicesData().then(() => triggerToast('Refreshed current period records'))}
                      className="w-full bg-white border border-slate-200 hover:bg-slate-50 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between gap-2 shadow-2xs cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>Current Period</span>
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  </div>

                  {/* Method dropdown */}
                  <div className="lg:col-span-2 relative">
                    <select
                      value={paymentMethodFilter}
                      onChange={(e) => {
                        setPaymentMethodFilter(e.target.value);
                        setPaymentsPage(1);
                      }}
                      className="w-full bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Methods">All Methods (Cash, UPI, Bank)</option>
                      <option value="Cash">Cash Only</option>
                      <option value="UPI">UPI Only</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Credit Terms">Credit Terms</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Partner dropdown */}
                  <div className="lg:col-span-2 relative">
                    <select
                      value={paymentPartnerFilter}
                      onChange={(e) => setPaymentPartnerFilter(e.target.value)}
                      className="w-full bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Delivery Partners">All Delivery Partners</option>
                      {partnerOptions.map((p) => (
                        <option key={p.code} value={p.name.split(' ')[0]}>
                          {p.code} {p.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Statuses dropdown */}
                  <div className="lg:col-span-1 relative">
                    <select
                      value={paymentStatusFilter}
                      onChange={(e) => setPaymentStatusFilter(e.target.value)}
                      className="w-full bg-white border border-slate-200 hover:bg-slate-50 pl-3 pr-7 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Statuses">All</option>
                      <option value="Verified">Verified</option>
                      <option value="Pending Verif.">Pending</option>
                      <option value="Not Applicable">N/A</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Main Content Split: Left Table + Right Flyout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Table (Cols 8 when drawer open) */}
                <div className={`${inspectedPayment ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 transition-all space-y-4`}>
                  <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                          <th className="py-3 px-3 w-8">
                            <input
                              type="checkbox"
                              checked={paymentsList.length > 0 && selectedPaymentIds.length === paymentsList.length}
                              onChange={toggleSelectAllPayments}
                              className="rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                            />
                          </th>
                          <th className="py-3 px-3">PAYMENT REF &amp; DATE</th>
                          <th className="py-3 px-3">CUSTOMER</th>
                          <th className="py-3 px-3 text-center">RELATED INVOICES</th>
                          <th className="py-3 px-3">DP / AGENT</th>
                          <th className="py-3 px-3 text-right">RECEIVED</th>
                          <th className="py-3 px-3 text-center">METHOD</th>
                          <th className="py-3 px-3 text-right">ALLOCATED</th>
                          <th className="py-3 px-3 text-right">ADVANCE</th>
                          <th className="py-3 px-3 text-center">VERIFICATION</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                        {paginateItems(filteredPayments, paymentsPage, 10).items.map((pay) => {
                          const isInspected = inspectedPayment?.id === pay.id;
                          const isChecked = selectedPaymentIds.includes(pay.id);

                          return (
                            <tr
                              key={pay.id}
                              onClick={() => setInspectedPayment(pay)}
                              className={`transition cursor-pointer ${
                                isInspected
                                  ? 'bg-red-50/40 hover:bg-red-50/60'
                                  : 'hover:bg-slate-50/80'
                              }`}
                            >
                              {/* Checkbox */}
                              <td className="py-3.5 px-3" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => toggleSelectPayment(pay.id, e as unknown as React.MouseEvent)}
                                  className="rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                                />
                              </td>

                              {/* Payment Ref & Date */}
                              <td className="py-3.5 px-3">
                                <div
                                  className={`font-black ${
                                    isInspected ? 'text-[#BC0118]' : 'text-slate-900'
                                  }`}
                                >
                                  {pay.paymentRef}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                                  {pay.time}
                                </div>
                              </td>

                              {/* Customer */}
                              <td className="py-3.5 px-3">
                                <div className="font-extrabold text-slate-900 leading-tight">
                                  {pay.customerName}
                                </div>
                                <div className="text-[10px] text-slate-400 font-medium mt-0.5">
                                  {pay.customerCode}
                                </div>
                              </td>

                              {/* Related Invoices */}
                              <td className="py-3.5 px-3 text-center whitespace-nowrap">
                                {pay.isSpecialRelated ? (
                                  <span className="inline-block bg-red-50 text-red-700 border border-red-100 font-extrabold text-[10px] px-2 py-0.5 rounded leading-tight">
                                    2<br />Cleared<br />+<br />Advance
                                  </span>
                                ) : (
                                  <span className="bg-blue-50 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-100/70">
                                    {pay.relatedInvoicesText}
                                  </span>
                                )}
                              </td>

                              {/* DP / Agent */}
                              <td className="py-3.5 px-3 whitespace-nowrap text-slate-700 font-semibold text-xs">
                                {pay.deliveryPartner}
                              </td>

                              {/* Received */}
                              <td className="py-3.5 px-3 text-right font-black text-slate-900 whitespace-nowrap">
                                ₹{pay.receivedAmount.toLocaleString()}
                              </td>

                              {/* Method */}
                              <td className="py-3.5 px-3 text-center whitespace-nowrap">
                                {pay.method === 'Cash' ? (
                                  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-100/80 px-2 py-0.5 rounded-full text-[10px] font-bold">
                                    <Banknote className="w-3 h-3" />
                                    <span>Cash</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-100/80 px-2 py-0.5 rounded-full text-[10px] font-bold">
                                    <QrCode className="w-3 h-3" />
                                    <span>{pay.method}</span>
                                  </span>
                                )}
                              </td>

                              {/* Allocated */}
                              <td className="py-3.5 px-3 text-right font-black whitespace-nowrap">
                                <span className={pay.isSpecialRelated ? 'text-emerald-700' : 'text-slate-900'}>
                                  ₹{pay.allocatedAmount.toLocaleString()}
                                </span>
                              </td>

                              {/* Advance */}
                              <td className="py-3.5 px-3 text-right font-black whitespace-nowrap">
                                {pay.advanceAmount > 0 ? (
                                  <span className="text-[#BC0118]">
                                    ₹{pay.advanceAmount.toLocaleString()}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-bold">₹0</span>
                                )}
                              </td>

                              {/* Verification */}
                              <td className="py-3.5 px-3 text-center whitespace-nowrap">
                                {pay.verification === 'Verified' && (
                                  <span className="bg-emerald-100 text-emerald-800 font-extrabold text-[10px] px-2 py-0.5 rounded">
                                    Verified
                                  </span>
                                )}
                                {pay.verification === 'Pending Verif.' && (
                                  <span className="bg-amber-50 text-amber-700 border border-amber-200 font-extrabold text-[10px] px-2 py-0.5 rounded">
                                    Pending Verif.
                                  </span>
                                )}
                                {pay.verification === 'Not Applicable' && (
                                  <span className="bg-slate-100 text-slate-500 font-bold text-[10px] px-2 py-0.5 rounded">
                                    Not Applicable
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  {(() => {
                    const pPage = paginateItems(filteredPayments, paymentsPage, 10);
                    const pNums = getVisiblePageNumbers(pPage.currentPage, pPage.totalPages);
                    return (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 text-xs text-slate-500 font-medium">
                        <div className="flex items-center gap-3">
                          <span>
                            Showing <strong className="text-slate-900">{pPage.startIndex} to {pPage.endIndex}</strong> of <strong className="text-slate-900">{pPage.totalItems}</strong> payments
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Rows per page:</span>
                            <span className="bg-slate-100 font-extrabold text-slate-800 px-2 py-0.5 rounded-md">
                              10
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={pPage.currentPage <= 1}
                            onClick={() => setPaymentsPage(Math.max(1, pPage.currentPage - 1))}
                            className="w-7 h-7 bg-white border border-slate-200 text-slate-600 rounded-lg font-bold flex items-center justify-center hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          {pNums.map((p, idx) =>
                            p === 'ellipsis' ? (
                              <span key={`pay-el-${idx}`} className="px-1 text-slate-400">..</span>
                            ) : (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setPaymentsPage(p)}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                                  p === pPage.currentPage
                                    ? 'bg-[#BC0118] text-white font-black shadow-2xs'
                                    : 'bg-white border border-slate-200 text-slate-600 font-bold hover:bg-slate-50'
                                }`}
                              >
                                {p}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            disabled={pPage.currentPage >= pPage.totalPages}
                            onClick={() => setPaymentsPage(Math.min(pPage.totalPages, pPage.currentPage + 1))}
                            className="w-7 h-7 bg-white border border-slate-200 text-slate-600 rounded-lg font-bold flex items-center justify-center hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Right Flyout / Inspection Card (Cols 4) */}
                {inspectedPayment && (
                  <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4 animate-in fade-in duration-150">
                    {/* Top Title & Close Button */}
                    <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                            {inspectedPayment.paymentRef}
                          </h3>
                          <span
                            className={`font-extrabold text-[10px] px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                              inspectedPayment.verification === 'Verified'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3" />
                            {inspectedPayment.verification}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 font-medium block mt-0.5">
                          Recorded on {inspectedPayment.time} by Driver Terminal ({inspectedPayment.deliveryPartner})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectedPayment(null)}
                        className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                        title="Close Inspector"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Customer Box */}
                    <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-200/70 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-700 font-black text-xs flex items-center justify-center">
                            PS
                          </div>
                          <div>
                            <span className="font-black text-sm text-slate-900 block leading-tight">
                              {inspectedPayment.customerName}
                            </span>
                            <span className="text-[11px] text-slate-400 font-medium">
                              {inspectedPayment.customerCode}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerToast(`Opening customer details for ${inspectedPayment.customerName}`)}
                          className="text-[#BC0118] hover:text-red-800 transition cursor-pointer"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Contact & Depot Route */}
                      <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                        <div className="bg-white rounded-lg p-2 border border-slate-200/80">
                          <span className="text-[10px] text-slate-400 font-semibold block">Contact Phone</span>
                          <span className="font-bold text-slate-900 text-[11px] block mt-0.5">
                            {inspectedPayment.phone ?? '+91 98945 12345'}
                          </span>
                        </div>
                        <div className="bg-white rounded-lg p-2 border border-slate-200/80">
                          <span className="text-[10px] text-slate-400 font-semibold block">Depot Route</span>
                          <span className="font-bold text-slate-900 text-[11px] block mt-0.5">
                            {inspectedPayment.route ?? 'Bypass Rd, Madurai'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Financial Summary Box */}
                    <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-200/70 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-bold">Total Received</span>
                        <span className="text-lg font-black text-slate-900">
                          ₹{inspectedPayment.receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-slate-600 font-semibold text-[11px]">
                        <span>Payment Method</span>
                        <span className="text-slate-800 font-bold flex items-center gap-1">
                          <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            {inspectedPayment.method} ({inspectedPayment.verification})
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                        <span>Invoices Settled</span>
                        <span className="text-emerald-700 font-black">
                          ₹{inspectedPayment.allocatedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[11px] font-bold">
                        <span className="text-slate-700">Surplus Credited to Advance</span>
                        <span className="text-[#BC0118] font-black">
                          ₹{inspectedPayment.advanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {/* Section: Chronological FIFO Allocation */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                          CHRONOLOGICAL FIFO ALLOCATION
                        </span>
                        <span className="text-[10px] font-extrabold text-emerald-700 flex items-center gap-1">
                          <RefreshCw className="w-3 h-3 text-emerald-600" />
                          <span>Automated</span>
                        </span>
                      </div>

                      {/* Timeline Steps */}
                      <div className="relative pl-5 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                        {inspectedPayment.fifoSteps?.map((step, idx) => (
                          <div key={idx} className="relative">
                            {/* Dot on line */}
                            <span
                              className={`absolute -left-5 top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                                step.isSurplus ? 'bg-[#BC0118]' : 'bg-emerald-500'
                              }`}
                            ></span>

                            <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200/80 space-y-1">
                              <div className="flex items-center justify-between text-xs font-black">
                                <span className="text-slate-900">{step.title}</span>
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`text-[9px] font-black px-1.5 py-0.2 rounded ${
                                      step.statusBadge === 'Credited'
                                        ? 'bg-red-50 text-[#BC0118] border border-red-100'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                    }`}
                                  >
                                    {step.statusBadge}
                                  </span>
                                  <span
                                    className={`font-black ${
                                      step.isSurplus ? 'text-[#BC0118]' : 'text-slate-900'
                                    }`}
                                  >
                                    ₹{step.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </span>
                                </div>
                              </div>
                              <div className="text-[10px] text-slate-400 font-semibold">
                                {step.invoiceNo}
                              </div>
                              <p className="text-[10px] text-slate-600 font-medium leading-tight">
                                {step.note}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Section: Settlement & Audit Trail */}
                    <div className="space-y-2">
                      <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                        <span>SETTLEMENT &amp; AUDIT TRAIL</span>
                      </div>

                      <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-200/80 space-y-2 text-[11px]">
                        {inspectedPayment.auditTrail?.map((trail, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="text-slate-600 font-medium leading-tight">{trail}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bottom Actions */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          printVoucherHtml({
                            title: `Payment Receipt · ${inspectedPayment.paymentRef}`,
                            subtitle: `${inspectedPayment.customerName} (${inspectedPayment.customerCode})`,
                            badge: inspectedPayment.verification,
                            rows: [
                              { label: 'Payment Ref', value: inspectedPayment.paymentRef },
                              { label: 'Date & Time', value: inspectedPayment.time },
                              { label: 'Method', value: inspectedPayment.method },
                              { label: 'Received Amount', value: `₹${inspectedPayment.receivedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
                              { label: 'Allocated Amount', value: `₹${inspectedPayment.allocatedAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
                              { label: 'Delivery Partner', value: inspectedPayment.deliveryPartner },
                            ],
                          })
                        }
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs py-2.5 rounded-xl shadow-2xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5 text-slate-600" />
                        <span>Download Receipt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('Customer Ledger');
                          setActiveCustomerLedgerId(inspectedPayment.customerCode || 'CUS-00124');
                        }}
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs py-2.5 rounded-xl shadow-2xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-slate-600" />
                        <span>View Ledger</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: INVOICES TAB                                          */}
          {/* ========================================================= */}
          {activeTab === 'Invoices' && (
            <div className="space-y-5">
              {/* Summary Banner Card */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-400 block">
                      Total Outstanding Balance
                    </span>
                    <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                      ₹{invoiceStats.totalOutstanding.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs font-medium text-slate-500 flex-wrap">
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <span className="w-4 h-4 rounded-full bg-red-100 text-red-700 flex items-center justify-center font-bold text-[10px]">
                      !
                    </span>
                    <span>
                      Pending across <strong className="text-slate-800">{invoiceStats.outstandingCount}</strong> active customer accounts
                    </span>
                  </div>
                  <span className="text-slate-300 hidden sm:inline">|</span>
                  <div className="flex items-center gap-1.5 text-slate-600">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Customer advances segregated via FIFO pool</span>
                  </div>
                </div>
              </div>

              {/* Filters & Search Bar */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-wrap">
                  <div className="relative min-w-[240px] flex-1">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search invoice number, customer name or customer ID..."
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9.5 pr-4 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => reloadInvoicesData().then(() => triggerToast('Refreshed current period records'))}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between gap-2 shadow-2xs cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>Oct 01, 2026 - Oct 24, 2026</span>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  </div>

                  <div className="relative">
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All">All Statuses</option>
                      <option value="Paid">Paid</option>
                      <option value="Partially Paid">Partially Paid</option>
                      <option value="Unpaid">Unpaid</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative">
                    <select
                      value={partnerFilter}
                      onChange={(e) => setPartnerFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Delivery Partners">All Delivery Partners</option>
                      {partnerOptions.map((p) => (
                        <option key={p.code} value={p.name.split(' ')[0]}>
                          {p.code} {p.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative">
                    <select
                      value={customerFilter}
                      onChange={(e) => {
                        setCustomerFilter(e.target.value);
                        setInvoicesPage(1);
                      }}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Customers">All Customers</option>
                      <option value="Commercial">Commercial Only</option>
                      <option value="Industrial">Industrial Only</option>
                      <option value="Domestic">Domestic Only</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('All');
                      setPartnerFilter('All Delivery Partners');
                      setCustomerFilter('All Customers');
                      triggerToast('Filters reset to default');
                    }}
                    className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <span className="text-xs font-extrabold text-slate-800">All Customers</span>
                </div>
              </div>

              {/* Main Content Split: Left Table + Right Flyout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className={`${inspectedInvoice ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 transition-all space-y-4`}>
                  <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                          <th className="py-3 px-3 w-8">
                            <input
                              type="checkbox"
                              checked={invoicesList.length > 0 && selectedInvoiceIds.length === invoicesList.length}
                              onChange={toggleSelectAllInvoices}
                              className="rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                            />
                          </th>
                          <th className="py-3 px-3">Invoice Number</th>
                          <th className="py-3 px-3">Date</th>
                          <th className="py-3 px-3">Customer</th>
                          <th className="py-3 px-3">Delivery Partner</th>
                          <th className="py-3 px-3">Cylinders</th>
                          <th className="py-3 px-3 text-right">Inv Amount</th>
                          <th className="py-3 px-3 text-right">Paid</th>
                          <th className="py-3 px-3 text-right">Balance Due</th>
                          <th className="py-3 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                        {paginateItems(filteredInvoices, invoicesPage, 10).items.map((inv) => {
                          const isInspected = inspectedInvoice?.id === inv.id;
                          const isChecked = selectedInvoiceIds.includes(inv.id);

                          return (
                            <tr
                              key={inv.id}
                              onClick={() => setInspectedInvoice(inv)}
                              className={`transition cursor-pointer ${
                                isInspected
                                  ? 'bg-red-50/40 hover:bg-red-50/60'
                                  : 'hover:bg-slate-50/80'
                              }`}
                            >
                              <td className="py-3.5 px-3" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => toggleSelectInvoice(inv.id, e as unknown as React.MouseEvent)}
                                  className="rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                                />
                              </td>
                              <td className="py-3.5 px-3">
                                <span className={`font-black ${isInspected ? 'text-[#BC0118]' : 'text-slate-900'}`}>
                                  {inv.invoiceNo}
                                </span>
                              </td>
                              <td className="py-3.5 px-3 text-slate-600 font-semibold whitespace-nowrap">
                                {inv.date}
                              </td>
                              <td className="py-3.5 px-3">
                                <div className="font-extrabold text-slate-900 leading-tight">
                                  {inv.customerName}
                                </div>
                                <div className="text-[10px] text-slate-400 font-medium mt-0.5">
                                  {inv.customerCode}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 text-slate-700 font-bold text-xs">
                                  <Truck className="w-3.5 h-3.5 text-slate-400" />
                                  <span>{inv.deliveryPartnerName}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-3">
                                <div className="flex flex-wrap gap-1">
                                  {inv.cylinders.map((cyl, idx) => (
                                    <span
                                      key={idx}
                                      className="bg-blue-50/90 text-blue-900 text-[11px] font-bold px-2 py-0.5 rounded-md border border-blue-100"
                                    >
                                      {cyl}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-right font-black text-slate-900 whitespace-nowrap">
                                ₹{inv.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-3.5 px-3 text-right font-black whitespace-nowrap">
                                {inv.paidAmount > 0 ? (
                                  <span className="text-emerald-700">
                                    ₹{inv.paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </span>
                                ) : (
                                  <span className="text-slate-500 font-bold">₹0.00</span>
                                )}
                              </td>
                              <td className="py-3.5 px-3 text-right font-black whitespace-nowrap">
                                {inv.balanceDue > 0 ? (
                                  <span className="text-[#BC0118]">
                                    ₹{inv.balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-bold">₹0.00</span>
                                )}
                              </td>
                              <td className="py-3.5 px-3 text-center whitespace-nowrap">
                                {inv.status === 'Paid' && (
                                  <span className="bg-emerald-50 text-emerald-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-emerald-100">
                                    Paid
                                  </span>
                                )}
                                {inv.status === 'Partially Paid' && (
                                  <span className="bg-blue-50 text-blue-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-blue-100">
                                    Partially Paid
                                  </span>
                                )}
                                {inv.status === 'Unpaid' && (
                                  <span className="bg-red-50 text-red-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-red-100">
                                    Unpaid
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  {(() => {
                    const invPage = paginateItems(filteredInvoices, invoicesPage, 10);
                    const invNums = getVisiblePageNumbers(invPage.currentPage, invPage.totalPages);
                    return (
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 text-xs text-slate-500 font-medium">
                        <div className="flex items-center gap-3">
                          <span>
                            Showing <strong className="text-slate-900">{invPage.startIndex} to {invPage.endIndex}</strong> of <strong className="text-slate-900">{invPage.totalItems}</strong> invoices
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Rows per page:</span>
                            <span className="bg-slate-100 font-extrabold text-slate-800 px-2 py-0.5 rounded-md">
                              10
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={invPage.currentPage <= 1}
                            onClick={() => setInvoicesPage(Math.max(1, invPage.currentPage - 1))}
                            className="w-7 h-7 bg-white border border-slate-200 text-slate-600 rounded-lg font-bold flex items-center justify-center hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          {invNums.map((p, idx) =>
                            p === 'ellipsis' ? (
                              <span key={`inv-el-${idx}`} className="px-1 text-slate-400">..</span>
                            ) : (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setInvoicesPage(p)}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                                  p === invPage.currentPage
                                    ? 'bg-[#BC0118] text-white font-black shadow-2xs'
                                    : 'bg-white border border-slate-200 text-slate-600 font-bold hover:bg-slate-50'
                                }`}
                              >
                                {p}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            disabled={invPage.currentPage >= invPage.totalPages}
                            onClick={() => setInvoicesPage(Math.min(invPage.totalPages, invPage.currentPage + 1))}
                            className="w-7 h-7 bg-white border border-slate-200 text-slate-600 rounded-lg font-bold flex items-center justify-center hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Right Flyout / Inspection Card (Cols 4) */}
                {inspectedInvoice && (
                  <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4 animate-in fade-in duration-150">
                    <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                            {inspectedInvoice.invoiceNo}
                          </h3>
                          <span className="bg-blue-50 text-blue-700 font-extrabold text-[10px] px-2 py-0.5 rounded-full border border-blue-100">
                            {inspectedInvoice.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 font-medium block mt-0.5">
                          Created on {inspectedInvoice.time}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectedInvoice(null)}
                        className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                        title="Close Inspector"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        CUSTOMER INFORMATION
                      </div>
                      <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-200/70 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-sm text-slate-900">
                            {inspectedInvoice.customerName}
                          </span>
                          <button
                            type="button"
                            onClick={() => triggerToast(`Opening ledger for ${inspectedInvoice.customerName}`)}
                            className="text-[11px] font-bold text-[#BC0118] hover:underline flex items-center gap-0.5 cursor-pointer"
                          >
                            <span>Ledger</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium">
                          {inspectedInvoice.customerCode} · Commercial Catering
                        </div>
                        <div className="space-y-1 pt-1 text-xs text-slate-600 font-medium">
                          <div className="flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{inspectedInvoice.phone ?? '+91 98421 56789'}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span>{inspectedInvoice.address ?? '14/2, KK Nagar 4th Street, Madurai'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200/70">
                          <span className="text-[10px] text-slate-400 font-bold block">Assigned Partner</span>
                          <span className="text-xs font-black text-slate-900 block mt-0.5">
                            {inspectedInvoice.deliveryPartnerName === 'DP-003 Suresh'
                              ? 'Suresh Babu (DP-003)'
                              : inspectedInvoice.deliveryPartnerName}
                          </span>
                        </div>
                        <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200/70">
                          <span className="text-[10px] text-slate-400 font-bold block">Delivery Pass</span>
                          <span className="text-xs font-black text-slate-900 block mt-0.5">
                            {inspectedInvoice.deliveryPass ?? '#DEL-20261015-88'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        CYLINDER DISPATCH BREAKDOWN
                      </div>
                      <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-200/70 space-y-2">
                        <div className="flex items-center justify-between text-xs font-black text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-[#BC0118]"></span>
                            <span>{inspectedInvoice.cylinders[0] ?? '5x 19kg'} Commercial LPG</span>
                          </div>
                          <span>₹{inspectedInvoice.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                          <span>{inspectedInvoice.unitRate ?? 'Unit Rate: Standard Depot Tariff'}</span>
                          <span>
                            Tax: ₹
                            {(inspectedInvoice.taxAmount ?? 0).toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </span>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200/80 rounded-lg p-2 flex items-center gap-1.5 text-xs font-bold text-emerald-800 mt-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{inspectedInvoice.emptyCollected ?? 5} Empty Cylinders Collected &amp; Logged</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        PAYMENT SUMMARY
                      </div>
                      <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-200/70 space-y-1.5 text-xs font-bold">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Gross Invoice Amount:</span>
                          <span className="text-slate-900 font-black">
                            ₹{inspectedInvoice.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Total Amount Paid:</span>
                          <span className="text-emerald-700 font-black">
                            - ₹{inspectedInvoice.paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-200">
                          <span className="text-slate-900 font-black">Outstanding Balance:</span>
                          <span className="text-base font-black text-[#BC0118]">
                            ₹{inspectedInvoice.balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                          FIFO ALLOCATION HISTORY
                        </span>
                        <span className="text-[10px] font-extrabold text-[#BC0118]">
                          Automated Engine
                        </span>
                      </div>

                      <div className="space-y-2">
                        {inspectedInvoice.paidAmount > 0 && (
                          <div className="bg-[#F0FDF4] rounded-xl p-2.5 border border-emerald-200/80 space-y-1">
                            <div className="flex items-center justify-between text-xs font-extrabold">
                              <span className="flex items-center gap-1.5 text-emerald-800">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Allocated ₹{inspectedInvoice.paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </span>
                              <span className="text-[10px] text-slate-500 font-medium">{inspectedInvoice.date}</span>
                            </div>
                            <p className="text-[10px] text-slate-600 font-medium pl-5 leading-tight">
                              Settled via {inspectedInvoice.allocationHistory?.[0]?.note || 'Customer payment'}. Oldest pending invoice prioritized.
                            </p>
                          </div>
                        )}

                        {inspectedInvoice.balanceDue > 0 && (
                          <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200 space-y-1">
                            <div className="flex items-center justify-between text-xs font-extrabold">
                              <span className="flex items-center gap-1.5 text-slate-700">
                                <Hourglass className="w-3.5 h-3.5 text-slate-500" />
                                ₹{inspectedInvoice.balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })} Awaiting Collection
                              </span>
                              <span className="text-[10px] text-slate-500 font-medium">Due Next Cycle</span>
                            </div>
                            <p className="text-[10px] text-slate-500 font-medium pl-5 leading-tight">
                              Assigned to {inspectedInvoice.deliveryPartnerCode} {inspectedInvoice.deliveryPartnerName}.
                            </p>
                          </div>
                        )}

                        {inspectedInvoice.paidAmount === 0 && inspectedInvoice.balanceDue === 0 && (
                          <div className="bg-[#F8FAFC] rounded-xl p-2.5 border border-slate-200 text-[11px] text-slate-500 font-medium">
                            No FIFO allocations recorded for this invoice yet.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          printVoucherHtml({
                            title: `Invoice ${inspectedInvoice.invoiceNo}`,
                            subtitle: `${inspectedInvoice.customerName} (${inspectedInvoice.customerCode})`,
                            badge: inspectedInvoice.status,
                            rows: [
                              { label: 'Invoice Date', value: inspectedInvoice.date },
                              { label: 'Delivery Partner', value: `${inspectedInvoice.deliveryPartnerName} (${inspectedInvoice.deliveryPartnerCode})` },
                              { label: 'Cylinders', value: inspectedInvoice.cylinders.join(', ') || 'LPG Refill' },
                              { label: 'Invoice Amount', value: `₹${inspectedInvoice.invoiceAmount.toLocaleString('en-IN')}` },
                              { label: 'Paid Amount', value: `₹${inspectedInvoice.paidAmount.toLocaleString('en-IN')}` },
                              { label: 'Balance Due', value: `₹${inspectedInvoice.balanceDue.toLocaleString('en-IN')}` },
                            ],
                          });
                        }}
                        className="w-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-extrabold text-xs py-2.5 rounded-xl shadow-2xs transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <FileDown className="w-4 h-4 text-slate-600" />
                        <span>Download PDF Invoice</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('Customer Ledger');
                            setActiveCustomerLedgerId(inspectedInvoice.customerCode || 'CUS-00124');
                          }}
                          className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold text-xs py-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-slate-600" />
                          <span>Customer Ledger</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerToast(`Opening payment history for ${inspectedInvoice.customerName}`)}
                          className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold text-xs py-2 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-slate-600" />
                          <span>Payment History</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: OVERVIEW TAB                                          */}
          {/* ========================================================= */}
          {activeTab === 'Overview' && (
            <div className="space-y-6">
              {/* 4 Metric KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                        INVOICES TODAY
                      </span>
                      <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                        <Receipt className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="text-3xl font-black text-slate-900 mt-2">{invoiceStats.invoicesCount}</div>
                    <div className="text-xs text-slate-500 font-medium mt-0.5">
                      Invoices created today
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-600 font-bold">Total: {invoiceStats.totalCylinders} Cylinders</span>
                    <span className="bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-md flex items-center gap-1 text-[11px]">
                      <span>↑</span> live sync
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                        COLLECTED TODAY
                      </span>
                      <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                        <Wallet className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="text-3xl font-black text-slate-900 mt-2">₹{invoiceStats.totalCollected.toLocaleString('en-IN')}</div>
                    <div className="text-xs text-slate-500 font-medium mt-0.5">
                      Payments received today
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-4 mt-4 border-t border-slate-100 text-[11px] font-bold">
                    <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md">• ₹{invoiceStats.cashCollected.toLocaleString('en-IN')} Cash</span>
                    <span className="bg-orange-50 text-orange-700 px-2 py-0.5 rounded-md">• ₹{invoiceStats.upiCollected.toLocaleString('en-IN')} UPI</span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                        OUTSTANDING RECEIVABLES
                      </span>
                      <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                        <Clock className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="text-3xl font-black text-slate-900 mt-2">₹{invoiceStats.totalOutstanding.toLocaleString('en-IN')}</div>
                    <div className="text-xs text-slate-500 font-medium mt-0.5">
                      Pending across {invoiceStats.outstandingCount} accounts
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-600 font-bold">{invoiceStats.outstandingCount} Pending</span>
                    <span className="bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded-md flex items-center gap-1 text-[11px]">
                      <AlertTriangle className="w-3 h-3 text-red-600" />
                      <span>Ledger Active</span>
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                        CUSTOMER ADVANCES
                      </span>
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <CreditCard className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="text-3xl font-black text-[#10B981] mt-2">₹{invoiceStats.totalAdvances.toLocaleString('en-IN')}</div>
                    <div className="text-xs text-slate-500 font-medium mt-0.5">
                      Available customer credit pool
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-600 font-bold">Auto-FIFO Ready</span>
                    <span className="bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded-md text-[11px]">
                      • {invoiceStats.advanceCount} active credits
                    </span>
                  </div>
                </div>
              </div>

              {/* FIFO Allocation Engine Banner */}
              <div className="bg-[#F0F5FF] rounded-[24px] p-6 border border-blue-200/60 shadow-2xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-[#BC0118] text-white flex items-center justify-center shrink-0 shadow-xs font-black">
                      <Zap className="w-5 h-5 fill-white" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                          Automatic FIFO Payment Allocation Engine
                        </h2>
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md">
                          ACTIVE RULE
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 font-medium mt-1 leading-relaxed max-w-3xl">
                        <strong className="text-slate-900">Rule Enforced:</strong> Incoming customer payments automatically liquidate oldest outstanding invoices chronologically before settling newer bills. Excess funds credit to Customer Advance ledger.
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <span className="inline-flex items-center gap-1.5 bg-red-50 text-red-700 text-xs font-bold px-3 py-1.5 rounded-full border border-red-100 shadow-2xs">
                      <Sparkles className="w-3.5 h-3.5 text-red-600" />
                      <span>Admin &amp; DP can override FIFO priority</span>
                    </span>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-blue-100 shadow-2xs space-y-4">
                  {!overviewFifoPreview ? (
                    <div className="py-6 text-center text-xs text-slate-500 font-medium">
                      No payments recorded yet for FIFO allocation preview.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-800 text-white font-black text-xs flex items-center justify-center shrink-0">
                            {overviewFifoPreview.payment.customerName
                              .split(/\s+/)
                              .map((w) => w[0])
                              .join('')
                              .slice(0, 3)
                              .toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold text-slate-900">
                                {overviewFifoPreview.payment.customerName}
                              </span>
                              <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-1.5 py-0.5 rounded">
                                {overviewFifoPreview.payment.customerCode}
                              </span>
                              <span className="bg-red-50 text-red-700 text-[10px] font-bold px-1.5 py-0.5 rounded border border-red-100">
                                {overviewFifoPreview.payment.method}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-400 font-medium block">
                              Live FIFO breakdown of latest recorded customer collection
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            RECEIVED PAYMENT
                          </span>
                          <span className="text-base sm:text-lg font-black text-[#BC0118]">
                            ₹{overviewFifoPreview.payment.receivedAmount.toLocaleString('en-IN')}
                          </span>
                          <span className="bg-slate-100 text-slate-600 text-[10px] font-extrabold px-2 py-0.5 rounded">
                            {overviewFifoPreview.payment.paymentRef}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        {overviewFifoPreview.steps.map((step) => (
                          <div
                            key={step.invoiceNo}
                            className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-200/80 flex flex-col justify-between space-y-2.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                                {step.stepLabel}
                              </span>
                              {step.fullyPaid ? (
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                                  Fully Paid
                                </span>
                              ) : (
                                <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
                                  <Zap className="w-3 h-3 text-blue-700 fill-blue-700" />
                                  Partial
                                </span>
                              )}
                            </div>
                            <div>
                              <div className="text-xs font-black text-slate-900">{step.invoiceNo}</div>
                              <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                                {step.date} · Bill: ₹{step.billAmount.toLocaleString('en-IN')}
                              </div>
                            </div>
                            <div className="bg-[#EBF2FF] rounded-lg p-2.5 flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-600">Allocated</span>
                              <span className="text-emerald-700 font-extrabold text-sm">
                                ₹{step.allocated.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 pt-1">
                              {step.dueAfter > 0 ? (
                                <>
                                  <span className="text-red-600">Remaining Due</span>
                                  <span className="text-red-600 font-black">
                                    ₹{step.dueAfter.toLocaleString('en-IN')}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span>Remaining pool</span>
                                  <span className="text-slate-700 font-extrabold">
                                    ₹{step.remainingPool.toLocaleString('en-IN')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        ))}

                        <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-200/80 flex flex-col justify-between space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                              EXCESS / ADVANCE
                            </span>
                            <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded">
                              {overviewFifoPreview.excess > 0 ? 'Credited' : 'Exhausted'}
                            </span>
                          </div>
                          <div>
                            <div className="text-xs font-black text-slate-900">Customer Advance</div>
                            <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                              {overviewFifoPreview.excess > 0 ? 'Surplus applied to advance' : 'No overpayment surplus'}
                            </div>
                          </div>
                          <div className="bg-[#EBF2FF] rounded-lg p-2.5 flex items-center justify-between text-xs font-bold">
                            <span className="text-slate-600">Credit Added</span>
                            <span className="text-slate-900 font-extrabold text-sm">
                              ₹{overviewFifoPreview.excess.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 pt-1">
                            <span>Advance Balance</span>
                            <span className="text-slate-700 font-extrabold">
                              ₹{overviewFifoPreview.excess.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Overview Invoices Table Section */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                      Invoices &amp; Delivery Collections
                    </h2>
                    <p className="text-xs text-slate-400 font-medium mt-0.5">
                      Comprehensive billing register with itemized cylinder volume and payment settlement status
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => reloadInvoicesData().then(() => triggerToast('Refreshed today\'s invoices'))}
                      className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-2 cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>Today : Oct 24, 2026</span>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerToast('Filters: 3 active')}
                      className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <Filter className="w-3.5 h-3.5 text-slate-500" />
                      <span>Filters (3 Active)</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                        <th className="py-3 px-4">INVOICE DETAILS</th>
                        <th className="py-3 px-4">CUSTOMER &amp; CATEGORY</th>
                        <th className="py-3 px-4">DELIVERY PARTNER</th>
                        <th className="py-3 px-4">CYLINDERS</th>
                        <th className="py-3 px-4">INVOICE AMT</th>
                        <th className="py-3 px-4">PAID</th>
                        <th className="py-3 px-4">BALANCE DUE</th>
                        <th className="py-3 px-4">PAYMENT STATUS</th>
                        <th className="py-3 px-4 text-center">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                      {(invoicesList.length > 0 ? invoicesList.slice(0, 5) : []).map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-slate-900">{inv.invoiceNo}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{inv.time}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-slate-900">{inv.customerName}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-[11px] text-slate-400">{inv.customerCode}</span>
                              <span
                                className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded ${
                                  inv.category === 'Commercial' || inv.category === 'Bulk Commercial'
                                    ? 'bg-red-50 text-red-700 border border-red-100'
                                    : 'bg-blue-50 text-blue-700'
                                }`}
                              >
                                {inv.category}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{inv.deliveryPartnerName}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {inv.deliveryPartnerCode} · {inv.vehicle}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {inv.cylinders.map((cyl, idx) => (
                              <div key={idx} className="text-slate-700 font-medium text-xs leading-snug">
                                {cyl}
                              </div>
                            ))}
                          </td>
                          <td className="py-3 px-4 font-black text-slate-900">₹{inv.invoiceAmount.toLocaleString()}</td>
                          <td className="py-3 px-4 font-black text-emerald-700">₹{inv.paidAmount.toLocaleString()}</td>
                          <td className="py-3 px-4">
                            {inv.balanceDue > 0 ? (
                              <span className="font-black text-red-600">₹{inv.balanceDue.toLocaleString()}</span>
                            ) : (
                              <span className="text-slate-400 font-bold">₹0</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {inv.status === 'Paid' && (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 font-extrabold text-[11px] px-2.5 py-1 rounded-full border border-emerald-100">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                Paid
                              </span>
                            )}
                            {inv.status === 'Partially Paid' && (
                              <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 font-extrabold text-[11px] px-2.5 py-1 rounded-full border border-blue-100">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                Partially Paid
                              </span>
                            )}
                            {inv.status === 'Unpaid' && (
                              <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 font-extrabold text-[11px] px-2.5 py-1 rounded-full border border-red-100">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                                Unpaid
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="inline-flex items-center gap-2 text-slate-500">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('Invoices');
                                  setInspectedInvoice(inv);
                                }}
                                className="p-1 hover:text-slate-900 hover:bg-slate-100 rounded transition cursor-pointer"
                                title="Inspect Invoice"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  printVoucherHtml({
                                    title: `Invoice · ${inv.invoiceNo}`,
                                    subtitle: `${inv.customerName} (${inv.customerCode}) • ${inv.date}`,
                                    badge: inv.status,
                                    rows: [
                                      { label: 'Invoice No', value: inv.invoiceNo },
                                      { label: 'Customer', value: `${inv.customerName} (${inv.customerCode})` },
                                      { label: 'Cylinders', value: inv.cylinders.join(', ') || 'Standard Refill' },
                                      { label: 'Total Amount', value: `₹${inv.invoiceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
                                      { label: 'Paid Amount', value: `₹${inv.paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
                                      { label: 'Balance Due', value: `₹${inv.balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
                                    ],
                                  })
                                }
                                className="p-1 hover:text-slate-900 hover:bg-slate-100 rounded transition cursor-pointer"
                                title="Print / Download Receipt"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bottom Split: Left Box & Right Boxes */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                        Partner Cash Reconciliation
                      </h2>
                      <span className="bg-slate-100 text-slate-600 font-extrabold text-[10px] px-2 py-0.5 rounded-full">
                        Depot Shift-End
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await reloadInvoicesData();
                        triggerToast('Reconciliation status refreshed');
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-3 pt-1">
                    {cashReconciliationsList.length === 0 ? (
                      <div className="bg-[#F8FAFC] rounded-2xl p-6 border border-slate-200/80 text-center text-xs text-slate-500 font-medium">
                        No partner cash handover records yet.
                      </div>
                    ) : (
                      cashReconciliationsList.slice(0, 3).map((rec) => {
                        const hasShortfall =
                          (rec.shortfall || 0) > 0 ||
                          (rec.difference || 0) < 0 ||
                          rec.status === 'Discrepancy Found';
                        return (
                          <div
                            key={rec.id}
                            className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                              hasShortfall
                                ? 'bg-[#FFF8F8] border-red-200/90'
                                : 'bg-[#F8FAFC] border-slate-200/80'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-10 h-10 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                                  hasShortfall
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {rec.partnerCode.replace(/[^A-Z0-9]/gi, '').slice(0, 4)}
                              </div>
                              <div>
                                <div className="font-black text-slate-900 text-sm">{rec.partnerName}</div>
                                <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                                  ID: {rec.partnerCode} · {rec.breakdown?.length || 0} Cash Deliveries
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-4 text-xs">
                              <div className="text-center sm:text-right">
                                <div className="text-[10px] text-slate-400 font-bold uppercase">Reported</div>
                                <div className="font-extrabold text-slate-800">
                                  ₹{rec.cashReported.toLocaleString('en-IN')}
                                </div>
                              </div>
                              <div className="text-center sm:text-right">
                                <div className="text-[10px] text-slate-400 font-bold uppercase">Counted</div>
                                <div className="font-extrabold text-slate-900">
                                  ₹{(rec.cashReceived ?? 0).toLocaleString('en-IN')}
                                </div>
                              </div>
                              <div className="text-center sm:text-right">
                                <div className="text-[10px] text-slate-400 font-bold uppercase">Diff</div>
                                <div
                                  className={`font-extrabold ${
                                    hasShortfall ? 'text-red-600' : 'text-emerald-700'
                                  }`}
                                >
                                  {rec.shortfall < 0
                                    ? `-₹${Math.abs(rec.shortfall).toLocaleString('en-IN')}`
                                    : `₹${rec.shortfall.toLocaleString('en-IN')}`}
                                </div>
                              </div>
                              {hasShortfall ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInvestigatingCashRecord(rec);
                                    setShowInvestigateModal(true);
                                  }}
                                  className="bg-[#BC0118] hover:bg-red-800 text-white font-bold text-xs px-3 py-1 rounded-lg transition cursor-pointer shadow-2xs"
                                >
                                  Investigate
                                </button>
                              ) : (
                                <span className="bg-emerald-100 text-emerald-800 font-extrabold text-xs px-3 py-1 rounded-lg flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                  {rec.status}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-5">
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-900">Payment Methods Today</h3>
                      <span className="text-xs font-black text-[#BC0118]">Total: ₹{invoiceStats.totalCollected.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-700">Cash Collections ({invoiceStats.cashPct}%)</span>
                        <span className="text-slate-900 font-black">₹{invoiceStats.cashCollected.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
                        <div className="h-full bg-slate-800" style={{ width: `${invoiceStats.cashPct}%` }}></div>
                        <div className="h-full bg-[#E81B24]" style={{ width: `${invoiceStats.upiPct}%` }}></div>
                      </div>
                      <div className="flex items-center justify-between text-xs font-bold pt-1">
                        <span className="text-slate-700">UPI / Digital QR ({invoiceStats.upiPct}%)</span>
                        <span className="text-slate-900 font-black">₹{invoiceStats.upiCollected.toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">Customer Advances Pool</h3>
                        <p className="text-[11px] text-slate-400 font-medium">₹{invoiceStats.totalAdvances.toLocaleString('en-IN')} available across {invoiceStats.advanceCount} accounts</p>
                      </div>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-md">
                        Auto-Apply
                      </span>
                    </div>
                    <div className="space-y-2.5 divide-y divide-slate-100 pt-1">
                      {customerLedgerList.filter((c) => (c.availableAdvance || 0) > 0).length === 0 ? (
                        <div className="py-4 text-center text-xs text-slate-500 font-medium">
                          No customer advance balances available.
                        </div>
                      ) : (
                        customerLedgerList
                          .filter((c) => (c.availableAdvance || 0) > 0)
                          .slice(0, 4)
                          .map((cust) => (
                            <div key={cust.id} className="flex items-center justify-between pt-2 first:pt-1">
                              <div>
                                <div className="text-xs font-bold text-slate-900">{cust.name}</div>
                                <div className="text-[10px] text-slate-400 font-medium">
                                  {cust.customerCode} · Advance Credit
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-xs font-black text-emerald-600">
                                  ₹{cust.availableAdvance.toLocaleString('en-IN')}
                                </div>
                                <div className="text-[10px] text-slate-400 font-medium">Next bill priority</div>
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: CASH RECONCILIATION TAB                               */}
          {/* ========================================================= */}
          {activeTab === 'Cash Reconciliation' && (
            <div className="space-y-5">
              {/* Filter Controls Bar */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-wrap">
                  {/* Search input */}
                  <div className="relative min-w-[280px] flex-1">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={cashSearchQuery}
                      onChange={(e) => setCashSearchQuery(e.target.value)}
                      placeholder="Search reconciliation ID or partner name..."
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9.5 pr-4 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />
                  </div>

                  {/* Date range */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => reloadInvoicesData().then(() => triggerToast('Refreshed current period records'))}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between gap-2 shadow-2xs cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>Current Period</span>
                      </div>
                    </button>
                  </div>

                  {/* Partner dropdown */}
                  <div className="relative">
                    <select
                      value={cashPartnerFilter}
                      onChange={(e) => setCashPartnerFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Delivery Partners">All Delivery Partners</option>
                      {partnerOptions.map((p) => (
                        <option key={p.code} value={p.name}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Statuses dropdown */}
                  <div className="relative">
                    <select
                      value={cashStatusFilter}
                      onChange={(e) => setCashStatusFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Statuses">All Statuses</option>
                      <option value="Pending Verification">Pending Verification</option>
                      <option value="Verified">Verified</option>
                      <option value="Discrepancy Found">Discrepancy Found</option>
                      <option value="Under Investigation">Under Investigation</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Reset Filters button */}
                <div className="flex items-center gap-2 shrink-0 self-end lg:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setCashSearchQuery('');
                      setCashPartnerFilter('All Delivery Partners');
                      setCashStatusFilter('All Statuses');
                      triggerToast('Reconciliation filters reset');
                    }}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition cursor-pointer px-2 py-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Filters</span>
                  </button>
                </div>
              </div>

              {/* Main Content Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left: Table Container */}
                <div className={`${inspectedCashRecord ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 transition-all space-y-4`}>
                  {/* Table Card Header */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                        Cash Handover Records
                      </h2>
                      <p className="text-xs text-slate-500 font-medium mt-0.5">
                        Review reported collections, confirm physical cash received, and investigate differences.
                      </p>
                    </div>
                    <span className="bg-slate-100 text-slate-600 font-bold text-xs px-2.5 py-0.5 rounded-full border border-slate-200">
                      {cashReconciliationsList.length} Entries
                    </span>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                          <th className="py-3.5 px-3 whitespace-nowrap">DELIVERY PARTNER ID</th>
                          <th className="py-3.5 px-3 whitespace-nowrap">COLLECTION DATE</th>
                          <th className="py-3.5 px-3 whitespace-nowrap">DELIVERY PARTNER</th>
                          <th className="py-3.5 px-3 text-right whitespace-nowrap">CASH REPORTED</th>
                          <th className="py-3.5 px-3 text-right whitespace-nowrap">CASH RECEIVED</th>
                          <th className="py-3.5 px-3 text-center whitespace-nowrap">DIFFERENCE</th>
                          <th className="py-3.5 px-3 whitespace-nowrap">STATUS</th>
                          <th className="py-3.5 px-3 text-center whitespace-nowrap">ACTIONS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                        {paginateItems(filteredCashReconciliations, cashRecPage, cashRecPageSize).items.map((rec) => {
                          const isInspected = inspectedCashRecord?.id === rec.id;

                          return (
                            <tr
                              key={rec.id}
                              onClick={() => {
                                setInspectedCashRecord(rec);
                                if (rec.cashCounted !== undefined) {
                                  setCashCountedInput(rec.cashCounted.toLocaleString('en-IN'));
                                }
                                if (rec.discrepancyNotes) {
                                  setDiscrepancyMemoInput(rec.discrepancyNotes);
                                }
                              }}
                              className={`transition cursor-pointer ${
                                isInspected
                                  ? 'bg-[#FFF8F8] hover:bg-[#FFF2F2]'
                                  : 'hover:bg-slate-50/80'
                              }`}
                            >
                              {/* Reconciliation ID */}
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  {isInspected && (
                                    <span className="w-1.5 h-3.5 bg-red-600 rounded-full inline-block"></span>
                                  )}
                                  <span
                                    className={`font-black ${
                                      isInspected || rec.reconciliationId === 'CASH-20261016-001'
                                        ? 'text-[#BC0118]'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    {rec.reconciliationId}
                                  </span>
                                </div>
                              </td>

                              {/* Collection Date */}
                              <td className="py-3.5 px-3 text-slate-600 font-semibold whitespace-nowrap">
                                {rec.collectionDate}
                              </td>

                              {/* Delivery Partner */}
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-2.5">
                                  <div
                                    className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${rec.partnerAvatarBg} ${rec.partnerAvatarText}`}
                                  >
                                    {rec.partnerInitials}
                                  </div>
                                  <div>
                                    <div className="font-extrabold text-slate-900 leading-tight">
                                      {rec.partnerName}
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-medium">
                                      {rec.partnerCode}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Cash Reported */}
                              <td className="py-3.5 px-3 text-right font-black text-slate-900 whitespace-nowrap">
                                ₹{rec.cashReported.toLocaleString('en-IN')}
                              </td>

                              {/* Cash Received */}
                              <td className="py-3.5 px-3 text-right font-black whitespace-nowrap">
                                {rec.cashReceived === null ? (
                                  <span className="text-slate-400 font-semibold">—</span>
                                ) : rec.difference === 0 ? (
                                  <span className="text-emerald-600">
                                    ₹{rec.cashReceived.toLocaleString('en-IN')}
                                  </span>
                                ) : (
                                  <span className="text-slate-900">
                                    ₹{rec.cashReceived.toLocaleString('en-IN')}
                                  </span>
                                )}
                              </td>

                              {/* Difference */}
                              <td className="py-3.5 px-3 text-center whitespace-nowrap">
                                {rec.difference === null ? (
                                  <span className="bg-blue-50/70 text-slate-600 border border-slate-200 text-[11px] font-semibold px-2 py-0.5 rounded">
                                    Pending
                                  </span>
                                ) : rec.difference === 0 ? (
                                  <span className="text-slate-700 font-semibold">₹0</span>
                                ) : (
                                  <span className="text-[#BC0118] font-black">
                                    -₹{Math.abs(rec.difference).toLocaleString('en-IN')}
                                  </span>
                                )}
                              </td>

                              {/* Status */}
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                {rec.status === 'Pending Verification' && (
                                  <span className="inline-flex items-center gap-1.5 bg-[#FEF3C7] text-[#B45309] font-bold text-[11px] px-2.5 py-1 rounded-full border border-amber-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                    Pending Verification
                                  </span>
                                )}
                                {rec.status === 'Verified' && (
                                  <span className="inline-flex items-center gap-1.5 bg-[#DCFCE7] text-[#15803D] font-bold text-[11px] px-2.5 py-1 rounded-full border border-emerald-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                    Verified
                                  </span>
                                )}
                                {rec.status === 'Discrepancy Found' && (
                                  <span className="inline-flex items-center gap-1.5 bg-[#FEE2E2] text-[#B91C1C] font-bold text-[11px] px-2.5 py-1 rounded-full border border-red-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                                    Discrepancy Found
                                  </span>
                                )}
                                {rec.status === 'Under Investigation' && (
                                  <span className="inline-flex items-center gap-1.5 bg-[#DBEAFE] text-[#1D4ED8] font-bold text-[11px] px-2.5 py-1 rounded-full border border-blue-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                    Under Investigation
                                  </span>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="py-3.5 px-3 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center justify-center gap-1 text-slate-400">
                                  <button
                                    type="button"
                                    onClick={() => setInspectedCashRecord(rec)}
                                    title="View Record"
                                    className="p-1 hover:text-slate-800 transition cursor-pointer"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => triggerToast(`Actions for ${rec.reconciliationId}`)}
                                    title="More Options"
                                    className="p-1 hover:text-slate-800 transition cursor-pointer"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {(() => {
                    const crPage = paginateItems(filteredCashReconciliations, cashRecPage, cashRecPageSize);
                    const crNums = getVisiblePageNumbers(crPage.currentPage, crPage.totalPages);
                    return (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs text-slate-500">
                        <div className="flex items-center gap-2">
                          <span>Showing {crPage.startIndex} to {crPage.endIndex} of {crPage.totalItems} records</span>
                          <span>•</span>
                          <div className="flex items-center gap-1.5">
                            <span>Rows per page:</span>
                            <div className="relative">
                              <select
                                value={cashRecPageSize}
                                onChange={(e) => {
                                  setCashRecPageSize(Number(e.target.value));
                                  setCashRecPage(1);
                                }}
                                className="bg-white border border-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded-md appearance-none pr-5 text-xs focus:outline-none cursor-pointer"
                              >
                                <option value={10}>10</option>
                                <option value={25}>25</option>
                                <option value={50}>50</option>
                              </select>
                              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 font-bold">
                          <button
                            type="button"
                            disabled={crPage.currentPage <= 1}
                            onClick={() => setCashRecPage(Math.max(1, crPage.currentPage - 1))}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed text-xs"
                          >
                            Previous
                          </button>
                          {crNums.map((p, idx) =>
                            p === 'ellipsis' ? (
                              <span key={`cr-el-${idx}`} className="px-1.5 text-slate-400">...</span>
                            ) : (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setCashRecPage(p)}
                                className={`px-3 py-1 rounded-lg text-xs transition cursor-pointer ${
                                  p === crPage.currentPage
                                    ? 'bg-[#BC0118] text-white font-black shadow-xs'
                                    : 'border border-slate-200 hover:bg-slate-50 text-slate-600'
                                }`}
                              >
                                {p}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            disabled={crPage.currentPage >= crPage.totalPages}
                            onClick={() => setCashRecPage(Math.min(crPage.totalPages, crPage.currentPage + 1))}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed text-xs"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Right Inspection Flyout */}
                {inspectedCashRecord && (
                  <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4 animate-in fade-in duration-200">
                    {/* Header */}
                    <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                          <Banknote className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-black text-slate-900 tracking-tight">
                              {inspectedCashRecord.reconciliationId}
                            </h3>
                            {inspectedCashRecord.status === 'Discrepancy Found' && (
                              <span className="bg-red-100 text-red-700 text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-red-200">
                                Discrepancy Found
                              </span>
                            )}
                            {inspectedCashRecord.status === 'Verified' && (
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-emerald-200">
                                Verified
                              </span>
                            )}
                            {inspectedCashRecord.status === 'Pending Verification' && (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-amber-200">
                                Pending
                              </span>
                            )}
                            {inspectedCashRecord.status === 'Under Investigation' && (
                              <span className="bg-blue-100 text-blue-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md border border-blue-200">
                                Under Investigation
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 font-semibold mt-0.5">
                            Physical Handover Audit &amp; Verification
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setInspectedCashRecord(null)}
                        className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                        title="Close Flyout"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* SECTION A: HANDOVER INFORMATION */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] sm:text-[11px] font-black text-slate-500 uppercase tracking-wider">
                          SECTION A: HANDOVER INFORMATION
                        </span>
                        <button
                          type="button"
                          onClick={() => triggerToast(`Viewing settlement ${inspectedCashRecord.settlementRef}`)}
                          className="text-[11px] font-bold text-[#BC0118] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <span>Settlement Ref {inspectedCashRecord.settlementRef}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="bg-[#F8FAFC] rounded-2xl p-3.5 border border-slate-200/80">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <span className="text-[11px] font-medium text-slate-400 block">
                              Delivery Partner
                            </span>
                            <span className="text-xs sm:text-sm font-extrabold text-slate-900 block mt-0.5 leading-tight">
                              {inspectedCashRecord.partnerName} ({inspectedCashRecord.partnerCode})
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 block mt-0.5">
                              Vehicle: {inspectedCashRecord.vehicle}
                            </span>

                            <span className="text-[11px] font-medium text-slate-400 block mt-3">
                              Shift Route
                            </span>
                            <span className="text-xs sm:text-sm font-extrabold text-slate-900 block mt-0.5 leading-tight">
                              {inspectedCashRecord.route}
                            </span>
                          </div>

                          <div>
                            <span className="text-[11px] font-medium text-slate-400 block">
                              Handover Timestamp
                            </span>
                            <span className="text-xs sm:text-sm font-extrabold text-slate-900 block mt-0.5 leading-tight">
                              {inspectedCashRecord.timestamp}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 block mt-0.5">
                              Depot: {inspectedCashRecord.depot}
                            </span>

                            <span className="text-[11px] font-medium text-slate-400 block mt-3">
                              Invoices In Cash Batch
                            </span>
                            <span className="text-xs sm:text-sm font-extrabold text-slate-900 block mt-0.5 leading-tight">
                              {inspectedCashRecord.invoicesBatchText}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* SECTION B: REPORTED CASH BREAKDOWN */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] sm:text-[11px] font-black text-slate-500 uppercase tracking-wider">
                          SECTION B: REPORTED CASH BREAKDOWN
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          Automated Field Ingestion
                        </span>
                      </div>

                      <div className="rounded-2xl border border-slate-200/90 overflow-hidden bg-white">
                        <div className="bg-[#F0F5FF] px-4 py-2 flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                          <span className="w-1/2">Ref &amp; Customer</span>
                          <span className="w-1/4 text-center">Time</span>
                          <span className="w-1/4 text-right">Collected</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {inspectedCashRecord.breakdown.map((item, idx) => (
                            <div key={idx} className="px-4 py-2.5 flex items-center justify-between text-xs">
                              <div className="w-1/2">
                                <div className="font-extrabold text-slate-900">{item.paymentRef}</div>
                                <div className="text-[10px] text-slate-500 font-medium">
                                  {item.invoiceNo} • {item.customerName}
                                </div>
                              </div>
                              <div className="w-1/4 text-center text-slate-600 font-medium text-xs">
                                {item.time}
                              </div>
                              <div className="w-1/4 text-right font-black text-slate-900 text-xs">
                                ₹{item.amount.toLocaleString('en-IN')}
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="bg-[#EFF6FF] px-4 py-2.5 flex items-center justify-between border-t border-blue-100">
                          <span className="text-xs font-bold text-slate-800">Total Reported Cash</span>
                          <span className="text-xs font-black text-slate-900">
                            ₹{inspectedCashRecord.totalReportedCash.toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* SECTION C: PHYSICAL VERIFICATION */}
                    <div className="space-y-2.5">
                      <div className="text-[10px] sm:text-[11px] font-black text-slate-500 uppercase tracking-wider">
                        SECTION C: PHYSICAL VERIFICATION
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        {/* Reported */}
                        <div className="bg-white border border-slate-200/90 rounded-xl p-2.5 sm:p-3">
                          <span className="text-[10px] font-bold text-slate-400 block">Reported</span>
                          <span className="text-sm sm:text-base font-black text-slate-900 block mt-0.5">
                            ₹{inspectedCashRecord.cashReported.toLocaleString('en-IN')}
                          </span>
                        </div>

                        {/* Cash Counted */}
                        <div className="bg-white border border-slate-200/90 rounded-xl p-2.5 sm:p-3">
                          <span className="text-[10px] font-bold text-slate-500 block">Cash Counted</span>
                          <div className="mt-0.5 border border-slate-300 rounded-lg px-2 py-1 bg-white flex items-center gap-1">
                            <span className="text-xs font-bold text-slate-500">₹</span>
                            <input
                              type="text"
                              value={cashCountedInput}
                              onChange={(e) => setCashCountedInput(e.target.value)}
                              className="w-full text-xs sm:text-sm font-black text-slate-900 focus:outline-none"
                            />
                          </div>
                        </div>

                        {/* Shortfall */}
                        <div className="bg-[#FEE2E2] border border-red-100 rounded-xl p-2.5 sm:p-3">
                          <span className="text-[10px] font-bold text-red-600 block">Shortfall</span>
                          <span className="text-sm sm:text-base font-black text-red-600 block mt-0.5">
                            {inspectedCashRecord.shortfall < 0
                              ? `-₹${Math.abs(inspectedCashRecord.shortfall).toLocaleString('en-IN')}`
                              : `₹${(inspectedCashRecord.shortfall || 0).toLocaleString('en-IN')}`}
                          </span>
                        </div>
                      </div>

                      {/* Discrepancy Notes / Verification Memo */}
                      <div className="space-y-1">
                        <label className="text-[10px] sm:text-xs font-bold text-slate-600 block">
                          Discrepancy Notes / Verification Memo <span className="text-red-500">*</span>
                        </label>
                        <textarea
                          rows={3}
                          value={discrepancyMemoInput}
                          onChange={(e) => setDiscrepancyMemoInput(e.target.value)}
                          className="w-full bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-3 text-xs text-slate-800 font-medium leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>

                    {/* SECTION D: INVESTIGATION WORKFLOW */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] sm:text-[11px] font-black text-slate-500 uppercase tracking-wider">
                          SECTION D: INVESTIGATION WORKFLOW
                        </span>
                        <span className="bg-[#EFF6FF] text-[#2563EB] text-[10px] font-extrabold px-2 py-0.5 rounded border border-blue-200">
                          {inspectedCashRecord.statusBadgeText}
                        </span>
                      </div>

                      <div className="bg-[#F8FAFC] rounded-2xl p-3.5 border border-slate-200/80 space-y-3">
                        <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-200/60">
                          <span className="text-slate-500 font-medium">Depot Cashier:</span>
                          <span className="font-extrabold text-slate-900">{inspectedCashRecord.cashierName}</span>
                        </div>

                        {/* Timeline */}
                        <div className="space-y-2.5">
                          {inspectedCashRecord.investigationSteps.map((step, idx) => (
                            <div key={idx} className="flex items-start gap-2.5">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 mt-1 ${
                                  step.isFlagged ? 'bg-red-600' : 'bg-slate-500'
                                }`}
                              ></span>
                              <div>
                                <div
                                  className={`text-xs font-bold leading-tight ${
                                    step.isFlagged ? 'text-red-600' : 'text-slate-800'
                                  }`}
                                >
                                  {step.title}
                                </div>
                                <div className="text-[10px] text-slate-400 font-medium mt-0.5">
                                  {step.subtitle}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Depot Policy */}
                        <div className="bg-white rounded-xl p-3 border border-slate-200/90 flex items-start gap-2.5 text-[11px]">
                          <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          <p className="text-slate-600 font-medium leading-relaxed">
                            <strong className="text-slate-800 font-bold">Depot Policy:</strong> Confirmed cash shortfall does not automatically deduct partner earnings without supervisory settlement sign-off.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Buttons */}
                    <div className="flex items-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          printVoucherHtml({
                            title: `Cash Handover · ${inspectedCashRecord.reconciliationId}`,
                            subtitle: `${inspectedCashRecord.partnerName} (${inspectedCashRecord.partnerCode}) • ${inspectedCashRecord.collectionDate}`,
                            badge: inspectedCashRecord.status,
                            rows: [
                              { label: 'Reconciliation ID', value: inspectedCashRecord.reconciliationId },
                              { label: 'Settlement Ref', value: inspectedCashRecord.settlementRef },
                              { label: 'Expected Cash', value: `₹${inspectedCashRecord.cashReported.toLocaleString('en-IN')}` },
                              { label: 'Counted / Received', value: `₹${(inspectedCashRecord.cashReceived ?? 0).toLocaleString('en-IN')}` },
                              { label: 'Shortfall', value: `₹${inspectedCashRecord.shortfall.toLocaleString('en-IN')}` },
                            ],
                          })
                        }
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-extrabold text-xs px-3.5 py-2.5 rounded-xl shadow-2xs transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <FileDown className="w-4 h-4 text-slate-600 shrink-0" />
                        <span>Handover PDF</span>
                      </button>

                      {inspectedCashRecord.status === 'Verified' ? (
                        <div className="flex-1 bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-2xs">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>Vault Cash Verified &amp; Signed Off</span>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={handleVerifyCashRecord}
                            className="flex-1 min-w-0 bg-[#059669] hover:bg-emerald-700 active:scale-98 text-white font-extrabold text-xs py-2.5 px-3 rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>Verify &amp; Sign Off Vault Cash</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleFlagCashDiscrepancy(
                                inspectedCashRecord.id,
                                inspectedCashRecord.reconciliationId,
                                discrepancyMemoInput.trim() ||
                                  `Cash discrepancy flagged for ${inspectedCashRecord.reconciliationId}`
                              )
                            }
                            className="border border-red-200 hover:bg-red-50 text-[#BC0118] font-bold text-xs py-2.5 px-3 rounded-xl transition cursor-pointer whitespace-nowrap"
                          >
                            Flag Diff
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: CUSTOMER LEDGER TAB                                   */}
          {/* ========================================================= */}
          {activeTab === 'Customer Ledger' && (
            activeCustomerLedgerId ? (
              /* INDIVIDUAL CUSTOMER LEDGER PAGE (media_1794891492345_27e4eee1.png) */
              <div className="space-y-5">
                {/* Secondary Breadcrumbs & Back Row */}
                <div className="flex items-center justify-between text-xs font-semibold">
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <Link href="/admin/invoices-payments" className="hover:text-slate-800 transition">
                      Invoices &amp; Payments
                    </Link>
                    <span>&gt;</span>
                    <button
                      type="button"
                      onClick={() => setActiveCustomerLedgerId(null)}
                      className="hover:text-slate-800 transition cursor-pointer"
                    >
                      Customer Ledger
                    </button>
                    <span>&gt;</span>
                    <span className="font-bold text-slate-900">
                      {currentLedgerCustomer?.name} ({currentLedgerCustomer?.customerCode})
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveCustomerLedgerId(null)}
                    className="text-[#BC0118] hover:text-red-800 font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Back to Customer Ledger</span>
                  </button>
                </div>

                {/* Customer Profile Card */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-4">
                    {/* Dark navy square avatar RK */}
                    <div className="w-14 h-14 rounded-xl bg-[#1E293B] text-white font-extrabold text-lg flex items-center justify-center shrink-0 tracking-wide shadow-2xs">
                      {currentLedgerCustomer?.name?.split(' ').map((n) => n[0]).join('').slice(0, 2) || 'RK'}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-xl font-black text-slate-900 tracking-tight">
                          {currentLedgerCustomer?.name}
                        </h2>
                        <span className="bg-slate-100 text-slate-700 font-bold text-xs px-2.5 py-0.5 rounded-md border border-slate-200/80">
                          {currentLedgerCustomer?.customerCode}
                        </span>
                        <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                          Active Account
                        </span>
                        <span className="bg-slate-100 text-slate-600 font-medium text-xs px-2.5 py-0.5 rounded-md">
                          {currentLedgerCustomer?.category || 'Domestic Consumer'}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <span>{currentLedgerCustomer?.phone}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{currentLedgerCustomer?.address || 'Plot 14, Anna Nagar 2nd St, Madurai'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-slate-400" />
                          <span>{currentLedgerCustomer?.partnerVehicle || 'DP-001 (Van 04)'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Buttons */}
                  <div className="flex items-center gap-2.5 shrink-0 self-end lg:self-center">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentLedgerCustomer) return;
                          downloadCsv(
                            `statement_${currentLedgerCustomer.customerCode}.csv`,
                            ['Customer', 'Code', 'Total Invoiced', 'Payments Received', 'Outstanding Balance', 'Advance'],
                            [
                              [
                                currentLedgerCustomer.name,
                                currentLedgerCustomer.customerCode,
                                currentLedgerCustomer.totalInvoiced,
                                currentLedgerCustomer.paymentsReceived,
                                currentLedgerCustomer.outstandingBalance,
                                currentLedgerCustomer.availableAdvance,
                              ],
                            ]
                          );
                          triggerToast(`Exported statement for ${currentLedgerCustomer.name}`);
                        }}
                        className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs px-3.5 py-2.5 rounded-xl shadow-2xs transition flex items-center gap-2 cursor-pointer"
                      >
                        <span>Export Statement</span>
                        <Download className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    </div>

                    <Link
                      href="/admin/customers"
                      className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>View Customer Profile</span>
                      <ExternalLink className="w-3.5 h-3.5 stroke-[2.5]" />
                    </Link>
                  </div>
                </div>

                {/* 4 Financial Summary KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  {/* Card 1: TOTAL OUTSTANDING AMOUNT */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 border-l-4 border-l-[#BC0118] flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        TOTAL OUTSTANDING AMOUNT
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-red-50 text-[#BC0118] flex items-center justify-center">
                        <Wallet className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="text-2xl font-black text-[#BC0118] tracking-tight">
                        ₹{(currentLedgerCustomer?.outstandingBalance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-1 leading-snug">
                        Total unpaid balance across all unpaid and partially paid invoices
                      </p>
                    </div>
                  </div>

                  {/* Card 2: TOTAL AMOUNT PAID */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 border-l-4 border-l-emerald-600 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        TOTAL AMOUNT PAID
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <Banknote className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="text-2xl font-black text-emerald-700 tracking-tight">
                        ₹{(currentLedgerCustomer?.totalAmountPaid ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-1 leading-snug">
                        Total customer payments received during the selected statement period
                      </p>
                    </div>
                  </div>

                  {/* Card 3: PAID INVOICES */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        PAID INVOICES
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="text-2xl font-black text-slate-900 tracking-tight">
                        {currentLedgerCustomer?.paidInvoicesCount ?? 1}
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-1 leading-snug">
                        Number of invoices fully paid during the selected statement period
                      </p>
                    </div>
                  </div>

                  {/* Card 4: TOTAL PENDING INVOICES */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                        TOTAL PENDING INVOICES
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                        <ClipboardList className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="text-2xl font-black text-slate-900 tracking-tight">
                        {currentLedgerCustomer?.pendingInvoicesCount ?? 2}
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-1 leading-snug">
                        Number of invoices that are unpaid or partially paid during the selected statement period
                      </p>
                    </div>
                  </div>
                </div>

                {/* Statement Filter Controls */}
                <div className="space-y-2">
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-wrap">
                      {/* Date Range Picker */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => reloadInvoicesData().then(() => triggerToast('Statement refreshed'))}
                          className="w-full sm:w-auto bg-[#F8FAFC] border border-slate-200 hover:bg-slate-50 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between gap-2.5 shadow-2xs cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span>Current Period</span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      </div>

                      {/* Transaction Type Filter */}
                      <div className="relative">
                        <select
                          value={individualTxFilter}
                          onChange={(e) => setIndividualTxFilter(e.target.value)}
                          className="w-full sm:w-auto bg-[#F8FAFC] border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                        >
                          <option value="All Transactions">All Transactions</option>
                          <option value="Invoice Created">Invoice Created</option>
                          <option value="Payment Received">Payment Received</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>

                      {/* Search Input */}
                      <div className="relative min-w-[280px] flex-1">
                        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={individualTxSearch}
                          onChange={(e) => setIndividualTxSearch(e.target.value)}
                          placeholder="Search transaction reference, invoice ID..."
                          className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9.5 pr-4 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>

                    {/* Reset and Apply Filters */}
                    <div className="flex items-center gap-3 shrink-0 self-end lg:self-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setIndividualTxFilter('All Transactions');
                          setIndividualTxSearch('');
                          triggerToast('Filters reset to default');
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800 transition cursor-pointer px-2 py-1"
                      >
                        Reset
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerToast('Filters applied')}
                        className="bg-[#1E293B] hover:bg-slate-800 text-white font-bold text-xs px-3.5 py-2 rounded-xl shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Filter className="w-3.5 h-3.5" />
                        <span>Apply Filters</span>
                      </button>
                    </div>
                  </div>

                  {/* Micro Info Status Bar */}
                  <div className="flex items-center justify-between text-xs px-1">
                    <div className="flex items-center gap-1.5 text-slate-500 font-medium text-[11px]">
                      <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Derived from immutable agency ledger · FIFO Principle Enforced</span>
                    </div>
                    <div className="text-slate-500 font-semibold text-[11px]">
                      Showing {currentLedgerCustomer?.transactions?.length ?? 4} of {currentLedgerCustomer?.transactions?.length ?? 4} entries
                    </div>
                  </div>
                </div>

                {/* Transaction History Table Card */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-4">
                  {/* Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                        Transaction History
                      </h3>
                      <p className="text-xs text-slate-500 font-medium">
                        Complete financial activity and running balance audit for {currentLedgerCustomer?.name} ({currentLedgerCustomer?.customerCode})
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 bg-red-50 text-[#BC0118] border border-red-200 text-xs font-bold px-2.5 py-1 rounded-lg self-start sm:self-auto">
                      <RefreshCw className="w-3 h-3 text-[#BC0118]" />
                      <span>FIFO Principle Enforced</span>
                    </div>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                          <th className="py-3.5 px-3 whitespace-nowrap">DATE &amp; TIME</th>
                          <th className="py-3.5 px-3 whitespace-nowrap">REFERENCE</th>
                          <th className="py-3.5 px-3 whitespace-nowrap">TRANSACTION TYPE</th>
                          <th className="py-3.5 px-3 whitespace-nowrap">DESCRIPTION</th>
                          <th className="py-3.5 px-3 text-right whitespace-nowrap">DEBIT (₹)</th>
                          <th className="py-3.5 px-3 text-right whitespace-nowrap">CREDIT (₹)</th>
                          <th className="py-3.5 px-3 text-right whitespace-nowrap">RUNNING BALANCE (₹)</th>
                          <th className="py-3.5 px-3 text-right whitespace-nowrap">ACTIONS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                        {currentLedgerCustomer?.transactions
                          ?.filter((tx) => {
                            if (individualTxFilter !== 'All Transactions') {
                              if (individualTxFilter === 'Invoice Created' && tx.type !== 'Invoice Created' && tx.type !== 'Invoice') return false;
                              if (individualTxFilter === 'Payment Received' && tx.type !== 'Payment Received' && tx.type !== 'Payment') return false;
                            }
                            if (individualTxSearch.trim()) {
                              const q = individualTxSearch.toLowerCase();
                              return (
                                tx.reference.toLowerCase().includes(q) ||
                                tx.description.toLowerCase().includes(q)
                              );
                            }
                            return true;
                          })
                          .map((tx, idx) => {
                            const isInvoice = tx.type === 'Invoice Created' || tx.type === 'Invoice';
                            return (
                              <tr key={idx} className="hover:bg-slate-50/80 transition">
                                {/* Date & Time */}
                                <td className="py-3.5 px-3 whitespace-nowrap font-medium text-slate-600">
                                  {tx.dateTime || tx.date}
                                </td>

                                {/* Reference */}
                                <td className="py-3.5 px-3 whitespace-nowrap font-bold">
                                  <span className={isInvoice ? 'text-[#BC0118]' : 'text-emerald-600'}>
                                    {tx.reference}
                                  </span>
                                </td>

                                {/* Transaction Type */}
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  {isInvoice ? (
                                    <span className="inline-block bg-red-50 text-[#BC0118] border border-red-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                      Invoice Created
                                    </span>
                                  ) : (
                                    <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                      Payment Received
                                    </span>
                                  )}
                                </td>

                                {/* Description */}
                                <td className="py-3.5 px-3 text-slate-600 max-w-[340px] truncate font-medium">
                                  {tx.description}
                                </td>

                                {/* Debit */}
                                <td className="py-3.5 px-3 text-right whitespace-nowrap font-black text-slate-900">
                                  {tx.debit !== null && tx.debit !== undefined ? `₹${tx.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                                </td>

                                {/* Credit */}
                                <td className="py-3.5 px-3 text-right whitespace-nowrap font-black text-emerald-700">
                                  {tx.credit !== null && tx.credit !== undefined ? `₹${tx.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                                </td>

                                {/* Running Balance */}
                                <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                  <span className="font-black text-slate-900 block">
                                    ₹{(tx.runningBalance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </span>
                                  {tx.note && (
                                    <span className="text-[10px] text-slate-400 font-medium block">
                                      {tx.note}
                                    </span>
                                  )}
                                </td>

                                {/* Actions */}
                                <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => triggerToast(`Opening ${tx.actionText || (isInvoice ? 'Invoice' : 'Receipt')} for ${tx.reference}...`)}
                                    className="text-[#BC0118] hover:underline font-bold text-xs cursor-pointer"
                                  >
                                    {tx.actionText || (isInvoice ? 'View Invoice' : 'View Receipt')}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>

                  {/* Automated FIFO Allocation Breakdown Box */}
                  <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-200/90 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-slate-800 mb-2">
                      <GitBranch className="w-3.5 h-3.5 text-slate-500" />
                      <span>
                        Automated FIFO Allocation Summary for {currentLedgerCustomer?.name || 'Customer'}:
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                        <span className="text-slate-600">
                          Total Paid: <strong className="text-slate-900">₹{(currentLedgerCustomer?.paymentsReceived ?? 0).toLocaleString('en-IN')}</strong>{' '}
                          <span className="text-slate-500 font-normal">({currentLedgerCustomer?.paidInvoicesCount ?? 0} cleared bills)</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0"></span>
                        <span className="text-slate-600">
                          Pending Bills: <strong className="text-slate-900">{currentLedgerCustomer?.pendingInvoicesCount ?? 0}</strong>{' '}
                          <span className="text-slate-500 font-normal">(FIFO oldest-first order)</span>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#BC0118] shrink-0"></span>
                        <span className="text-slate-600">
                          Current Customer Outstanding: <strong className="text-[#BC0118]">₹{(currentLedgerCustomer?.outstandingBalance ?? 0).toLocaleString('en-IN')}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Movements Summary Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs">
                    <div className="font-black text-slate-900 uppercase tracking-wider text-[11px]">
                      TOTAL STATEMENT PERIOD MOVEMENTS:
                    </div>
                    <div className="flex items-center gap-6 sm:gap-10 font-bold">
                      <div>
                        <span className="text-slate-900 font-black text-sm">
                          ₹{(currentLedgerCustomer?.totalInvoiced ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="text-emerald-700 font-black text-sm">
                          ₹{(currentLedgerCustomer?.paymentsReceived ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[#BC0118] font-black text-sm">
                          ₹{(currentLedgerCustomer?.outstandingBalance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                        <span className="text-slate-500 font-semibold text-xs">Total Outstanding</span>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Filter Controls Bar */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-wrap">
                  {/* Search input */}
                  <div className="relative min-w-[320px] flex-1">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={ledgerSearchQuery}
                      onChange={(e) => setLedgerSearchQuery(e.target.value)}
                      placeholder="Search for customer Id, Customer Name, Phone Number"
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9.5 pr-4 py-2 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    />
                  </div>

                  {/* Partner dropdown */}
                  <div className="relative">
                    <select
                      value={ledgerPartnerFilter}
                      onChange={(e) => setLedgerPartnerFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="All Partners">All Partners</option>
                      {partnerOptions.map((p) => (
                        <option key={p.code} value={p.name}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                      <option value="Unassigned">Unassigned</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Balance dropdown */}
                  <div className="relative">
                    <select
                      value={ledgerBalanceFilter}
                      onChange={(e) => setLedgerBalanceFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="Balance: All">Balance: All</option>
                      <option value="Outstanding Only">Has Balance (&gt; ₹0)</option>
                      <option value="Settled Only">Settled (₹0)</option>
                      <option value="Advance Available Only">Advance Available</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {/* Status dropdown */}
                  <div className="relative">
                    <select
                      value={ledgerStatusFilter}
                      onChange={(e) => setLedgerStatusFilter(e.target.value)}
                      className="w-full sm:w-auto bg-white border border-slate-200 hover:bg-slate-50 pl-3.5 pr-8 py-2 rounded-xl text-xs font-semibold text-slate-700 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer shadow-2xs"
                    >
                      <option value="Active">Active</option>
                      <option value="All Statuses">All Statuses</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {/* Reset Filters button */}
                <div className="flex items-center gap-2 shrink-0 self-end lg:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setLedgerSearchQuery('');
                      setLedgerPartnerFilter('All Partners');
                      setLedgerBalanceFilter('Balance: All');
                      setLedgerStatusFilter('Active');
                      triggerToast('Customer ledger filters reset');
                    }}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition cursor-pointer px-2 py-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Filters</span>
                  </button>
                </div>
              </div>

              {/* Customer Accounts Main Table Card */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-4">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                      Customer Accounts
                    </h2>
                    <span className="bg-[#EEF2FF] text-[#3730A3] font-bold text-xs px-2.5 py-0.5 rounded-full border border-indigo-100">
                      {customerLedgerList.length} Registered
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">
                    Comprehensive billing ledger balances derived from chronological transactions.
                  </p>
                </div>

                {/* Table */}
                <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                        <th className="py-3.5 px-3 whitespace-nowrap">CUSTOMER NAME &amp; ID</th>
                        <th className="py-3.5 px-3 whitespace-nowrap">PHONE NUMBER</th>
                        <th className="py-3.5 px-3 whitespace-nowrap">ASSIGNED PARTNER</th>
                        <th className="py-3.5 px-3 text-right whitespace-nowrap">TOTAL INVOICED</th>
                        <th className="py-3.5 px-3 text-right whitespace-nowrap">PAYMENTS RECEIVED</th>
                        <th className="py-3.5 px-3 text-right whitespace-nowrap">OUTSTANDING BALANCE</th>
                        <th className="py-3.5 px-3 text-right whitespace-nowrap">AVAILABLE ADVANCE</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">STATUS</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                      {paginateItems(filteredLedgerCustomers, ledgerPage, ledgerPageSize).items.map((cust) => (
                        <tr
                          key={cust.id}
                          className="hover:bg-slate-50/80 transition"
                        >
                          {/* Customer Name & ID */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="font-extrabold text-slate-900 leading-tight">
                              {cust.name}
                            </div>
                            <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                              {cust.customerCode}
                            </div>
                          </td>

                          {/* Phone Number */}
                          <td className="py-3.5 px-3 text-slate-600 font-semibold whitespace-nowrap">
                            {cust.phone}
                          </td>

                          {/* Assigned Partner */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {cust.assignedPartner === 'Unassigned' ? (
                              <span className="text-slate-400 font-medium">Unassigned</span>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-800">{cust.assignedPartner}</span>
                                {cust.assignedPartnerCode && (
                                  <span className="text-[11px] text-slate-400 font-medium">
                                    ({cust.assignedPartnerCode})
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Total Invoiced */}
                          <td className="py-3.5 px-3 text-right font-black text-slate-900 whitespace-nowrap">
                            ₹{(cust.totalInvoiced ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>

                          {/* Payments Received */}
                          <td className="py-3.5 px-3 text-right font-black text-slate-900 whitespace-nowrap">
                            ₹{(cust.paymentsReceived ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>

                          {/* Outstanding Balance */}
                          <td className="py-3.5 px-3 text-right font-black whitespace-nowrap">
                            {(cust.outstandingBalance ?? 0) > 0 ? (
                              <span className="text-[#BC0118]">
                                ₹{(cust.outstandingBalance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </span>
                            ) : (
                              <span className="text-slate-800">
                                ₹{(cust.outstandingBalance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </span>
                            )}
                          </td>

                          {/* Available Advance */}
                          <td className="py-3.5 px-3 text-right whitespace-nowrap">
                            {(cust.availableAdvance ?? 0) > 0 ? (
                              <span className="font-black text-emerald-600">
                                ₹{(cust.availableAdvance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-semibold">—</span>
                            )}
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            {cust.status === 'Outstanding' && (
                              <span className="inline-block bg-red-50 text-red-700 border border-red-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                Outstanding
                              </span>
                            )}
                            {cust.status === 'Advance Available' && (
                              <span className="inline-block bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                Advance Available
                              </span>
                            )}
                            {cust.status === 'Settled' && (
                              <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                Settled
                              </span>
                            )}
                            {cust.status === 'Inactive' && (
                              <span className="inline-block bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                Inactive
                              </span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveCustomerLedgerId(cust.customerCode)}
                                className="border border-red-200 hover:bg-red-50 text-[#BC0118] font-bold text-xs px-2.5 py-1 rounded-lg transition cursor-pointer whitespace-nowrap"
                              >
                                View Ledger
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedLedgerCustomer(cust)}
                                title="View Statement"
                                className="p-1 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerToast(`Actions for ${cust.name}`)}
                                title="More options"
                                className="p-1 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {(() => {
                  const ledPage = paginateItems(filteredLedgerCustomers, ledgerPage, ledgerPageSize);
                  const ledNums = getVisiblePageNumbers(ledPage.currentPage, ledPage.totalPages);
                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs text-slate-500">
                      <div className="flex items-center gap-2">
                        <span>
                          Showing {ledPage.startIndex} to {ledPage.endIndex} of {ledPage.totalItems} customers
                        </span>
                        <span>•</span>
                        <div className="flex items-center gap-1.5">
                          <span>Rows per page:</span>
                          <div className="relative">
                            <select
                              value={ledgerPageSize}
                              onChange={(e) => {
                                setLedgerPageSize(Number(e.target.value));
                                setLedgerPage(1);
                              }}
                              className="bg-white border border-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded-md appearance-none pr-5 text-xs focus:outline-none cursor-pointer"
                            >
                              <option value={10}>10</option>
                              <option value={25}>25</option>
                              <option value={50}>50</option>
                            </select>
                            <ChevronDown className="w-3 h-3 text-slate-400 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 font-bold">
                        <button
                          type="button"
                          disabled={ledPage.currentPage <= 1}
                          onClick={() => setLedgerPage(Math.max(1, ledPage.currentPage - 1))}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed text-xs"
                        >
                          &lt; Previous
                        </button>
                        {ledNums.map((p, idx) =>
                          p === 'ellipsis' ? (
                            <span key={`led-el-${idx}`} className="px-1 text-slate-400">...</span>
                          ) : (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setLedgerPage(p)}
                              className={`px-3 py-1 rounded-lg text-xs transition cursor-pointer ${
                                p === ledPage.currentPage
                                  ? 'bg-[#BC0118] text-white font-black shadow-xs'
                                  : 'border border-slate-200 hover:bg-slate-50 text-slate-600'
                              }`}
                            >
                              {p}
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          disabled={ledPage.currentPage >= ledPage.totalPages}
                          onClick={() => setLedgerPage(Math.min(ledPage.totalPages, ledPage.currentPage + 1))}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed text-xs"
                        >
                          Next &gt;
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
            )
          )}

          {/* Customer Ledger Statement Detail Modal */}
          {selectedLedgerCustomer && (
            <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-6 sm:p-7 space-y-5 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
                {/* Modal Header */}
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg font-black text-slate-900 tracking-tight">
                        {selectedLedgerCustomer.name}
                      </h3>
                      <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                        {selectedLedgerCustomer.customerCode}
                      </span>
                      {selectedLedgerCustomer.status === 'Outstanding' && (
                        <span className="bg-red-50 text-red-700 text-xs font-bold px-2.5 py-0.5 rounded-full border border-red-200">
                          Outstanding
                        </span>
                      )}
                      {selectedLedgerCustomer.status === 'Advance Available' && (
                        <span className="bg-blue-50 text-blue-700 text-xs font-bold px-2.5 py-0.5 rounded-full border border-blue-200">
                          Advance Available
                        </span>
                      )}
                      {selectedLedgerCustomer.status === 'Settled' && (
                        <span className="bg-emerald-50 text-emerald-700 text-xs font-bold px-2.5 py-0.5 rounded-full border border-emerald-200">
                          Settled
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 font-medium mt-0.5">
                      Phone: {selectedLedgerCustomer.phone} · Partner: {selectedLedgerCustomer.assignedPartner}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedLedgerCustomer(null)}
                    className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Financial Summary 4 Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 font-bold block">Total Invoiced</span>
                    <span className="text-sm font-black text-slate-900 block mt-0.5">
                      ₹{(selectedLedgerCustomer.totalInvoiced ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 font-bold block">Payments Received</span>
                    <span className="text-sm font-black text-slate-900 block mt-0.5">
                      ₹{(selectedLedgerCustomer.paymentsReceived ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className={`rounded-xl p-3 border ${
                    (selectedLedgerCustomer.outstandingBalance ?? 0) > 0
                      ? 'bg-red-50/70 border-red-200 text-[#BC0118]'
                      : 'bg-[#F8FAFC] border-slate-200/80 text-slate-900'
                  }`}>
                    <span className="text-[10px] font-bold block opacity-70">Outstanding</span>
                    <span className="text-sm font-black block mt-0.5">
                      ₹{(selectedLedgerCustomer.outstandingBalance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className={`rounded-xl p-3 border ${
                    (selectedLedgerCustomer.availableAdvance ?? 0) > 0
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-700'
                      : 'bg-[#F8FAFC] border-slate-200/80 text-slate-500'
                  }`}>
                    <span className="text-[10px] font-bold block opacity-70">Available Advance</span>
                    <span className="text-sm font-black block mt-0.5">
                      {(selectedLedgerCustomer.availableAdvance ?? 0) > 0
                        ? `₹${(selectedLedgerCustomer.availableAdvance ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                        : '₹0.00'}
                    </span>
                  </div>
                </div>

                {/* Chronological Ledger Transactions */}
                <div className="space-y-2">
                  <div className="text-xs font-black text-slate-800 uppercase tracking-wider">
                    Chronological Ledger Statement
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#EDF2F9] text-slate-500 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3">Reference</th>
                          <th className="py-2.5 px-3">Description</th>
                          <th className="py-2.5 px-3 text-right">Debit (₹)</th>
                          <th className="py-2.5 px-3 text-right">Credit (₹)</th>
                          <th className="py-2.5 px-3 text-right">Balance (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                        {selectedLedgerCustomer.transactions.map((tx, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">{tx.date}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                tx.type === 'Invoice'
                                  ? 'bg-blue-50 text-blue-700'
                                  : tx.type === 'Payment'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}>
                                {tx.type}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-bold text-slate-800">{tx.reference}</td>
                            <td className="py-2.5 px-3">{tx.description}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                              {(tx.debit ?? 0) > 0 ? tx.debit?.toLocaleString('en-IN') : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-emerald-600">
                              {(tx.credit ?? 0) > 0 ? tx.credit?.toLocaleString('en-IN') : '—'}
                            </td>
                            <td className={`py-2.5 px-3 text-right font-black ${
                              (tx.runningBalance ?? 0) > 0 ? 'text-[#BC0118]' : 'text-slate-800'
                            }`}>
                              ₹{(tx.runningBalance ?? 0).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      printVoucherHtml({
                        title: `Customer Statement · ${selectedLedgerCustomer.name}`,
                        subtitle: `${selectedLedgerCustomer.customerCode} • ${selectedLedgerCustomer.phone}`,
                        badge: selectedLedgerCustomer.outstandingBalance > 0 ? 'Outstanding Due' : 'Settled',
                        rows: [
                          { label: 'Total Invoiced', value: `₹${selectedLedgerCustomer.totalInvoiced.toLocaleString('en-IN')}` },
                          { label: 'Payments Received', value: `₹${selectedLedgerCustomer.paymentsReceived.toLocaleString('en-IN')}` },
                          { label: 'Outstanding Balance', value: `₹${selectedLedgerCustomer.outstandingBalance.toLocaleString('en-IN')}` },
                          { label: 'Available Advance', value: `₹${selectedLedgerCustomer.availableAdvance.toLocaleString('en-IN')}` },
                        ],
                      })
                    }
                    className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <FileDown className="w-4 h-4 text-slate-600" />
                    <span>Download PDF Statement</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLedgerCustomer(null)}
                    className="bg-[#BC0118] hover:bg-red-800 text-white font-bold text-xs px-5 py-2 rounded-xl shadow-xs transition cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODAL: Create Invoice Modal */}
      {showCreateInvoiceModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-7 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900 tracking-tight">Create New Invoice</h3>
                <p className="text-xs text-slate-400 font-medium">
                  Issue cylinder refill invoice and assign dispatch pass
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateInvoiceModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateInvoiceSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1">Select Customer *</label>
                <select
                  value={newCustomer}
                  onChange={(e) => setNewCustomer(e.target.value)}
                  className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                >
                  {customerLedgerList.length > 0 ? (
                    customerLedgerList.map((c) => (
                      <option key={c.id || c.customerCode} value={c.customerCode || c.id}>
                        {c.name} ({c.customerCode}) · {c.category || 'Consumer'}
                      </option>
                    ))
                  ) : (
                    <option value="">No customers loaded yet</option>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">Cylinder Size *</label>
                  <select
                    value={newCylinderType}
                    onChange={(e) => setNewCylinderType(e.target.value)}
                    className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  >
                    <option value="19kg Commercial">19kg Commercial LPG</option>
                    <option value="14.2kg Domestic">14.2kg Domestic LPG</option>
                    <option value="47.5kg Industrial">47.5kg Industrial LPG</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">Quantity *</label>
                  <input
                    type="number"
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(e.target.value)}
                    className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    min="1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">Unit Rate (₹) *</label>
                  <input
                    type="number"
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    Subtotal (Pre-Tax; GST added on save)
                  </label>
                  <div className="w-full bg-[#EDF4FF] rounded-xl px-4 py-3 text-xs font-black text-slate-900 border border-blue-200">
                    {newRate.trim()
                      ? `₹${((Number(newQuantity) || 0) * (Number(newRate) || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                      : 'Auto (Agency Tariff + GST)'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateInvoiceModal(false)}
                  className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingModal}
                  className="px-5 py-2.5 bg-[#BC0118] hover:bg-red-800 active:scale-98 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer flex items-center gap-2"
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>{isSubmittingModal ? 'Generating...' : 'Generate Invoice'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Record Payment Modal */}
      {showRecordPaymentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-7 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900 tracking-tight">Record Customer Payment</h3>
                <p className="text-xs text-slate-400 font-medium">
                  FIFO engine will automatically clear oldest bills first
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordPaymentModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordPaymentSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1">Select Customer *</label>
                <select
                  value={paymentCustomer}
                  onChange={(e) => setPaymentCustomer(e.target.value)}
                  className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                >
                  {customerLedgerList.length > 0 ? (
                    customerLedgerList.map((c) => (
                      <option key={c.id || c.customerCode} value={c.customerCode || c.id}>
                        {c.name} ({c.customerCode}) · ₹{c.outstandingBalance.toLocaleString('en-IN')} total due
                      </option>
                    ))
                  ) : (
                    <option value="">No customers loaded yet</option>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">Amount Received (₹) *</label>
                  <input
                    type="text"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder="4,000"
                    className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">Payment Mode *</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer')}
                    className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  >
                    <option value="Cash">Cash Handover</option>
                    <option value="UPI">UPI / QR Code</option>
                    <option value="Bank Transfer">Bank Transfer / NEFT</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-800 block mb-1">Reference / UTR #</label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="PAY-558802 or UPI Ref"
                  className="w-full bg-[#F1F4FA] rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRecordPaymentModal(false)}
                  className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingModal}
                  className="px-5 py-2.5 bg-[#BC0118] hover:bg-red-800 active:scale-98 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer flex items-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{isSubmittingModal ? 'Recording...' : 'Confirm & Allocate'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Investigate Cash Discrepancy Modal */}
      {showInvestigateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-7 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 tracking-tight">Investigate Cash Discrepancy</h3>
                  <p className="text-xs text-slate-400 font-medium">
                    {investigatingCashRecord
                      ? `${investigatingCashRecord.partnerName} · ID: ${investigatingCashRecord.partnerCode}`
                      : 'Partner Reconciliation'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInvestigateModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="bg-[#FFF5F5] rounded-2xl p-4 border border-red-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-semibold">Reported Cash Collections</span>
                  <span className="font-extrabold text-slate-900">
                    ₹{(investigatingCashRecord?.cashReported ?? 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-semibold">Counted at Depot Counter</span>
                  <span className="font-extrabold text-slate-900">
                    ₹{(investigatingCashRecord?.cashReceived ?? 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-red-200/80 font-black">
                  <span className="text-red-700">Shortage / Variance</span>
                  <span className="text-red-600 text-sm">
                    -₹{Math.abs(investigatingCashRecord?.shortfall ?? 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (investigatingCashRecord) {
                      await handleFlagCashDiscrepancy(
                        investigatingCashRecord.id,
                        investigatingCashRecord.reconciliationId,
                        'Re-count requested with Depot Cashier'
                      );
                    }
                    setShowInvestigateModal(false);
                  }}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Request Re-count
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (investigatingCashRecord) {
                      await handleFlagCashDiscrepancy(
                        investigatingCashRecord.id,
                        investigatingCashRecord.reconciliationId,
                        'Variance logged to Partner Recovery Account'
                      );
                    }
                    setShowInvestigateModal(false);
                  }}
                  className="px-4 py-2 bg-[#BC0118] hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
                >
                  Log Variance Flag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
