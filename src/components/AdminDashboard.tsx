'use client';

import React, { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import AdminSidebar from './AdminSidebar';
import { getCanonicalProductCode } from '@/lib/product-codes';
import {
  Search,
  Bell,
  ChevronDown,
  RefreshCw,
  Plus,
  PlusCircle,
  Printer,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  FileText,
  BookOpen,
  Package,
  Clock,
  Wallet,
  Receipt,
  CreditCard,
  ShieldCheck,
  Check,
  X,
  MapPin,
} from 'lucide-react';

interface BranchOption {
  id: string;
  code: string;
  name: string;
  city: string;
}

const DEFAULT_BRANCHES: BranchOption[] = [
  { id: 'tirunelveli', code: 'TVL-01', name: 'Tirunelveli Branch Hub', city: 'Tirunelveli' },
  { id: 'tenkasi', code: 'TKS-01', name: 'Tenkasi Branch Hub', city: 'Tenkasi' },
  { id: 'madurai', code: 'MDU-HQ', name: 'Madurai Central Hub', city: 'Madurai' },
];

export default function AdminDashboard() {
  const router = useRouter();
  const [chart1Period, setChart1Period] = useState<'Today' | '7 Days' | '30 Days'>('Today');
  const [chart2Period, setChart2Period] = useState<'Today' | '7 Days' | '30 Days'>('Today');
  const [fuelClaimStatus, setFuelClaimStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [headerSearch, setHeaderSearch] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [alertsMarkedRead, setAlertsMarkedRead] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');
  const [branches, setBranches] = useState<BranchOption[]>(DEFAULT_BRANCHES);
  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [adminName, setAdminName] = useState<string>('Agency Admin');

  // Live KPI counters
  const [totalRevenue, setTotalRevenue] = useState<number>(0);
  const [todayCollection, setTodayCollection] = useState<number>(0);
  const [activeVehicles, setActiveVehicles] = useState<number>(0);
  const [cylindersInCirculation, setCylindersInCirculation] = useState<number>(0);
  const [warehouseCylinders, setWarehouseCylinders] = useState<number>(0);
  const [vanCylinders, setVanCylinders] = useState<number>(0);
  const [completedDeliveries, setCompletedDeliveries] = useState<number>(0);
  const [emptyAvailable, setEmptyAvailable] = useState<number>(0);
  const [overallEmpty, setOverallEmpty] = useState<number>(0);
  const [completionRate, setCompletionRate] = useState<number>(0);
  const [depotFilled, setDepotFilled] = useState<number>(0);
  const [upiCollected, setUpiCollected] = useState<number>(0);
  const [totalOutstanding, setTotalOutstanding] = useState<number>(0);
  const [partiallyPaidCount, setPartiallyPaidCount] = useState<number>(0);
  const [expensesToday, setExpensesToday] = useState<number>(0);
  const [settlementSummary, setSettlementSummary] = useState<{
    awaitingReviewCount: number;
    totalExpected: number;
    totalHandedOver: number;
    totalShortfall: number;
    flaggedPartnerLabel: string | null;
  }>({
    awaitingReviewCount: 0,
    totalExpected: 0,
    totalHandedOver: 0,
    totalShortfall: 0,
    flaggedPartnerLabel: null,
  });
  const [custodyRows, setCustodyRows] = useState<
    Array<{
      id: string;
      name: string;
      partnerCode: string;
      phone: string;
      filledHeld: number;
      emptyHeld: number;
      capacity: number;
      settlementStatus: string;
    }>
  >([]);
  const [highestEmptiesPartner, setHighestEmptiesPartner] = useState<{
    name: string;
    emptyHeld: number;
  } | null>(null);
  const [expenseSummary, setExpenseSummary] = useState<{
    pendingCount: number;
    pendingTotal: number;
    approvedTodayAmount: number;
    approvedTodayCount: number;
    rejectedTodayCount: number;
    monthlyTotal: number;
    latestPendingClaim: {
      id: string;
      claimNumber: string;
      categoryLabel: string;
      amount: number;
      description: string | null;
      partnerName: string;
      status: string;
    } | null;
  }>({
    pendingCount: 0,
    pendingTotal: 0,
    approvedTodayAmount: 0,
    approvedTodayCount: 0,
    rejectedTodayCount: 0,
    monthlyTotal: 0,
    latestPendingClaim: null,
  });
  const [isSyncing, setIsSyncing] = useState(false);

  type MovementPoint = { label: string; filled: number; empty: number };
  type CollectionPoint = { label: string; expected: number; actual: number };
  const [movementCharts, setMovementCharts] = useState<Record<'Today' | '7 Days' | '30 Days', MovementPoint[]>>({
    Today: [],
    '7 Days': [],
    '30 Days': [],
  });
  const [collectionCharts, setCollectionCharts] = useState<Record<'Today' | '7 Days' | '30 Days', CollectionPoint[]>>({
    Today: [],
    '7 Days': [],
    '30 Days': [],
  });

  // Quick Issue Card / New Dispatch Modal State
  const [showNewDispatchModal, setShowNewDispatchModal] = useState(false);
  const [dispatchDrivers, setDispatchDrivers] = useState<
    Array<{ name: string; code: string; route: string; filled?: number; empty?: number; todayIssued?: number }>
  >([]);
  const [dispatchPartner, setDispatchPartner] = useState('');
  const [dispatchRows, setDispatchRows] = useState([
    { id: '1', type: '14.2 kg Domestic', qty: 1 },
  ]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  interface RecentInvoiceItem {
    id: string;
    invoiceNumber: string;
    customerName: string;
    customerCode: string;
    amount: number;
    paid: number;
    balance: number;
    status: string;
  }
  const [recentInvoices, setRecentInvoices] = useState<RecentInvoiceItem[]>([]);

  const handleUpdateRowQty = (id: string, delta: number) => {
    setDispatchRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, qty: Math.max(0, row.qty + delta) } : row))
    );
  };

  const handleAddCylinderRow = () => {
    setDispatchRows((prev) => [
      ...prev,
      { id: String(prev.length + 1), type: '19.5 kg Commercial', qty: 5 },
    ]);
  };

  const handleConfirmGatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchPartner) {
      setToastMessage('Please select or onboard a delivery partner first.');
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }
    const curDriver = dispatchDrivers.find(
      (d) => `${d.name} (${d.code}) · ${d.route}` === dispatchPartner
    );
    try {
      if (curDriver) {
        const res = await fetch('/api/inventory/handover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            partnerCode: curDriver.code,
            transferType: 'LOAD_VEHICLE',
            notes: 'Gate pass dispatch issued via Quick Issue Card',
            items: dispatchRows.map((r) => ({
              productCode: getCanonicalProductCode(r.type),
              filledQuantity: r.qty,
              emptyQuantity: 0,
            })),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          setToastMessage(json.error?.message || 'Failed to record dispatch handover.');
          setTimeout(() => setToastMessage(null), 3500);
          return;
        }
        await fetchMetrics();
        const transferCode = json.data?.transfer?.transferCode || 'Gate-pass';
        setShowNewDispatchModal(false);
        setToastMessage(`${transferCode} issued for ${dispatchPartner.split(' · ')[0]}`);
        setTimeout(() => setToastMessage(null), 3500);
        return;
      }
    } catch (err) {
      console.warn('Could not record dispatch handover in DB:', err);
      setToastMessage('Network error while recording dispatch handover.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }
    setToastMessage('Selected delivery partner was not found.');
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchMetrics = useCallback(async (branchOverride?: string) => {
    const activeBranch = branchOverride ?? selectedBranch;
    try {
      const qs = activeBranch && activeBranch !== 'ALL'
        ? `?branch=${encodeURIComponent(activeBranch)}`
        : '';
      const res = await fetch(`/api/admin/metrics${qs}`);
      if (!res.ok) return;
      const result = await res.json();
      if (result.success && result.data) {
        const d = result.data;
        if (Array.isArray(d.branches) && d.branches.length > 0) {
          setBranches(d.branches);
        }
        if (d.totalRevenue !== undefined) setTotalRevenue(d.totalRevenue);
        if (d.todayCollection !== undefined) setTodayCollection(d.todayCollection);
        if (d.activeVehicles !== undefined) setActiveVehicles(d.activeVehicles);
        if (d.warehouseCylinders !== undefined) {
          setWarehouseCylinders(d.warehouseCylinders);
        } else if (d.inventory?.totalInDepot !== undefined) {
          setWarehouseCylinders(d.inventory.totalInDepot);
        }

        if (d.vanCylinders !== undefined) {
          setVanCylinders(d.vanCylinders);
        } else if (d.inventory?.totalInVehicle !== undefined) {
          setVanCylinders(d.inventory.totalInVehicle);
        }

        if (d.cylindersInCirculation !== undefined) setCylindersInCirculation(d.cylindersInCirculation);
        if (d.deliveries?.completed !== undefined) setCompletedDeliveries(d.deliveries.completed);
        if (d.completionRate !== undefined) setCompletionRate(d.completionRate);
        if (d.inventory?.depotFilled !== undefined) setDepotFilled(d.inventory.depotFilled);
        if (d.inventory?.depotEmpty !== undefined) setEmptyAvailable(d.inventory.depotEmpty);
        if (d.upiCollected !== undefined) setUpiCollected(d.upiCollected);
        if (d.totalOutstanding !== undefined) setTotalOutstanding(d.totalOutstanding);
        if (d.partiallyPaidCount !== undefined) setPartiallyPaidCount(d.partiallyPaidCount);
        if (d.expensesToday !== undefined) setExpensesToday(d.expensesToday);
        if (d.settlementSummary) setSettlementSummary(d.settlementSummary);
        if (Array.isArray(d.custodyRows)) setCustodyRows(d.custodyRows);
        if (d.highestEmptiesPartner !== undefined) setHighestEmptiesPartner(d.highestEmptiesPartner);
        if (d.expenseSummary) setExpenseSummary(d.expenseSummary);
        if (d.customerHolding !== undefined) {
          setOverallEmpty(d.customerHolding);
        } else if (d.inventory?.customerHolding !== undefined) {
          setOverallEmpty(d.inventory.customerHolding);
        } else {
          setOverallEmpty(0);
        }

        if (d.charts?.movement) {
          setMovementCharts(d.charts.movement);
        }
        if (d.charts?.collection) {
          setCollectionCharts(d.charts.collection);
        }
      }
    } catch (err) {
      console.warn('Could not load admin metrics from database:', err);
    }
  }, [selectedBranch]);

  // Fetch live metrics from database on mount and branch switch
  React.useEffect(() => {
    let ignore = false;
    async function loadData() {
      if (!ignore) {
        await fetchMetrics(selectedBranch);
      }
      const branchQuery =
        selectedBranch && selectedBranch !== 'ALL'
          ? `?branch=${encodeURIComponent(selectedBranch)}`
          : '';
      try {
        const meRes = await fetch('/api/auth/me');
        if (meRes.ok) {
          const meJson = await meRes.json();
          if (!ignore && meJson?.data?.user?.name) {
            setAdminName(meJson.data.user.name);
          }
        }
      } catch {
        // ignore
      }
      try {
        const res = await fetch(`/api/drivers${branchQuery}`);
        if (!res.ok) return;
        const result = await res.json();
        if (!ignore && result.success && Array.isArray(result.data?.partners)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mapped = result.data.partners.map((p: any) => ({
            name: p.name,
            code: p.partnerCode || p.code || p.id,
            route: p.address?.split(',')?.[0] || 'Central Route Beat',
            filled: p.filledCylinders || 0,
            empty: p.emptyCylinders || 0,
            todayIssued: p.todayDeliveries || 0,
          }));
          setDispatchDrivers(mapped);
          if (mapped.length > 0) {
            setDispatchPartner(`${mapped[0].name} (${mapped[0].code}) · ${mapped[0].route}`);
          } else {
            setDispatchPartner('');
          }
        }
      } catch (err) {
        console.warn('Could not load drivers for dispatch:', err);
      }

      try {
        const invRes = await fetch(`/api/admin/invoices${branchQuery}`);
        if (invRes.ok) {
          const invJson = await invRes.json();
          if (!ignore && invJson.success && Array.isArray(invJson.data?.invoices)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const mappedInvoices = invJson.data.invoices.slice(0, 5).map((inv: any) => ({
              id: inv.id,
              invoiceNumber: inv.invoiceNumber || inv.id,
              customerName: inv.customer?.name || inv.customerName || 'Customer',
              customerCode: inv.customer?.customerCode || 'Registered',
              amount: inv.totalAmount || inv.amount || 0,
              paid: inv.paidAmount || (inv.status === 'PAID' ? inv.totalAmount : 0) || 0,
              balance: inv.balanceAmount || (inv.status === 'PAID' ? 0 : inv.totalAmount) || 0,
              status: inv.status || 'UNPAID',
            }));
            setRecentInvoices(mappedInvoices);
          }
        }
      } catch (err) {
        console.warn('Could not load recent invoices:', err);
      }
    }
    loadData();
    return () => {
      ignore = true;
    };
  }, [fetchMetrics, selectedBranch]);

  const handleForceSync = async () => {
    setIsSyncing(true);
    await fetchMetrics();
    setTimeout(() => setIsSyncing(false), 500);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-800 font-sans antialiased">
      {/* 1. Left Sidebar */}
      <AdminSidebar
        className="sticky top-0 h-screen z-30 border-r border-slate-200/90 rounded-none shrink-0"
      />

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200/90 px-6 flex items-center justify-between sticky top-0 z-20">
          {/* Breadcrumb / Title */}
          <div className="flex items-center gap-3">
            <span className="bg-slate-100 text-slate-700 text-xs font-bold px-2.5 py-1 rounded-md">
              Dashboard
            </span>
            <h1 className="text-base font-extrabold text-slate-900 tracking-tight">
              Super Gas Agency Operations
            </h1>
          </div>

          {/* Search & Actions */}
          <div className="flex items-center gap-3.5">
            {/* Search Input */}
            <div className="relative w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={headerSearch}
                onChange={(e) => setHeaderSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && headerSearch.trim()) {
                    router.push('/admin/customers');
                  }
                }}
                placeholder="Search customer, partner, invoice..."
                className="w-full bg-slate-50 border border-slate-200/90 rounded-xl pl-9 pr-3.5 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition"
              />
              {headerSearch.trim() && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-40 p-2 space-y-1 text-xs">
                  {custodyRows
                    .filter(
                      (r) =>
                        r.name.toLowerCase().includes(headerSearch.toLowerCase()) ||
                        r.partnerCode.toLowerCase().includes(headerSearch.toLowerCase())
                    )
                    .slice(0, 3)
                    .map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setHeaderSearch('');
                          router.push('/admin/delivery-partners');
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-bold text-slate-800">{r.name}</span>
                        <span className="text-[10px] font-bold text-slate-400">{r.partnerCode}</span>
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderSearch('');
                      router.push('/admin/customers');
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                  >
                    Search &ldquo;{headerSearch.trim()}&rdquo; in Customers &rarr;
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderSearch('');
                      router.push('/admin/invoices-payments');
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                  >
                    Search &ldquo;{headerSearch.trim()}&rdquo; in Invoices &amp; Payments &rarr;
                  </button>
                </div>
              )}
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((prev) => !prev)}
                className="relative p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {!alertsMarkedRead &&
                  [
                    depotFilled < 200,
                    settlementSummary.totalShortfall > 0,
                    (highestEmptiesPartner?.emptyHeld ?? 0) > 0,
                    expenseSummary.pendingCount > 0,
                    partiallyPaidCount > 0,
                  ].some(Boolean) && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E81B24]"></span>
                  )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                    <span className="font-extrabold text-slate-900">Operational Alerts</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsMarkedRead(true);
                        setShowNotifications(false);
                      }}
                      className="text-[11px] font-bold text-[#E81B24] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  {[
                    depotFilled < 200 && {
                      label: `Low Cylinder Stock (${depotFilled} units)`,
                      href: '/admin/inventory',
                    },
                    settlementSummary.totalShortfall > 0 && {
                      label: `Cash Shortfall (₹${settlementSummary.totalShortfall.toLocaleString('en-IN')})`,
                      href: '/admin/settlements',
                    },
                    (highestEmptiesPartner?.emptyHeld ?? 0) > 0 && {
                      label: `Field Empties Held (${highestEmptiesPartner?.emptyHeld ?? 0} cylinders)`,
                      href: '/admin/delivery-partners',
                    },
                    expenseSummary.pendingCount > 0 && {
                      label: `${expenseSummary.pendingCount} Pending Expense Claims`,
                      href: '/admin/expenses',
                    },
                    partiallyPaidCount > 0 && {
                      label: `${partiallyPaidCount} Partially Paid Invoices`,
                      href: '/admin/invoices-payments',
                    },
                  ]
                    .filter((item): item is { label: string; href: string } => Boolean(item))
                    .map((item) => (
                      <button
                        key={item.href}
                        type="button"
                        onClick={() => {
                          setShowNotifications(false);
                          router.push(item.href);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-between cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <span className="text-[#E81B24] font-bold">&rarr;</span>
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Admin User Profile & Branch Switcher */}
            <div className="relative pl-2 border-l border-slate-200/90">
              <button
                type="button"
                onClick={() => setShowBranchMenu((prev) => !prev)}
                className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-50 transition cursor-pointer"
                aria-expanded={showBranchMenu}
                aria-label="Switch branch"
              >
                <div className="w-8 h-8 rounded-full bg-[#BC0118] text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                  {adminName.charAt(0).toUpperCase() || 'A'}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-bold text-slate-900 leading-tight">{adminName}</p>
                  <p className="text-[10px] text-[#BC0118] font-bold flex items-center gap-1">
                    <MapPin className="w-2.5 h-2.5" />
                    <span>
                      {selectedBranch === 'ALL'
                        ? 'All Branches (HQ)'
                        : branches.find((b) => b.code === selectedBranch)?.city || selectedBranch}
                    </span>
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {showBranchMenu && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 p-2 space-y-1 text-xs">
                  <div className="px-2.5 py-1.5 border-b border-slate-100">
                    <p className="font-extrabold text-slate-900">Switch Operating Branch</p>
                    <p className="text-[10px] text-slate-400 font-medium">
                      Filter drivers, customers &amp; metrics by area
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBranch('ALL');
                      setShowBranchMenu(false);
                      setToastMessage('Switched view to All Branches (HQ)');
                      setTimeout(() => setToastMessage(null), 2500);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between transition cursor-pointer ${
                      selectedBranch === 'ALL'
                        ? 'bg-red-50 text-[#BC0118] font-bold'
                        : 'text-slate-700 hover:bg-slate-50 font-semibold'
                    }`}
                  >
                    <div>
                      <span className="block">All Branches</span>
                      <span className="text-[10px] text-slate-400 font-medium">Consolidated HQ View</span>
                    </div>
                    {selectedBranch === 'ALL' && <Check className="w-3.5 h-3.5 text-[#BC0118]" />}
                  </button>

                  {branches.map((branch) => {
                    const isActive = selectedBranch === branch.code;
                    return (
                      <button
                        key={branch.code}
                        type="button"
                        onClick={() => {
                          setSelectedBranch(branch.code);
                          setShowBranchMenu(false);
                          setToastMessage(`Switched branch to ${branch.city} (${branch.code})`);
                          setTimeout(() => setToastMessage(null), 2500);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between transition cursor-pointer ${
                          isActive
                            ? 'bg-red-50 text-[#BC0118] font-bold'
                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <div>
                          <span className="block">{branch.city}</span>
                          <span className="text-[10px] text-slate-400 font-medium">
                            {branch.name} · {branch.code}
                          </span>
                        </div>
                        {isActive && <Check className="w-3.5 h-3.5 text-[#BC0118]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Dashboard Body */}
        <main className="flex-1 p-6 space-y-6 max-w-[1440px] mx-auto w-full">
          {/* Header Row: Dashboard Title, Status & Action Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                  Dashboard
                </h2>
                <span className="inline-flex items-center gap-1.5 bg-[#DCFCE7] text-[#16A34A] text-xs font-bold px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]"></span>
                  <span>Agency Active: GasPoint Opex</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1">
                Monitor your agency operations, field custody, and daily financial reconciliation.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <div className="text-right hidden md:block mr-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  DEPOT STATUS
                </span>
                <span className="text-xs font-black text-slate-900 block">
                  Coimbatore Central Hub ({activeVehicles} Active Vans)
                </span>
              </div>

              <button
                type="button"
                onClick={handleForceSync}
                disabled={isSyncing}
                className="bg-white hover:bg-slate-50 border border-slate-200/90 rounded-2xl px-4 py-2 text-sm font-bold text-slate-900 flex items-center gap-2 shadow-2xs hover:shadow-xs active:scale-95 cursor-pointer transition disabled:opacity-75"
              >
                <RefreshCw className={`w-4 h-4 text-slate-900 stroke-[2.4] ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Force Sync</span>
              </button>

              <button
                type="button"
                onClick={() => setShowNewDispatchModal(true)}
                className="bg-[#E81B24] hover:bg-red-700 active:scale-95 text-white rounded-xl px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-red-600/30 cursor-pointer transition"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>New Dispatch</span>
              </button>
            </div>
          </div>

          {/* Section 1: Top 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: TOTAL CYLINDER */}
            <div className="bg-white rounded-2xl p-4.5 border border-slate-200/80 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  TOTAL CYLINDER
                </span>
                <div className="p-1.5 rounded-lg bg-red-50 text-red-600">
                  <Package className="w-4 h-4 stroke-[2.2]" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <p className="text-3xl font-black text-slate-900 tracking-tight">
                  {warehouseCylinders}
                </p>
                <span className="text-xs font-bold text-slate-500">in warehouse</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <span className="font-bold text-red-600">{vanCylinders} in van</span>
                <span>·</span>
                <span>{cylindersInCirculation} total stock</span>
              </div>
            </div>

            {/* Card 2: SUCCESSFULLY COMPLETED */}
            <div className="bg-white rounded-2xl p-4.5 border border-slate-200/80 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  SUCCESSFULLY COMPLETED
                </span>
                <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="w-4 h-4 stroke-[2.2]" />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">{completedDeliveries}</p>
              <div className="flex items-center gap-1 text-xs">
                <span className="font-bold text-[#16A34A]">{completionRate}%</span>
                <span className="text-slate-400 font-medium">completion rate</span>
              </div>
            </div>

            {/* Card 3: EMPTY AVAILABLE */}
            <div className="bg-white rounded-2xl p-4.5 border border-slate-200/80 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  EMPTY AVAILABLE
                </span>
                <div className="p-1.5 rounded-lg bg-red-50 text-red-600">
                  <Package className="w-4 h-4 stroke-[2.2]" />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">{emptyAvailable}</p>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]"></span>
                <span className="text-slate-500 font-medium">Collected by the agent</span>
              </div>
            </div>

            {/* Card 4: OVERALL EMPTY */}
            <div className="bg-white rounded-2xl p-4.5 border border-slate-200/80 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  OVERALL EMPTY
                </span>
                <div className="p-1.5 rounded-lg bg-red-50 text-red-600">
                  <Package className="w-4 h-4 stroke-[2.2]" />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">{overallEmpty}</p>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]"></span>
                <span className="text-slate-500 font-medium">Held by the customer</span>
              </div>
            </div>
          </div>

          {/* Section 2: Operational & Financial Analytics (2 Interactive Visual Charts) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                Operational & Financial Analytics
              </h3>
              <p className="text-xs text-slate-400 font-medium mt-0.5">
                Daily filled cylinder dispatches and empty cylinder collections
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-1">
              {/* Chart 1: Cylinder Movement & Stock Trend */}
              <div className="border border-slate-100 rounded-2xl p-4 space-y-3.5 bg-white">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Cylinder Movement & Stock Trend
                    </h4>
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                      Live database telemetry — Filled delivered vs Empty collected
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-100">
                    {(['Today', '7 Days', '30 Days'] as const).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setChart1Period(period)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-md transition cursor-pointer ${
                          chart1Period === period
                            ? 'bg-[#E81B24] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {period}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Legend */}
                <div className="flex items-center gap-4 text-xs font-semibold text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block"></span>
                    <span>Filled delivered</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block"></span>
                    <span>Empty collected</span>
                  </div>
                </div>

                {/* Live SVG Line Chart */}
                <div className="relative pt-2 pb-1">
                  {(() => {
                    const series = movementCharts[chart1Period] || [];
                    const maxVal = Math.max(
                      10,
                      ...series.map((s) => Math.max(s.filled, s.empty))
                    );
                    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxVal * r));
                    const count = Math.max(series.length, 2);
                    const getX = (idx: number) =>
                      series.length <= 1 ? 255 : 50 + (idx / (count - 1)) * 410;
                    const getY = (val: number) => 140 - (val / maxVal) * 120;

                    const filledPoints = series.map((s, idx) => ({
                      x: getX(idx),
                      y: getY(s.filled),
                      val: s.filled,
                      label: s.label,
                    }));
                    const emptyPoints = series.map((s, idx) => ({
                      x: getX(idx),
                      y: getY(s.empty),
                      val: s.empty,
                    }));

                    const filledPath = filledPoints
                      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                      .join(' ');
                    const emptyPath = emptyPoints
                      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                      .join(' ');
                    const totalFilledPeriod = series.reduce((sum, s) => sum + s.filled, 0);
                    const totalEmptyPeriod = series.reduce((sum, s) => sum + s.empty, 0);

                    return (
                      <>
                        <svg className="w-full h-44 overflow-visible" viewBox="0 0 500 160">
                          {yTicks.map((val) => {
                            const y = getY(val);
                            return (
                              <g key={val}>
                                <line x1="30" y1={y} x2="480" y2={y} stroke="#F1F5F9" strokeWidth="1" />
                                <text x="24" y={y + 3} textAnchor="end" fontSize="9" fill="#94A3B8" fontWeight="500">
                                  {val}
                                </text>
                              </g>
                            );
                          })}

                          {filledPoints.length > 1 && (
                            <path d={filledPath} fill="none" stroke="#0F172A" strokeWidth="2.5" />
                          )}
                          {emptyPoints.length > 1 && (
                            <path
                              d={emptyPath}
                              fill="none"
                              stroke="#94A3B8"
                              strokeWidth="2"
                              strokeDasharray="4 3"
                            />
                          )}

                          {filledPoints.map((pt, i) => (
                            <g key={i}>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="3.5"
                                fill="#0F172A"
                                stroke="#FFFFFF"
                                strokeWidth="1.5"
                              />
                              <text
                                x={pt.x}
                                y="155"
                                textAnchor="middle"
                                fontSize="10"
                                fill="#64748B"
                                fontWeight="500"
                              >
                                {pt.label}
                              </text>
                            </g>
                          ))}
                        </svg>

                        <div className="mt-2 flex items-center justify-end gap-4 text-[11px] font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
                            Total Filled ({chart1Period}): <strong className="text-slate-900">{totalFilledPeriod}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            Total Empty ({chart1Period}): <strong className="text-slate-900">{totalEmptyPeriod}</strong>
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Chart 2: Collection & Reconciliation */}
              <div className="border border-slate-100 rounded-2xl p-4 space-y-3.5 bg-white">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Collection & Reconciliation
                    </h4>
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                      Live database telemetry — Expected vs Actual collection
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-100">
                    {(['Today', '7 Days', '30 Days'] as const).map((period) => (
                      <button
                        key={period}
                        type="button"
                        onClick={() => setChart2Period(period)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-md transition cursor-pointer ${
                          chart2Period === period
                            ? 'bg-[#E81B24] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {period}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Legend */}
                <div className="flex items-center gap-4 text-xs font-semibold text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block"></span>
                    <span>Expected</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#E81B24] inline-block"></span>
                    <span>Actual</span>
                  </div>
                </div>

                {/* Live Clustered Bar Chart */}
                <div className="relative pt-2 pb-1">
                  {(() => {
                    const series = collectionCharts[chart2Period] || [];
                    const maxVal = Math.max(
                      1000,
                      ...series.map((s) => Math.max(s.expected, s.actual))
                    );
                    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxVal * r));
                    const count = Math.max(series.length, 1);
                    const step = count <= 1 ? 0 : 390 / (count - 1);
                    const totalExpected = series.reduce((sum, s) => sum + s.expected, 0);
                    const totalActual = series.reduce((sum, s) => sum + s.actual, 0);

                    return (
                      <>
                        <svg className="w-full h-44 overflow-visible" viewBox="0 0 500 160">
                          {yTicks.map((val) => {
                            const y = 140 - (val / maxVal) * 120;
                            const label = val >= 1000 ? `${(val / 1000).toFixed(0)}k` : String(val);
                            return (
                              <g key={val}>
                                <line x1="34" y1={y} x2="480" y2={y} stroke="#F1F5F9" strokeWidth="1" />
                                <text x="28" y={y + 3} textAnchor="end" fontSize="9" fill="#94A3B8" fontWeight="500">
                                  {label}
                                </text>
                              </g>
                            );
                          })}

                          {series.map((item, idx) => {
                            const groupX = count <= 1 ? 240 : 50 + idx * step;
                            const expH = (item.expected / maxVal) * 120;
                            const actH = (item.actual / maxVal) * 120;
                            return (
                              <g key={`${item.label}-${idx}`}>
                                <rect x={groupX} y={140 - expH} width="11" height={expH} rx="2" fill="#0F172A" />
                                <rect x={groupX + 13} y={140 - actH} width="11" height={actH} rx="2" fill="#E81B24" />
                                <text
                                  x={groupX + 12}
                                  y="155"
                                  textAnchor="middle"
                                  fontSize="10"
                                  fill="#64748B"
                                  fontWeight="500"
                                >
                                  {item.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>

                        <div className="mt-2 flex items-center justify-end gap-4 text-[11px] font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
                            Expected: <strong className="text-slate-900">₹{totalExpected.toLocaleString('en-IN')}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#E81B24]" />
                            Actual: <strong className="text-slate-900">₹{totalActual.toLocaleString('en-IN')}</strong>
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Today's Financial Summary (5 Cards Row) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                  Today&apos;s Financial Summary
                </h3>
                <span className="bg-[#FEE2E2] text-[#DC2626] font-bold text-[10px] px-2 py-0.5 rounded-md">
                  SETTLEMENT LIVE
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Reconciliation cut-off: 21:00 IST</span>
              </div>
            </div>
            <p className="text-xs text-slate-400 font-medium -mt-2">
              Cash & digital collection reconciliation against invoiced billing
            </p>

            {/* 5 Column Metric Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 pt-1">
              {/* Card 1: INVOICE VALUE TODAY / TOTAL REVENUE */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    TOTAL REVENUE (TODAY)
                  </span>
                  <span className="bg-slate-900 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                    Total Billed
                  </span>
                </div>
                <p className="text-xl font-black text-slate-900 tracking-tight">₹{totalRevenue.toLocaleString('en-IN')}</p>
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium pt-1">
                  <span>Invoices</span>
                  <span className="font-bold text-slate-800">Reconciled</span>
                </div>
              </div>

              {/* Card 2: CASH COLLECTED / TODAY'S COLLECTION */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    TODAY&apos;S COLLECTION
                  </span>
                  <Wallet className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <p className="text-xl font-black text-slate-900 tracking-tight">₹{todayCollection.toLocaleString('en-IN')}</p>
                <p className="text-[11px] text-slate-400 font-medium pt-1">
                  Cash vault &amp; digital collection
                </p>
              </div>

              {/* Card 3: UPI COLLECTED */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    UPI COLLECTED
                  </span>
                  <span className="bg-[#DCFCE7] text-[#16A34A] text-[9px] font-bold px-1.5 py-0.5 rounded">
                    Verified
                  </span>
                </div>
                <p className="text-xl font-black text-[#16A34A] tracking-tight">
                  ₹{upiCollected.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#16A34A] font-semibold pt-1">
                  Direct bank settlement
                </p>
              </div>

              {/* Card 4: OUTSTANDING NEW/BALANCES */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    OUTSTANDING NEW/BALANCES
                  </span>
                  <CreditCard className="w-3.5 h-3.5 text-amber-500" />
                </div>
                <p className="text-xl font-black text-[#EA580C] tracking-tight">
                  ₹{totalOutstanding.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-slate-400 font-medium pt-1">
                  Unpaid customer balance across ledger
                </p>
              </div>

              {/* Card 5: EXPENSES TODAY */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    EXPENSES TODAY
                  </span>
                  <Receipt className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <p className="text-xl font-black text-slate-900 tracking-tight">
                  ₹{expensesToday.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-slate-400 font-medium pt-1">
                  Driver & fuel operational claims
                </p>
              </div>
            </div>

            {/* Financial Note Banner */}
            <div className="bg-[#EEF2F6] rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <span className="font-bold text-slate-800">Financial Note:</span> Invoice value reflects total billing generated today. Outstanding amounts reflect uncollected balances. Cash & UPI collections reflect verified receipts.
              </p>
            </div>
          </div>

          {/* Section 4: 2 Cards Row (Agency Cylinder Inventory & Delivery Partner Settlements) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Col 1: Agency Cylinder Inventory */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                      Agency Cylinder Inventory
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium">
                      Physical stock on premises at agency depot
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push('/admin/inventory')}
                    className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 cursor-pointer"
                  >
                    <span>View Inventory</span>
                    <span>&rarr;</span>
                  </button>
                </div>

                {/* Big Stock Metric Card */}
                <div className="bg-[#F8FAFC] rounded-xl p-4 border border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      FILLED CYLINDERS
                    </span>
                    <span className="bg-[#DCFCE7] text-[#16A34A] text-[10px] font-bold px-2 py-0.5 rounded">
                      Stock Per Depot
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-black text-slate-900">{depotFilled}</span>
                    <span className="text-xs font-medium text-slate-500">units</span>
                  </div>

                  {/* Progress Bar (Threshold: 200 units) */}
                  <div className="space-y-1">
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-[#E81B24] rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.round((depotFilled / 200) * 100))}%` }}
                      ></div>
                    </div>
                    <p className="text-[10px] text-slate-400 font-medium">Threshold: 200 units</p>
                  </div>
                </div>

                {/* Warning Alert Banner */}
                {depotFilled < 200 && (
                  <div className="bg-[#FFFBEB] border border-amber-200 rounded-xl p-3 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-800 leading-snug">
                      <span className="font-extrabold block">Low Stock Alert</span>
                      <p className="text-[11px] text-amber-700 mt-0.5">
                        Filled cylinder stock ({depotFilled} units) is below the configured reorder threshold of 200 units. Indent replenishment backlog.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[10px] text-slate-400 font-medium pt-2">
                *Strictly depot inventory. Excludes cylinders currently held in transit by delivery partners.
              </p>
            </div>

            {/* Col 2: Delivery Partner Settlements */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4 flex flex-col justify-between">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                      Delivery Partner Settlements
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium">
                      Daily cash reconciliation & empty return review
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push('/admin/settlements')}
                    className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 cursor-pointer"
                  >
                    <span>View Settlements</span>
                    <span>&rarr;</span>
                  </button>
                </div>

                {/* 2x2 Metric Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">
                        AWAITING REVIEW
                      </span>
                      <span className="bg-[#FEF3C7] text-amber-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                        Action Req
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1 mt-1">
                      <span className="text-xl font-black text-slate-900">
                        {settlementSummary.awaitingReviewCount}
                      </span>
                      <span className="text-xs font-medium text-slate-500">shifts</span>
                    </div>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Pending admin signoff
                    </span>
                  </div>

                  <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                      CASH EXPECTED
                    </span>
                    <span className="text-xl font-black text-slate-900 block mt-1">
                      ₹{settlementSummary.totalExpected.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Calculated via invoices
                    </span>
                  </div>

                  <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                      CASH RETURNED
                    </span>
                    <span className="text-xl font-black text-[#16A34A] block mt-1">
                      ₹{settlementSummary.totalHandedOver.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Verified physical cash
                    </span>
                  </div>

                  <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">
                        CASH MISMATCH
                      </span>
                      <span className="bg-[#FEE2E2] text-[#DC2626] text-[9px] font-bold px-1.5 py-0.5 rounded">
                        {settlementSummary.totalShortfall > 0 ? 'Shortfall' : 'Clear'}
                      </span>
                    </div>
                    <span className="text-xl font-black text-[#DC2626] block mt-1">
                      ₹{settlementSummary.totalShortfall.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Requires audit check
                    </span>
                  </div>
                </div>

                {/* Shortfall Alert */}
                {settlementSummary.totalShortfall > 0 && (
                  <div className="bg-[#FEF2F2] border border-red-200 rounded-xl p-3 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <p className="text-xs text-red-700 leading-snug">
                      <span className="font-extrabold">Unresolved Shortfall:</span> Cash shortfall detected across {settlementSummary.awaitingReviewCount} pending shift(s)
                      {settlementSummary.flaggedPartnerLabel ? ` (${settlementSummary.flaggedPartnerLabel})` : ''}.
                    </p>
                  </div>
                )}
              </div>

              <p className="text-[10px] text-slate-400 font-medium pt-2">
                Final settlement deadline: 21:30 IST
              </p>
            </div>
          </div>

          {/* Section 5: Delivery Partner Cylinder Custody Table */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                  Delivery Partner Cylinder Custody
                </h3>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                  Inbound all-vehicle inventory & handover status in real-time
                </p>
              </div>
              <button
                type="button"
                className="bg-white hover:bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 transition cursor-pointer shadow-2xs"
              >
                <span>View All Delivery Partners</span>
                <span className="ml-1">&gt;</span>
              </button>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                    <th className="pb-3 pl-1">DELIVERY PARTNER</th>
                    <th className="pb-3 text-center">FILLED CYLINDERS HELD</th>
                    <th className="pb-3 text-center">EMPTY CYLINDERS HELD</th>
                    <th className="pb-3">VAN LOAD RATIO</th>
                    <th className="pb-3 text-right pr-1">SETTLEMENT STATUS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {custodyRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 font-medium">
                        No active partner custody records found.
                      </td>
                    </tr>
                  ) : (
                    custodyRows.map((row) => {
                      const initials = row.name
                        .split(' ')
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase();
                      const totalHeld = row.filledHeld + row.emptyHeld;
                      const pct = Math.min(100, Math.round((totalHeld / Math.max(1, row.capacity)) * 100));
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3.5 pl-1">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                                {initials}
                              </div>
                              <div>
                                <p className="font-extrabold text-slate-900">{row.name}</p>
                                <p className="text-[11px] text-slate-400">
                                  ID: {row.partnerCode} · {row.phone}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 text-center">
                            <span className="inline-block bg-[#FEE2E2] text-[#DC2626] font-bold text-xs px-3 py-1 rounded-full">
                              {row.filledHeld} Filled
                            </span>
                          </td>
                          <td className="py-3.5 text-center">
                            <span className="inline-block bg-[#EFF6FF] text-[#2563EB] font-bold text-xs px-3 py-1 rounded-full">
                              {row.emptyHeld} Empty
                            </span>
                          </td>
                          <td className="py-3.5">
                            <div className="space-y-1 max-w-[140px]">
                              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full bg-slate-900 rounded-full"
                                  style={{ width: `${pct}%` }}
                                ></div>
                              </div>
                              <span className="text-[10px] text-slate-500 font-medium block">
                                {totalHeld} / {row.capacity} slots
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 text-right pr-1">
                            <span
                              className={`inline-block text-xs font-semibold px-3 py-1 rounded-full ${
                                row.settlementStatus === 'Verified'
                                  ? 'bg-[#DCFCE7] text-[#16A34A]'
                                  : row.settlementStatus === 'Submitted'
                                  ? 'bg-[#EEF2FF] text-[#4F46E5]'
                                  : row.settlementStatus === 'Under Review'
                                  ? 'bg-[#FEF3C7] text-amber-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {row.settlementStatus}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100 gap-2">
              <p>*Field custody represents stock physically loaded on transit vehicles; distinct from depot warehouse records.</p>
              <p className="font-bold text-slate-800">
                Total in Transit:{' '}
                <span className="text-[#DC2626]">
                  {custodyRows.reduce((s, r) => s + r.filledHeld, 0)} Filled
                </span>{' '}
                ·{' '}
                <span className="text-[#2563EB]">
                  {custodyRows.reduce((s, r) => s + r.emptyHeld, 0)} Empty
                </span>
              </p>
            </div>
          </div>

          {/* Section 6: 2 Columns Row (Invoices & Payments & Expense Approvals) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Col 1: Invoices & Payments */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                    Invoices & Payments
                  </h3>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Chronological ledger & customer balance tracking
                  </p>
                </div>
                <button
                  type="button"
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 cursor-pointer"
                >
                  <span>View All Invoices</span>
                  <span>&rarr;</span>
                </button>
              </div>

              {/* Strip KPIs */}
              <div className="grid grid-cols-4 gap-2 bg-[#F8FAFC] rounded-xl p-3 border border-slate-100 text-center">
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase block">INVOICES TODAY</span>
                  <span className="text-base font-black text-slate-900 block mt-0.5">{recentInvoices.length}</span>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]"></span>
                    <span className="text-[9px] font-bold text-slate-400 uppercase">PAID</span>
                  </div>
                  <span className="text-base font-black text-[#16A34A] block mt-0.5">
                    {recentInvoices.filter((i) => i.status === 'PAID').length}
                  </span>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                    <span className="text-[9px] font-bold text-slate-400 uppercase">PARTIALLY PAID</span>
                  </div>
                  <span className="text-base font-black text-amber-600 block mt-0.5">
                    {recentInvoices.filter((i) => i.status === 'PARTIALLY_PAID').length}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase block">CUSTOMER DUES</span>
                  <span className="text-base font-black text-slate-900 block mt-0.5">
                    ₹{recentInvoices.reduce((sum, i) => sum + (i.balance || 0), 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Table of Invoices */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                      <th className="pb-2.5">INVOICE #</th>
                      <th className="pb-2.5">CUSTOMER</th>
                      <th className="pb-2.5">AMOUNT</th>
                      <th className="pb-2.5">PAID</th>
                      <th className="pb-2.5">BALANCE</th>
                      <th className="pb-2.5 text-right">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentInvoices.length > 0 ? (
                      recentInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-2.5 font-bold text-slate-900">{inv.invoiceNumber}</td>
                          <td className="py-2.5">
                            <span className="font-bold text-slate-800 block">{inv.customerName}</span>
                            <span className="text-[10px] text-slate-400">{inv.customerCode}</span>
                          </td>
                          <td className="py-2.5 font-semibold text-slate-900">₹{inv.amount.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 font-semibold text-[#16A34A]">₹{inv.paid.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 font-bold text-amber-600">₹{inv.balance.toLocaleString('en-IN')}</td>
                          <td className="py-2.5 text-right">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              inv.status === 'PAID'
                                ? 'bg-[#DCFCE7] text-[#16A34A]'
                                : inv.status === 'PARTIALLY_PAID'
                                ? 'bg-[#FEF3C7] text-amber-700'
                                : 'bg-[#FEE2E2] text-[#DC2626]'
                            }`}>
                              {inv.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400 font-medium">
                          No customer invoices recorded yet. Start by dispatching cylinders and completing customer deliveries.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* FIFO Rules Enforced Footer */}
              <div className="flex items-center gap-2 pt-2 text-[11px] text-slate-500 font-medium">
                <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
                <span>FIFO Rules Enforced: Incoming payments auto-allocate strictly to oldest customer invoices first.</span>
              </div>
            </div>

            {/* Col 2: Expense Approvals */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                    Expense Approvals
                  </h3>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Delivery partner operational claims & fuel vouchers
                  </p>
                </div>
                <button
                  type="button"
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 cursor-pointer"
                >
                  <span>Review Expenses</span>
                  <span>&rarr;</span>
                </button>
              </div>

              {/* 4 Stat Boxes (2x2) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">AWAITING APPROVAL</span>
                    <span className="bg-[#FEF3C7] text-amber-700 text-[9px] font-bold px-1.5 py-0.5 rounded">Action</span>
                  </div>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="text-xl font-black text-slate-900">{expenseSummary.pendingCount}</span>
                    <span className="text-xs font-medium text-slate-500">claims</span>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    ₹{expenseSummary.pendingTotal.toLocaleString('en-IN')} pending total
                  </span>
                </div>

                <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">APPROVED TODAY</span>
                  <span className="text-xl font-black text-slate-900 block mt-1">
                    ₹{expenseSummary.approvedTodayAmount.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    {expenseSummary.approvedTodayCount} claims settled
                  </span>
                </div>

                <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">REJECTED TODAY</span>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="text-xl font-black text-slate-900">{expenseSummary.rejectedTodayCount}</span>
                    <span className="text-xs font-medium text-slate-500">claims</span>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Today&apos;s rejections</span>
                </div>

                <div className="bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">EXPENSES THIS MONTH</span>
                  <span className="text-xl font-black text-slate-900 block mt-1">
                    ₹{expenseSummary.monthlyTotal.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">Current month total</span>
                </div>
              </div>

              {/* Pending Claim Action Item */}
              {expenseSummary.latestPendingClaim ? (
                <div className="bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-red-50 text-red-600 shrink-0 mt-0.5">
                      <Receipt className="w-4 h-4" />
                    </div>
                    <div>
                      <h5 className="text-xs font-bold text-slate-900">
                        {expenseSummary.latestPendingClaim.categoryLabel} — {expenseSummary.latestPendingClaim.claimNumber}
                      </h5>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {expenseSummary.latestPendingClaim.partnerName} · ₹{expenseSummary.latestPendingClaim.amount.toLocaleString('en-IN')}
                        {expenseSummary.latestPendingClaim.description ? ` · ${expenseSummary.latestPendingClaim.description}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {fuelClaimStatus === 'PENDING' ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const claimId = expenseSummary.latestPendingClaim?.id;
                            if (!claimId) return;
                            const res = await fetch(`/api/expenses/${claimId}/review`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ status: 'APPROVED' }),
                            });
                            if (res.ok) {
                              setFuelClaimStatus('APPROVED');
                              await fetchMetrics();
                            }
                          }}
                          className="bg-[#16A34A] hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-2xs transition cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const claimId = expenseSummary.latestPendingClaim?.id;
                            if (!claimId) return;
                            const res = await fetch(`/api/expenses/${claimId}/review`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ status: 'REJECTED', adminRemark: 'Rejected from dashboard' }),
                            });
                            if (res.ok) {
                              setFuelClaimStatus('REJECTED');
                              await fetchMetrics();
                            }
                          }}
                          className="bg-white hover:bg-slate-100 border border-slate-200/90 text-slate-700 font-bold text-xs px-3 py-1.5 rounded-lg transition cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    ) : fuelClaimStatus === 'APPROVED' ? (
                      <span className="bg-[#DCFCE7] text-[#16A34A] font-bold text-xs px-2.5 py-1 rounded-md flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        Approved
                      </span>
                    ) : (
                      <span className="bg-[#FEE2E2] text-[#DC2626] font-bold text-xs px-2.5 py-1 rounded-md flex items-center gap-1">
                        <X className="w-3.5 h-3.5 stroke-[2.5]" />
                        Rejected
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-[#F8FAFC] border border-slate-200/90 rounded-xl p-3.5 text-xs text-slate-500 font-medium text-center">
                  No pending expense claims awaiting approval.
                </div>
              )}

              {/* Expense Budget Progress */}
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                <span>Budget Cap: ₹60,000 / month</span>
                <span className="font-bold text-slate-900">
                  {Math.min(100, Math.round((expenseSummary.monthlyTotal / 60000) * 1000) / 10)}% consumed
                </span>
              </div>
            </div>
          </div>

          {/* Section 7: Operational Alerts & Exceptions */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-slate-900 tracking-tight">
                  Operational Alerts & Exceptions
                </h3>
                <span className="bg-[#FEE2E2] text-[#DC2626] font-bold text-[10px] px-2 py-0.5 rounded-md">
                  {alertsMarkedRead
                    ? 0
                    : [
                        depotFilled < 200,
                        settlementSummary.totalShortfall > 0,
                        (highestEmptiesPartner?.emptyHeld ?? 0) > 0,
                        expenseSummary.pendingCount > 0,
                        partiallyPaidCount > 0,
                      ].filter(Boolean).length}{' '}
                  {alertsMarkedRead ? 'Unread' : 'Active'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAlertsMarkedRead(true);
                  setToastMessage('All operational alerts marked as read.');
                  setTimeout(() => setToastMessage(null), 3000);
                }}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{alertsMarkedRead ? 'All Read' : 'Mark All Read'}</span>
              </button>
            </div>
            <p className="text-xs text-slate-400 font-medium -mt-2">
              Critical items requiring immediate administrator intervention
            </p>

            {/* 5 Column Alert Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 pt-1">
              {/* Alert 1 */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="bg-[#FEF3C7] text-amber-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                      INVENTORY
                    </span>
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  </div>
                  <h5 className="text-[11px] font-black text-slate-900 uppercase tracking-tight">
                    LOW CYLINDER STOCK
                  </h5>
                  <div className="flex items-baseline gap-1">
                    <span className="text-lg font-black text-slate-900">{depotFilled}</span>
                    <span className="text-xs font-medium text-slate-500">Units</span>
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium">Threshold: 200 units</p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/inventory')}
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 pt-1 cursor-pointer"
                >
                  <span>Order Indent</span>
                  <span>&rarr;</span>
                </button>
              </div>

              {/* Alert 2 */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="bg-[#FEE2E2] text-[#DC2626] text-[9px] font-bold px-1.5 py-0.5 rounded">
                      SETTLEMENT
                    </span>
                    <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                  </div>
                  <h5 className="text-[11px] font-black text-[#DC2626] uppercase tracking-tight">
                    CASH SHORTFALL
                  </h5>
                  <span className="text-lg font-black text-[#DC2626] block">
                    ₹{settlementSummary.totalShortfall.toLocaleString('en-IN')}
                  </span>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {settlementSummary.flaggedPartnerLabel || 'All shifts reconciled'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/settlements')}
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 pt-1 cursor-pointer"
                >
                  <span>View Discrepancy</span>
                  <span>&rarr;</span>
                </button>
              </div>

              {/* Alert 3 */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="bg-[#EFF6FF] text-blue-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                      FIELD TRANSIT
                    </span>
                    <Package className="w-3.5 h-3.5 text-blue-500" />
                  </div>
                  <h5 className="text-[11px] font-black text-slate-900 uppercase tracking-tight">
                    FIELD EMPTIES HELD
                  </h5>
                  <div className="flex items-baseline gap-1">
                    <span className="text-lg font-black text-slate-900">
                      {highestEmptiesPartner?.emptyHeld ?? 0}
                    </span>
                    <span className="text-xs font-medium text-slate-500">cylinders</span>
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {highestEmptiesPartner ? `${highestEmptiesPartner.name} van` : 'No empties in vans'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/delivery-partners')}
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 pt-1 cursor-pointer"
                >
                  <span>Reconcile Stock</span>
                  <span>&rarr;</span>
                </button>
              </div>

              {/* Alert 4 */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="bg-[#FEF3C7] text-amber-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                      APPROVAL
                    </span>
                    <FileText className="w-3.5 h-3.5 text-amber-500" />
                  </div>
                  <h5 className="text-[11px] font-black text-slate-900 uppercase tracking-tight">
                    PENDING CLAIMS ({expenseSummary.pendingCount})
                  </h5>
                  <span className="text-lg font-black text-slate-900 block">
                    ₹{expenseSummary.pendingTotal.toLocaleString('en-IN')}
                  </span>
                  <p className="text-[10px] text-slate-400 font-medium">Awaiting signoff</p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/expenses')}
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 pt-1 cursor-pointer"
                >
                  <span>Review Claims</span>
                  <span>&rarr;</span>
                </button>
              </div>

              {/* Alert 5 */}
              <div className="bg-[#F8FAFC] rounded-xl p-3.5 border border-slate-100 space-y-2 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="bg-[#EEF2F6] text-slate-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                      LEDGER
                    </span>
                    <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                  </div>
                  <h5 className="text-[11px] font-black text-slate-900 uppercase tracking-tight">
                    PARTIALLY PAID INVOICES
                  </h5>
                  <div className="flex items-baseline gap-1">
                    <span className="text-lg font-black text-slate-900">{partiallyPaidCount}</span>
                    <span className="text-xs font-medium text-slate-500">bills</span>
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium">Requires customer audit</p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/admin/invoices-payments')}
                  className="text-xs font-bold text-[#E81B24] hover:text-red-700 flex items-center gap-1 pt-1 cursor-pointer"
                >
                  <span>View Accounts</span>
                  <span>&rarr;</span>
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* Quick Issue Card Modal (New Dispatch) */}
        {showNewDispatchModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-2xs p-4 overflow-y-auto">
            <div className="w-full max-w-[480px] bg-white rounded-[24px] p-6 sm:p-7 shadow-2xl border border-slate-100 my-8 space-y-4 animate-in fade-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#FEECEC] flex items-center justify-center shrink-0">
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#BC0118"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="3" y="4" width="18" height="17" rx="3" />
                      <path d="M10 12h7" />
                      <path d="m14 9 3 3-3 3" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900 tracking-tight leading-snug">
                      Quick Issue Card
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      Floor Custody Gate Transfer
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-[#4B6B94] bg-[#EEF3FB] px-2.5 py-1 rounded-md shrink-0 tracking-wider">
                    GATE-PASS #GP-1095
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewDispatchModal(false)}
                    className="p-1 -mr-1 text-slate-400 hover:text-slate-700 cursor-pointer transition"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="border-b border-slate-100 my-2" />

              <form onSubmit={handleConfirmGatePass} className="space-y-4">
                {/* Select Delivery Partner */}
                <div>
                  <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                    SELECT DELIVERY PARTNER
                  </label>
                  <div className="relative">
                    <select
                      value={dispatchPartner}
                      onChange={(e) => setDispatchPartner(e.target.value)}
                      className="w-full bg-[#F1F4FA] rounded-2xl px-4 py-3 pr-10 text-xs sm:text-sm font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                    >
                      {dispatchDrivers.length === 0 ? (
                        <option value="">No Active Partners - Onboard Partner First</option>
                      ) : (
                        dispatchDrivers.map((d) => {
                          const val = `${d.name} (${d.code}) · ${d.route}`;
                          return (
                            <option key={d.code} value={val}>
                              {val}
                            </option>
                          );
                        })
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-600 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                  </div>
                </div>

                {/* 3-Column Custody Summary */}
                <div className="bg-[#F1F4FA] rounded-2xl p-3.5 sm:p-4 grid grid-cols-3 gap-2">
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                      AGENCY FILLED
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-[#047857] block">
                      {warehouseCylinders > 0 ? `${warehouseCylinders} units ready` : '0 units ready'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                      PARTNER CUSTODY
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight block">
                      {(() => {
                        const curDriver = dispatchDrivers.find(
                          (d) => `${d.name} (${d.code}) · ${d.route}` === dispatchPartner
                        );
                        return `${curDriver?.filled || 0} Filled · ${curDriver?.empty || 0}\nEmpty`;
                      })()}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                      TODAY&apos;S PREV<br />ISSUED
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-[#BC0118] block mt-0.5">
                      {(() => {
                        const curDriver = dispatchDrivers.find(
                          (d) => `${d.name} (${d.code}) · ${d.route}` === dispatchPartner
                        );
                        return `${curDriver?.todayIssued || 0} units`;
                      })()}
                    </span>
                  </div>
                </div>

                {/* Dynamic Cylinder Rows */}
                <div className="space-y-3">
                  {dispatchRows.map((row) => (
                    <div key={row.id} className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                          CYLINDER TYPE
                        </label>
                        <div className="relative">
                          <select
                            value={row.type}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDispatchRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, type: val } : r))
                              );
                            }}
                            className="w-full bg-[#F1F4FA] rounded-2xl px-4 py-3 pr-8 text-xs sm:text-sm font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer truncate"
                          >
                            <option value="15 kg Domestic">15 kg Domestic</option>
                            <option value="33 kg Domestic">33 kg Domestic</option>
                            <option value="19.5 kg Commercial">19.5 kg Commercial</option>
                            <option value="47.5 kg Industrial">47.5 kg Industrial</option>
                            <option value="5 kg Domestic">5 kg Domestic</option>
                          </select>
                          <ChevronDown className="w-4 h-4 text-slate-600 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                          FILLED CYLINDERS ISSUED
                        </label>
                        <div className="bg-[#F1F4FA] rounded-2xl px-4 py-2.5 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => handleUpdateRowQty(row.id, -1)}
                            className="text-slate-900 font-extrabold text-xl hover:text-red-600 px-2 cursor-pointer transition select-none"
                          >
                            −
                          </button>
                          <span className="text-sm sm:text-base font-extrabold text-slate-900">
                            {row.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateRowQty(row.id, 1)}
                            className="text-slate-900 font-extrabold text-xl hover:text-red-600 px-2 cursor-pointer transition select-none"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Cylinder Type Button */}
                <button
                  type="button"
                  onClick={handleAddCylinderRow}
                  className="w-full bg-[#F1F4FA] hover:bg-slate-200 active:scale-98 text-slate-900 font-bold text-xs sm:text-sm py-3.5 rounded-2xl flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 text-slate-900 stroke-[2.2]" />
                  <span>Add Cylinder Type</span>
                </button>

                <p className="text-[11px] italic text-slate-500 font-medium leading-relaxed">
                  * Gate handover requires driver physical signature upon loading into delivery three-wheeler/van.
                </p>

                {/* Submit Button */}
                <button
                  type="submit"
                  className="w-full bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-sm py-3.5 rounded-2xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-white stroke-[2.2]" />
                  <span>Confirm &amp; Issue Gate Pass</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Action Toast Alert */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs sm:text-sm font-semibold border border-slate-700 animate-in fade-in slide-in-from-bottom-3 duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
