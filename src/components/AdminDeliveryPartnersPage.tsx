'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import AdminSidebar from './AdminSidebar';
import AdminProfileBranchMenu from './AdminProfileBranchMenu';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { useAdminPermissions } from '@/hooks/useAdminPermissions';
import { getCanonicalProductCode } from '@/lib/product-codes';
import { paginateItems, getVisiblePageNumbers } from '@/lib/pagination';
import { downloadCsv } from '@/lib/export-utils';
import {
  Users,
  Search,
  Bell,
  ChevronDown,
  Download,
  Plus,
  Copy,
  ExternalLink,
  RotateCcw,
  AlertTriangle,
  Package,
  Wallet,
  UserCheck,
  Check,
  X,
  Printer,
  ChevronLeft,
  ChevronRight,
  MapPin,
  ArrowLeft,
  ShieldAlert,
  Building2,
  QrCode,
  Smartphone,
  FileText,
  Calendar,
  Truck,
  User,
  Shield,
  Camera,
  Layers,
  CreditCard,
} from 'lucide-react';

export interface PartnerRecord {
  id: string;
  name: string;
  code: string;
  initials: string;
  avatarBg: string;
  avatarText: string;
  joinedDate: string;
  phone: string;
  area: string;
  isStandbyArea?: boolean;
  customersCount: number;
  filledCylinders: number;
  emptyCylinders: number;
  cylinderTypeLabel?: string;
  status: 'Active' | 'Standby' | 'On Leave';
  photoUrl?: string | null;
  hasWarning?: boolean;
  todayDeliveries: number;
  activeGatePass?: {
    code: string;
    issuedAt: string;
    loadedUnits: number;
    operator: string;
    status: 'Confirmed' | 'Pending';
  };
  custodyLogs: Array<{
    id: string;
    action: string;
    customer: string;
    time: string;
    changeText: string;
  }>;
}

const initialPartners: PartnerRecord[] = [];

interface AdminDeliveryPartnersPageProps {
  initialViewMode?: 'list' | 'add';
}

export default function AdminDeliveryPartnersPage({
  initialViewMode = 'list',
}: AdminDeliveryPartnersPageProps) {
  const { can } = useAdminPermissions();
  const { selectedBranch, activeBranchLabel } = useAdminBranch();
  const [viewMode, setViewMode] = useState<'list' | 'add'>(initialViewMode);
  const [partners, setPartners] = useState<PartnerRecord[]>(initialPartners);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [areaFilter, setAreaFilter] = useState('All Areas');
  const [assignmentFilter, setAssignmentFilter] = useState('All');
  const [custodyFilter, setCustodyFilter] = useState('All');
  const [settlementFilter, setSettlementFilter] = useState('All');

  // Detail Drawer Active Tab
  const [detailTab, setDetailTab] = useState<'Custody Ledger' | 'Customers' | 'Settlement'>('Custody Ledger');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Toast State
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Quick Issue Modal State
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueSize, setIssueSize] = useState('14.2 kg Domestic (Red)');
  const [issueQuantity, setIssueQuantity] = useState(10);

  // Full Onboard Partner Form State
  const [onboardFullName, setOnboardFullName] = useState('');
  const [onboardPrimaryPhone, setOnboardPrimaryPhone] = useState('');
  const [onboardEmergencyPhone, setOnboardEmergencyPhone] = useState('');
  const [onboardDob, setOnboardDob] = useState('');
  const [onboardAadhaar, setOnboardAadhaar] = useState('');
  const [onboardLicense, setOnboardLicense] = useState('');
  const [onboardAddress, setOnboardAddress] = useState('');
  const [onboardBeat, setOnboardBeat] = useState('Simmakkal Route (Old City Commercial)');
  const [onboardEffectiveDate, setOnboardEffectiveDate] = useState('');
  const [onboardVehicleType, setOnboardVehicleType] = useState('Commercial Van (30 cyl capacity)');
  const [onboardPlateNumber, setOnboardPlateNumber] = useState('');
  const [onboardCustodyLimit, setOnboardCustodyLimit] = useState('30');
  const [onboardHandoverDock, setOnboardHandoverDock] = useState(
    'Madurai Central Depot - Bay A (Three-wheeler)'
  );
  const [onboardGrantAppAccess, setOnboardGrantAppAccess] = useState(true);
  const [onboardSendOtpSms, setOnboardSendOtpSms] = useState(true);
  const [onboardIndemnityBond, setOnboardIndemnityBond] = useState(true);
  const [onboardCashLimit, setOnboardCashLimit] = useState('50,000');

  const dobInputRef = useRef<HTMLInputElement>(null);
  const effectiveDateInputRef = useRef<HTMLInputElement>(null);
  const partnerPhotoInputRef = useRef<HTMLInputElement>(null);
  const [onboardPhotoUrl, setOnboardPhotoUrl] = useState<string | null>(null);
  const [maxDobDate, setMaxDobDate] = useState('');

  const clearanceSteps = useMemo(() => {
    const hasKyc =
      onboardFullName.trim().length > 0 &&
      onboardPrimaryPhone.replace(/\D/g, '').length >= 10 &&
      onboardDob.trim().length > 0 &&
      onboardAadhaar.trim().length > 0;
    const hasLicense = onboardLicense.trim().length > 0;
    const hasVehicleAndRoute =
      onboardBeat.trim().length > 0 &&
      onboardEffectiveDate.trim().length > 0 &&
      onboardPlateNumber.trim().length > 0 &&
      Number(onboardCustodyLimit) > 0;
    const hasCompliance =
      onboardIndemnityBond && onboardCashLimit.replace(/\D/g, '').length > 0;

    return [
      {
        id: 'kyc',
        title: '1. Demographic & Contact KYC',
        subtitle: 'Name, phone, DOB & Aadhaar national identity check',
        ready: hasKyc,
      },
      {
        id: 'license',
        title: '2. Commercial Driving License (LMV)',
        subtitle: 'Valid LMV/HMV permit for hazardous material transit',
        ready: hasLicense,
      },
      {
        id: 'vehicle',
        title: '3. Vehicle & Safe Cylinder Cap',
        subtitle: 'Route beat, shift date, plate & custody threshold',
        ready: hasVehicleAndRoute,
      },
      {
        id: 'compliance',
        title: '4. App Access & Security Bond',
        subtitle: 'Indemnity bond on file & daily cash holding limit',
        ready: hasCompliance,
      },
    ];
  }, [
    onboardFullName,
    onboardPrimaryPhone,
    onboardDob,
    onboardAadhaar,
    onboardLicense,
    onboardBeat,
    onboardEffectiveDate,
    onboardPlateNumber,
    onboardCustodyLimit,
    onboardIndemnityBond,
    onboardCashLimit,
  ]);

  const completedClearanceSteps = clearanceSteps.filter((s) => s.ready).length;

  const badgeInitials = useMemo(() => {
    const parts = onboardFullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'SG';
    return parts
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }, [onboardFullName]);

  useEffect(() => {
    let isMounted = true;
    interface DriverApiRecord {
      id: string;
      code: string;
      name: string;
      phone: string;
      altPhone?: string | null;
      address?: string | null;
      bloodGroup?: string | null;
      status: string;
      joiningDate?: string | null;
      filledCylinders?: number;
      emptyCylinders?: number;
      cylinderTypeLabel?: string;
      todayDeliveries?: number;
      customersCount?: number;
      photoUrl?: string | null;
      hasWarning?: boolean;
      activeGatePass?: PartnerRecord['activeGatePass'] | null;
      custodyLogs?: PartnerRecord['custodyLogs'];
    }

    const branchQuery =
      selectedBranch && selectedBranch !== 'ALL'
        ? `?branch=${encodeURIComponent(selectedBranch)}`
        : '';
    fetch(`/api/drivers${branchQuery}`)
      .then((res) => res.json())
      .then((json) => {
        if (!isMounted) return;
        const cutoff = new Date();
        cutoff.setFullYear(cutoff.getFullYear() - 21);
        setMaxDobDate(cutoff.toISOString().split('T')[0]);
        if (json?.success && Array.isArray(json?.data?.partners)) {
          if (json.data.partners.length === 0) {
            setPartners([]);
            setSelectedPartnerId('');
            return;
          }
          const apiPartners: PartnerRecord[] = json.data.partners.map((p: DriverApiRecord) => {
            const initials = p.name
              ? p.name
                  .split(' ')
                  .map((n: string) => n[0])
                  .join('')
                  .substring(0, 2)
                  .toUpperCase()
              : 'DP';

            return {
              id: p.code || p.id,
              name: p.name,
              code: p.code || p.id,
              initials,
              avatarBg: 'bg-red-100',
              avatarText: 'text-[#BC0118]',
              joinedDate: p.joiningDate
                ? `Joined ${new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(p.joiningDate))}`
                : 'Joined 2024',
              phone: p.phone,
              area: p.address?.split(',')?.[0] || 'Central Madurai',
              customersCount: p.customersCount || 0,
              filledCylinders: p.filledCylinders || 0,
              emptyCylinders: p.emptyCylinders || 0,
              cylinderTypeLabel: p.cylinderTypeLabel || '14.2 kg Domestic',
              status: p.status === 'SUSPENDED' ? 'On Leave' : (p.status === 'OFF_DUTY' ? 'Standby' : 'Active'),
              photoUrl: p.photoUrl || null,
              hasWarning: Boolean(p.hasWarning),
              todayDeliveries: p.todayDeliveries || 0,
              activeGatePass: p.activeGatePass || undefined,
              custodyLogs: Array.isArray(p.custodyLogs) ? p.custodyLogs : [],
            };
          });

          setPartners(apiPartners);
          if (apiPartners.length > 0) {
            setSelectedPartnerId((prevId) => {
              if (prevId && apiPartners.some((p) => p.id === prevId || p.code === prevId)) {
                return prevId;
              }
              return apiPartners[0].id;
            });
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load drivers from API:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedBranch]);

  useEffect(() => {
    if (viewMode !== 'add') return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem('sg_partner_onboard_draft');
        if (!raw) return;
        const d = JSON.parse(raw);
        if (d.onboardFullName) setOnboardFullName(d.onboardFullName);
        if (d.onboardPrimaryPhone) setOnboardPrimaryPhone(d.onboardPrimaryPhone);
        if (d.onboardEmergencyPhone) setOnboardEmergencyPhone(d.onboardEmergencyPhone);
        if (d.onboardDob) setOnboardDob(d.onboardDob);
        if (d.onboardAadhaar) setOnboardAadhaar(d.onboardAadhaar);
        if (d.onboardLicense) setOnboardLicense(d.onboardLicense);
        if (d.onboardAddress) setOnboardAddress(d.onboardAddress);
        if (d.onboardBeat) setOnboardBeat(d.onboardBeat);
        if (d.onboardEffectiveDate) setOnboardEffectiveDate(d.onboardEffectiveDate);
        if (d.onboardVehicleType) setOnboardVehicleType(d.onboardVehicleType);
        if (d.onboardPlateNumber) setOnboardPlateNumber(d.onboardPlateNumber);
        if (d.onboardCustodyLimit) setOnboardCustodyLimit(d.onboardCustodyLimit);
        if (d.onboardHandoverDock) setOnboardHandoverDock(d.onboardHandoverDock);
        if (d.onboardCashLimit) setOnboardCashLimit(d.onboardCashLimit);
      } catch {
        // ignore invalid draft JSON
      }
    });
    return () => {
      active = false;
    };
  }, [viewMode]);

  const triggerToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3000);
  };

  const selectedPartner = useMemo(() => {
    return partners.find((p) => p.id === selectedPartnerId || p.code === selectedPartnerId) || partners[0] || null;
  }, [partners, selectedPartnerId]);

  const partnerStats = useMemo(() => {
    const total = partners.length;
    const active = partners.filter((p) => p.status === 'Active').length;
    const activePct = total > 0 ? Math.round((active / total) * 100) : 0;
    const holdingPartners = partners.filter((p) => (p.filledCylinders || 0) > 0 || (p.emptyCylinders || 0) > 0).length;
    const totalFilledHolding = partners.reduce((sum, p) => sum + (p.filledCylinders || 0), 0);
    const totalEmptyHolding = partners.reduce((sum, p) => sum + (p.emptyCylinders || 0), 0);
    return {
      total,
      active,
      activePct,
      holdingPartners,
      totalFilledHolding,
      totalEmptyHolding,
    };
  }, [partners]);

  // Filtering Logic
  const filteredPartners = useMemo(() => {
    const list = partners.filter((p) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = p.name.toLowerCase().includes(q);
        const matchesCode = p.code.toLowerCase().includes(q);
        const matchesPhone = p.phone.toLowerCase().includes(q);
        const matchesArea = p.area.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesPhone && !matchesArea) return false;
      }

      if (statusFilter !== 'All') {
        if (p.status !== statusFilter) return false;
      }

      if (areaFilter !== 'All Areas') {
        if (!p.area.toLowerCase().includes(areaFilter.toLowerCase())) return false;
      }

      if (assignmentFilter !== 'All') {
        if (assignmentFilter === 'Assigned' && p.customersCount === 0) return false;
        if (assignmentFilter === 'Unassigned' && p.customersCount > 0) return false;
      }

      if (custodyFilter !== 'All') {
        if (custodyFilter === 'Holding Cylinders' && p.filledCylinders === 0 && p.emptyCylinders === 0)
          return false;
        if (custodyFilter === 'No Cylinders' && (p.filledCylinders > 0 || p.emptyCylinders > 0))
          return false;
      }

      if (settlementFilter !== 'All') {
        if (settlementFilter === 'Action Required' && !p.hasWarning) return false;
        if (settlementFilter === 'Settled' && p.hasWarning) return false;
      }

      return true;
    });

    const seen = new Set<string>();
    return list.filter((p) => {
      const key = (p.id || p.code).toUpperCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [partners, searchQuery, statusFilter, areaFilter, assignmentFilter, custodyFilter, settlementFilter]);

  const handleClearFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setAreaFilter('All Areas');
    setAssignmentFilter('All');
    setCustodyFilter('All');
    setSettlementFilter('All');
    triggerToast('All filters cleared');
  };

  const handleCopyPhone = (phone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(phone);
    triggerToast(`Copied phone: ${phone}`);
  };

  const handleExportCSV = () => {
    const headers = ['Partner ID', 'Name', 'Phone', 'Area', 'Customers', 'Filled Custody', 'Empty Custody', 'Status'];
    const rows = filteredPartners.map((p) => [
      p.code,
      p.name,
      p.phone,
      p.area,
      p.customersCount.toString(),
      p.filledCylinders.toString(),
      p.emptyCylinders.toString(),
      p.status,
    ]);

    downloadCsv('supergas_delivery_partners.csv', headers, rows);
  };

  // Submit the Full Onboarding form
  const handleCompleteOnboardPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardFullName.trim()) return;
    const effectiveMaxDob =
      maxDobDate ||
      (() => {
        const cutoff = new Date();
        cutoff.setFullYear(cutoff.getFullYear() - 21);
        return cutoff.toISOString().split('T')[0];
      })();
    if (onboardDob && onboardDob > effectiveMaxDob) {
      triggerToast('Driver must be at least 21 years old.');
      return;
    }

    try {
      const res = await fetch('/api/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: onboardFullName.trim(),
          phone: `+91 ${onboardPrimaryPhone.trim().replace(/^\+91\s*/, '')}`,
          altPhone: onboardEmergencyPhone ? `+91 ${onboardEmergencyPhone.trim().replace(/^\+91\s*/, '')}` : null,
          address: onboardAddress,
          bloodGroup: 'O+ (Rh Pos)',
          dateOfBirth: onboardDob || undefined,
          joiningDate: onboardEffectiveDate || undefined,
          aadhaarNumber: onboardAadhaar || undefined,
          licenseNumber: onboardLicense || undefined,
          beat: onboardBeat || undefined,
          vehicleType: onboardVehicleType || undefined,
          plateNumber: onboardPlateNumber || undefined,
          custodyLimit: onboardCustodyLimit || undefined,
          handoverDock: onboardHandoverDock || undefined,
          grantAppAccess: onboardGrantAppAccess,
          indemnityBond: onboardIndemnityBond,
          cashLimit: onboardCashLimit || undefined,
          photoUrl: onboardPhotoUrl || undefined,
          ...(selectedBranch !== 'ALL' ? { branch: selectedBranch } : {}),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success && json.data?.partner) {
        const p = json.data.partner;
        const initials = onboardFullName
          .split(' ')
          .map((n) => n[0])
          .join('')
          .substring(0, 2)
          .toUpperCase();

        const created: PartnerRecord = {
          id: p.partnerCode || p.id,
          name: p.name,
          code: p.partnerCode,
          initials: initials || 'DP',
          avatarBg: 'bg-red-100',
          avatarText: 'text-[#BC0118]',
          joinedDate: 'Joined Just Now',
          phone: p.phone,
          area: onboardBeat ? onboardBeat.split('(')[0].trim() : (onboardAddress?.split(',')?.[0] || 'Central Area'),
          customersCount: 0,
          filledCylinders: 0,
          emptyCylinders: 0,
          status: 'Active',
          hasWarning: false,
          todayDeliveries: 0,
          activeGatePass: {
            code: 'Pending First Issue',
            issuedAt: 'Pending Shift First Issue',
            loadedUnits: 0,
            operator: 'Depot Admin',
            status: 'Pending',
          },
          custodyLogs: [
            {
              id: 'log-onboard',
              action: 'Driver Onboarded & Verified',
              customer: p.depot?.name || 'Central Depot',
              time: 'Just Now',
              changeText: 'Credentials Activated in Database',
            },
          ],
        };

        setPartners((prev) => {
          const uniqueKey = (p.partnerCode || p.id).toUpperCase();
          const cleanPrev = prev.filter((item) => (item.code || item.id).toUpperCase() !== uniqueKey);
          return [created, ...cleanPrev];
        });
        setSelectedPartnerId(created.id);
        setViewMode('list');
        const tempPwd = json.data?.credentials?.temporaryPassword;
        triggerToast(
          tempPwd
            ? `Partner ${p.name} (${p.partnerCode}) onboarded! Temporary password: ${tempPwd}`
            : `Partner ${p.name} (${p.partnerCode}) successfully onboarded and saved to database!`
        );
        return;
      }

      const errMsg =
        typeof json.error === 'string'
          ? json.error
          : json.error?.message || 'Failed to onboard delivery partner.';
      triggerToast(errMsg);
    } catch (err) {
      console.error('Failed to save partner to database:', err);
      triggerToast(err instanceof Error ? err.message : 'Network error onboarding partner.');
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartner) return;
    const qty = issueQuantity || 0;
    if (qty <= 0) return;

    try {
      const res = await fetch('/api/inventory/handover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerCode: selectedPartner.code,
          transferType: 'LOAD_VEHICLE',
          notes: `Issued ${qty}x ${issueSize} to ${selectedPartner.name}`,
          items: [
            {
              productCode: getCanonicalProductCode(issueSize),
              filledQuantity: qty,
              emptyQuantity: 0,
            },
          ],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        triggerToast(json.error?.message || 'Failed to issue cylinders in database.');
        return;
      }

      const transferCode = json.data?.transfer?.transferCode || 'Gate Pass';
      setPartners((prev) =>
        prev.map((p) => {
          if (p.id === selectedPartner.id) {
            return {
              ...p,
              filledCylinders: p.filledCylinders + qty,
              custodyLogs: [
                {
                  id: `log-${Date.now()}`,
                  action: `Issued ${qty}x ${issueSize} (${transferCode})`,
                  customer: 'Depot Yard Central',
                  time: 'Just Now',
                  changeText: `+${qty} Filled Issued`,
                },
                ...p.custodyLogs,
              ],
            };
          }
          return p;
        })
      );

      setShowIssueModal(false);
      triggerToast(`${transferCode} issued: ${qty} cylinders to ${selectedPartner.name}`);
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Network error issuing cylinders.');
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
            <span
              onClick={() => setViewMode('list')}
              className="font-bold text-slate-800 cursor-pointer hover:underline"
            >
              Delivery Partners
            </span>
          </div>

          {/* Right Header items: Operational badge, Notifications, Profile */}
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Agency: Operational
            </div>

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

        {/* VIEW 1: Full Onboard New Delivery Partner View (Matching exact attached Figma design) */}
        {viewMode === 'add' ? (
          <form id="onboard-partner-form" onSubmit={handleCompleteOnboardPartner} className="flex-1 flex flex-col justify-between min-h-0">
            <main className="p-6 sm:p-8 space-y-6 max-w-[1600px] w-full mx-auto pb-8">
              {/* Top Action Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className="flex items-center gap-1.5 text-sm font-bold text-slate-800 hover:text-slate-950 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                    <span>Back to Delivery Partners</span>
                  </button>

                  <span className="text-slate-300">·</span>

                  <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs">
                    <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                    <span>ID: DP-006 (Auto-assigned)</span>
                  </div>

                  <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                    <span>Draft / Pending Verification</span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className="px-5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm rounded-xl transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="onboard-partner-form"
                    className="px-5 py-2.5 bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
                  >
                    <UserCheck className="w-4 h-4 stroke-[2.2]" />
                    <span>Onboard &amp; Authorize Partner</span>
                  </button>
                </div>
              </div>

              {/* Banner Section */}
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-red-700 tracking-wider uppercase">
                  <Truck className="w-4 h-4 text-red-600 stroke-[2.2]" />
                  <span>FLEET LOGISTICS / DRIVER AUTHORIZATION MODULE</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                  Onboard New Delivery Partner
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 font-medium max-w-4xl">
                  Register a new field delivery executive, configure vehicle &amp; route beat, assign cylinder custody limits, and grant driver app terminal access for live dispatch cycles.
                </p>
              </div>

              {/* Main Form 2-Column Split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Side Cards (~30% width: cols 4) */}
                <div className="lg:col-span-4 space-y-5">
                  {/* Card 1: Partner Identity Photo */}
                  <div className="bg-white rounded-[24px] p-6 border border-slate-200/90 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-900">Partner Identity Photo</h3>
                      <span className="bg-emerald-100 text-emerald-800 font-extrabold text-[10px] px-2 py-0.5 rounded-md">
                        Required
                      </span>
                    </div>

                    <div className="bg-[#EDF4FF] rounded-2xl p-6 text-center space-y-3 border border-blue-100/60">
                      <div className="w-24 h-24 rounded-full mx-auto overflow-hidden bg-slate-200 border-3 border-white shadow-sm flex items-center justify-center">
                        {onboardPhotoUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={onboardPhotoUrl}
                            alt="Delivery Partner Driver"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xl font-black text-slate-600">{badgeInitials}</span>
                        )}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-900 block">
                          Click or drag partner photo here
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                          Clear frontal photo for mobile terminal badge &amp; customer SMS notification
                        </span>
                      </div>
                      <input
                        ref={partnerPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const formData = new FormData();
                            formData.append('file', file);
                            formData.append('folder', 'partners');
                            const res = await fetch('/api/upload', {
                              method: 'POST',
                              body: formData,
                            });
                            const json = await res.json().catch(() => null);
                            if (res.ok && json?.success && (json.data?.fileUrl || json.data?.url)) {
                              setOnboardPhotoUrl(json.data.fileUrl || json.data.url);
                              triggerToast(`Uploaded photo: ${file.name}`);
                              return;
                            }
                            triggerToast(json?.error?.message || 'Photo upload failed');
                          } catch {
                            triggerToast('Photo upload failed');
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => partnerPhotoInputRef.current?.click()}
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-xs px-4 py-2 rounded-xl shadow-2xs transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-slate-600" />
                        <span>Replace Photo (JPG, PNG max 5MB)</span>
                      </button>
                    </div>

                    {/* Terminal Badge Preview */}
                    <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-[#BC0118] text-white font-black text-[10px] flex items-center justify-center shrink-0">
                          {badgeInitials}
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-900 block">
                            {onboardFullName.trim() || 'Terminal Badge Preview'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium block">
                            {activeBranchLabel !== 'All Branches (HQ)'
                              ? `${activeBranchLabel} Division`
                              : 'Madurai Central Division'}
                          </span>
                        </div>
                      </div>
                      <QrCode className="w-6 h-6 text-slate-600" />
                    </div>
                  </div>

                  {/* Card 2: Onboarding Clearance */}
                  <div className="bg-white rounded-[24px] p-6 border border-slate-200/90 shadow-2xs space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-900">Onboarding Clearance</h3>
                      <span
                        className={`text-xs font-bold ${
                          completedClearanceSteps === clearanceSteps.length
                            ? 'text-emerald-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {completedClearanceSteps} of {clearanceSteps.length} Steps Ready
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {clearanceSteps.map((step) => (
                        <div key={step.id} className="flex items-start gap-2.5">
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition ${
                              step.ready
                                ? 'bg-emerald-500 text-white'
                                : 'border-2 border-slate-300 text-transparent'
                            }`}
                          >
                            {step.ready && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">
                              {step.title}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              {step.subtitle}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Card 3: Cylinder Custody Regulation */}
                  <div className="bg-[#EEF3FB] rounded-[24px] p-5 border border-blue-100 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-red-600 font-bold">
                      <ShieldAlert className="w-4 h-4 stroke-[2.2]" />
                      <span className="text-slate-900 font-extrabold">Cylinder Custody Regulation</span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                      Every authorized driver requires verified commercial driving license and signed physical indemnity bond before cylinder custody can be transferred. Terminal seat caps are bound to terminal credentials.
                    </p>
                  </div>

                  {/* Card 4: DEFAULT TRANSIT GATE */}
                  <div className="bg-white rounded-[24px] p-5 border border-slate-200/90 shadow-2xs space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      DEFAULT TRANSIT GATE
                    </span>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-red-100 text-[#BC0118] flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-extrabold text-slate-900 block">
                          Madurai Central Depot
                        </span>
                        <span className="text-[11px] text-slate-400 font-medium block">
                          Primary Dock Bay 01 (LPG Pressurized)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Side Main Form (~70% width: cols 8) */}
                <div className="lg:col-span-8 space-y-6">
                  {/* Section 1: Personal & Identification (KYC) */}
                  <div className="bg-white rounded-[24px] p-7 border border-slate-200/90 shadow-2xs space-y-5">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-full bg-red-100 text-[#BC0118] font-black text-xs flex items-center justify-center shrink-0">
                          1
                        </div>
                        <div>
                          <h2 className="text-base font-extrabold text-slate-900">
                            Personal &amp; Identification (KYC)
                          </h2>
                          <p className="text-xs text-slate-500 font-medium mt-0.5">
                            Verified legal identity for field driver credentialing
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-md uppercase">
                        Mandatory
                      </span>
                    </div>

                    <div className="space-y-4">
                      {/* Full Legal Name */}
                      <div>
                        <label className="text-xs font-bold text-slate-900 block mb-2">
                          Full Legal Name *
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            required
                            value={onboardFullName}
                            onChange={(e) => setOnboardFullName(e.target.value)}
                            placeholder="Ramsen Varma"
                            className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                          />
                        </div>
                        <span className="text-[11px] text-slate-400 font-medium block mt-1">
                          Must match driving license and national identity documents
                        </span>
                      </div>

                      {/* Row 2: Phone Numbers */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Primary Mobile Number *
                          </label>
                          <div className="flex gap-2">
                            <span className="px-3.5 py-3.5 bg-[#F1F4FA] rounded-2xl text-xs font-bold text-slate-700 flex items-center justify-center">
                              +91
                            </span>
                            <input
                              type="text"
                              required
                              value={onboardPrimaryPhone}
                              onChange={(e) => setOnboardPrimaryPhone(e.target.value)}
                              placeholder="98401 54321"
                              className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Used for Driver Mobile Terminal OTP authentication.
                          </span>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Alternate / Emergency Contact
                          </label>
                          <div className="flex gap-2">
                            <span className="px-3.5 py-3.5 bg-[#F1F4FA] rounded-2xl text-xs font-bold text-slate-700 flex items-center justify-center">
                              +91
                            </span>
                            <input
                              type="text"
                              value={onboardEmergencyPhone}
                              onChange={(e) => setOnboardEmergencyPhone(e.target.value)}
                              placeholder="94432 98765"
                              className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Depot emergency dispatcher broadcast line.
                          </span>
                        </div>
                      </div>

                      {/* Row 3: DOB & Aadhaar */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Date of Birth *
                          </label>
                          <div className="relative">
                            <button
                              type="button"
                              aria-label="Open Date of Birth calendar"
                              onClick={() => {
                                const el = dobInputRef.current;
                                if (!el) return;
                                if (typeof el.showPicker === 'function') {
                                  el.showPicker();
                                } else {
                                  el.focus();
                                }
                              }}
                              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                            >
                              <Calendar className="w-4 h-4" />
                            </button>
                            <input
                              ref={dobInputRef}
                              type="date"
                              max={maxDobDate}
                              value={onboardDob}
                              onChange={(e) => setOnboardDob(e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Driver must be at least 21 years old.
                          </span>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Aadhaar / National ID Number *
                          </label>
                          <div className="relative">
                            <CreditCard className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={onboardAadhaar}
                              onChange={(e) => setOnboardAadhaar(e.target.value)}
                              placeholder="5421-8902-7314"
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Required for statutory cylinder tracking compliance.
                          </span>
                        </div>
                      </div>

                      {/* Commercial Driving License */}
                      <div>
                        <label className="text-xs font-bold text-slate-900 block mb-2">
                          Commercial Driving License No. *
                        </label>
                        <div className="relative">
                          <FileText className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            required
                            value={onboardLicense}
                            onChange={(e) => setOnboardLicense(e.target.value)}
                            placeholder="TN-59-2019-003819"
                            className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                          />
                        </div>
                        <span className="text-[11px] text-slate-400 font-medium block mt-1">
                          Verified against Tamil Nadu transport portal.
                        </span>
                      </div>

                      {/* Permanent Residential Address */}
                      <div>
                        <label className="text-xs font-bold text-slate-900 block mb-2">
                          Permanent Residential Address
                        </label>
                        <input
                          type="text"
                          value={onboardAddress}
                          onChange={(e) => setOnboardAddress(e.target.value)}
                          placeholder="14/23 West Veli Street, Near Old Bus Stand, Simmakkal, Madurai - 625001"
                          className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                        />
                        <span className="text-[11px] text-slate-400 font-medium block mt-1">
                          Local residency verified for beat allocation.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Route Beat & Vehicle Custody */}
                  <div className="bg-white rounded-[24px] p-7 border border-slate-200/90 shadow-2xs space-y-5">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-full bg-red-100 text-[#BC0118] font-black text-xs flex items-center justify-center shrink-0">
                          2
                        </div>
                        <div>
                          <h2 className="text-base font-extrabold text-slate-900">
                            Route Beat &amp; Vehicle Custody
                          </h2>
                          <p className="text-xs text-slate-500 font-medium mt-0.5">
                            Assign geographic boundaries, delivery vehicle, and hard custody thresholds
                          </p>
                        </div>
                      </div>
                      <Layers className="w-5 h-5 text-slate-400" />
                    </div>

                    <div className="space-y-4">
                      {/* Row: Beat & Effective Date */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Primary Delivery Beat / Sector *
                          </label>
                          <div className="relative">
                            <MapPin className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                            <select
                              value={onboardBeat}
                              onChange={(e) => setOnboardBeat(e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-10 py-3.5 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                            >
                              <option value="Simmakkal Route (Old City Commercial)">
                                Simmakkal Route (Old City Commercial)
                              </option>
                              <option value="Anna Nagar Route (Zone 1 Residential)">
                                Anna Nagar Route (Zone 1 Residential)
                              </option>
                              <option value="K.K. Nagar Route (Zone 2 Commercial)">
                                K.K. Nagar Route (Zone 2 Commercial)
                              </option>
                              <option value="Commercial Hub Special Dispatch">
                                Commercial Hub Special Dispatch
                              </option>
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Defines active customer dispatch order routing in Driver App.
                          </span>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Shift Effective Date *
                          </label>
                          <div className="relative">
                            <button
                              type="button"
                              aria-label="Open Shift Effective Date calendar"
                              onClick={() => {
                                const el = effectiveDateInputRef.current;
                                if (!el) return;
                                if (typeof el.showPicker === 'function') {
                                  el.showPicker();
                                } else {
                                  el.focus();
                                }
                              }}
                              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                            >
                              <Calendar className="w-4 h-4" />
                            </button>
                            <input
                              ref={effectiveDateInputRef}
                              type="date"
                              value={onboardEffectiveDate}
                              onChange={(e) => setOnboardEffectiveDate(e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            First active gate pass generation date.
                          </span>
                        </div>
                      </div>

                      {/* Row: Vehicle Type & Registration Plate */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Assigned Vehicle Type *
                          </label>
                          <div className="relative">
                            <Truck className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                            <select
                              value={onboardVehicleType}
                              onChange={(e) => setOnboardVehicleType(e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-10 py-3.5 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                            >
                              <option value="Commercial Van (30 cyl capacity)">
                                Commercial Van (30 cyl capacity)
                              </option>
                              <option value="Mini Truck / Tata Ace (50 cyl capacity)">
                                Mini Truck / Tata Ace (50 cyl capacity)
                              </option>
                              <option value="Three-Wheeler Auto (20 cyl capacity)">
                                Three-Wheeler Auto (20 cyl capacity)
                              </option>
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Carrying capacity class determines standard custody allotment.
                          </span>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Vehicle Registration Number *
                          </label>
                          <div className="relative">
                            <FileText className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={onboardPlateNumber}
                              onChange={(e) => setOnboardPlateNumber(e.target.value)}
                              placeholder="TN 58 AX 4821"
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Commercial plate yellow registration format.
                          </span>
                        </div>
                      </div>

                      {/* Row: Safe Custody Limit & Handover Dock */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <label className="text-xs font-bold text-slate-900">
                              Safe Cylinder Custody Limit *
                            </label>
                            <span className="text-[10px] font-extrabold text-red-600 bg-red-50 px-2 py-0.5 rounded">
                              Safe Load Cap
                            </span>
                          </div>
                          <div className="relative flex items-center">
                            <input
                              type="number"
                              value={onboardCustodyLimit}
                              onChange={(e) => setOnboardCustodyLimit(e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl px-5 py-3.5 pr-32 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                            />
                            <span className="absolute right-4 text-xs font-bold text-slate-500 bg-white/80 px-2.5 py-1 rounded-lg">
                              Cylinders Max
                            </span>
                          </div>
                          <div className="flex items-center justify-between mt-1 text-[11px]">
                            <span className="text-slate-400 font-medium">
                              System strictly blocks depot gate pass above this limit
                            </span>
                            <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                              Van Tier Standard
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-900 block mb-2">
                            Depot Handover Dock *
                          </label>
                          <div className="relative">
                            <Building2 className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                            <select
                              value={onboardHandoverDock}
                              onChange={(e) => setOnboardHandoverDock(e.target.value)}
                              className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-10 py-3.5 text-sm sm:text-base font-bold text-slate-900 appearance-none focus:outline-none focus:ring-2 focus:ring-red-500/20 cursor-pointer"
                            >
                              <option value="Madurai Central Depot - Bay A (Three-wheeler)">
                                Madurai Central Depot - Bay A (Three-wheeler)
                              </option>
                              <option value="Madurai Central Depot - Bay B (Heavy Truck)">
                                Madurai Central Depot - Bay B (Heavy Truck)
                              </option>
                            </select>
                            <ChevronDown className="w-4 h-4 text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          <span className="text-[11px] text-slate-400 font-medium block mt-1">
                            Driver checks in and settles empty returns here.
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: App Access, Security & Settlement Compliance */}
                  <div className="bg-white rounded-[24px] p-7 border border-slate-200/90 shadow-2xs space-y-5">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-full bg-red-100 text-[#BC0118] font-black text-xs flex items-center justify-center shrink-0">
                          3
                        </div>
                        <div>
                          <h2 className="text-base font-extrabold text-slate-900">
                            App Access, Security &amp; Settlement Compliance
                          </h2>
                          <p className="text-xs text-slate-500 font-medium mt-0.5">
                            Smartphone terminal authorization, OTP dispatch, and cash handling thresholds
                          </p>
                        </div>
                      </div>
                      <Shield className="w-5 h-5 text-slate-400" />
                    </div>

                    <div className="space-y-4">
                      {/* Toggle card */}
                      <div className="bg-[#F4F8FA] rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-red-100 text-[#BC0118] flex items-center justify-center shrink-0 mt-0.5">
                            <Smartphone className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold text-slate-900">
                                Grant Super Gas Driver App Terminal Access
                              </span>
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md">
                                Enabled
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 font-medium mt-1 leading-relaxed">
                              Driver receives realtime assigned deliveries, digital customer receipts, and UPI/Cash collection tags directly on their smartphone.
                            </p>
                          </div>
                        </div>

                        {/* Switch */}
                        <div
                          onClick={() => setOnboardGrantAppAccess(!onboardGrantAppAccess)}
                          className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition shrink-0 mt-1 ${
                            onboardGrantAppAccess ? 'bg-[#BC0118]' : 'bg-slate-300'
                          }`}
                        >
                          <div
                            className={`bg-white w-4 h-4 rounded-full shadow-md transform transition ${
                              onboardGrantAppAccess ? 'translate-x-6' : 'translate-x-0'
                            }`}
                          ></div>
                        </div>
                      </div>

                      {/* Checkboxes row */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div
                          onClick={() => setOnboardSendOtpSms(!onboardSendOtpSms)}
                          className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 flex items-start gap-3 cursor-pointer select-none"
                        >
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 transition ${
                              onboardSendOtpSms ? 'bg-[#BC0118]' : 'bg-white border border-slate-300'
                            }`}
                          >
                            {onboardSendOtpSms && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                          </div>
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">
                              Send One-Time Activation PIN via SMS
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block mt-0.5 leading-snug">
                              Sends setup code to +91 98401 54321 immediately upon onboarding authorization
                            </span>
                          </div>
                        </div>

                        <div
                          onClick={() => setOnboardIndemnityBond(!onboardIndemnityBond)}
                          className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 flex items-start gap-3 cursor-pointer select-none"
                        >
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 transition ${
                              onboardIndemnityBond ? 'bg-[#BC0118]' : 'bg-white border border-slate-300'
                            }`}
                          >
                            {onboardIndemnityBond && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                          </div>
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">
                              Indemnity Bond on File at Depot HQ
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block mt-0.5 leading-snug">
                              Physical signed ₹50,000 cylinder security bond (Audited collateral #IND-
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Cash limit */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold text-slate-900">
                            Daily Cash Holding &amp; Collection Limit *
                          </label>
                          <span className="text-[11px] text-slate-400 font-medium">
                            Mandatory runaway depot cash ringfence threshold if exceeded
                          </span>
                        </div>
                        <div className="relative flex items-center">
                          <span className="absolute left-4 text-xs font-bold text-slate-600">
                            ₹ (INR)
                          </span>
                          <input
                            type="text"
                            value={onboardCashLimit}
                            onChange={(e) => setOnboardCashLimit(e.target.value)}
                            placeholder="50,000"
                            className="w-full bg-[#F1F4FA] rounded-2xl pl-16 pr-5 py-3.5 text-sm sm:text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                          />
                        </div>
                        <span className="text-[11px] text-slate-400 font-medium block mt-1">
                          Driver terminal locks customer cash payment acceptance once balance reaches ₹50,000 until counter cash/UPI settlement.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </main>

            {/* Bottom Sticky Footer (Sticks within content pane to the right of sidebar, never overlapping it) */}
            <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200/90 px-6 sm:px-8 py-3.5 shadow-xs mt-auto">
              <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-extrabold text-slate-900 block">
                      Onboarding initiated by Agency Admin
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium block">
                      Session ID: REG-MDU-2026-0518 · Madurai Central Operations Desk
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className="px-5 py-2.5 bg-transparent hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition cursor-pointer"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        window.localStorage.setItem(
                          'sg_partner_onboard_draft',
                          JSON.stringify({
                            onboardFullName,
                            onboardPrimaryPhone,
                            onboardEmergencyPhone,
                            onboardDob,
                            onboardAadhaar,
                            onboardLicense,
                            onboardAddress,
                            onboardBeat,
                            onboardEffectiveDate,
                            onboardVehicleType,
                            onboardPlateNumber,
                            onboardCustodyLimit,
                            onboardHandoverDock,
                            onboardCashLimit,
                          })
                        );
                      } catch {
                        // ignore storage error
                      }
                      triggerToast('Draft saved locally.');
                      setViewMode('list');
                    }}
                    className="px-5 py-2.5 bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm rounded-xl transition cursor-pointer"
                  >
                    Save Draft
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>Confirm Partner</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          /* VIEW 2: Delivery Partners Directory & Table View */
          <main className="p-6 sm:p-8 space-y-6 max-w-[1600px] w-full mx-auto">
            {/* Title Row & Action Button */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                  Delivery Partners
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
                  Manage partner profiles, customer assignments, cylinder custody, and delivery operations.
                </p>
              </div>

              {can('delivery-partners.add') && (
                <button
                  type="button"
                  onClick={() => setViewMode('add')}
                  className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-xs sm:text-sm px-4.5 py-2.5 rounded-xl shadow-xs transition flex items-center gap-2 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Add Delivery Partner</span>
                </button>
              )}
            </div>

            {/* 4 Metric KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card 1: TOTAL PARTNERS */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Total Partners
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Users className="w-4 h-4 stroke-[2.2]" />
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-slate-900">{partnerStats.total}</span>
                  <span className="text-xs font-medium text-slate-400">registered</span>
                </div>
                <div className="flex items-center gap-2 pt-1 text-xs">
                  <span className="text-slate-500 font-medium">Active partners</span>
                  <span className="bg-emerald-100 text-emerald-700 text-[11px] font-bold px-2 py-0.5 rounded-full">
                    {partnerStats.active} on-duty
                  </span>
                </div>
              </div>

              {/* Card 2: ACTIVE PARTNERS */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Active Partners
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center">
                    <UserCheck className="w-4 h-4 stroke-[2.2]" />
                  </div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-black text-slate-900">{partnerStats.active}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                    {partnerStats.activePct}% Authorized
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium pt-1">
                  Currently verified and on-duty today
                </p>
              </div>

              {/* Card 3: HOLDING CYLINDERS */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Holding Cylinders
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                    <Package className="w-4 h-4 stroke-[2.2]" />
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-slate-900">{partnerStats.holdingPartners}</span>
                  <span className="text-xs font-medium text-slate-500">partners holding</span>
                </div>
                <div className="flex items-center gap-1.5 pt-1 text-xs font-bold">
                  <span className="text-[#BC0118]">{partnerStats.totalFilledHolding} Filled</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-700">{partnerStats.totalEmptyHolding} Empty</span>
                </div>
              </div>

              {/* Card 4: SETTLEMENTS REVIEW */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Settlements Review
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Wallet className="w-4 h-4 stroke-[2.2]" />
                  </div>
                </div>
                {(() => {
                  const flaggedCount = partners.filter((p) => p.hasWarning).length;
                  return (
                    <>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-black text-slate-900">{flaggedCount}</span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            flaggedCount > 0
                              ? 'bg-red-100 text-red-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {flaggedCount > 0 ? 'Action Required' : 'All Clear'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 pt-1 text-xs font-bold">
                        <span className="text-slate-500 font-medium">{flaggedCount} Discrepancy</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500 font-medium">{partners.filter((p) => p.filledCylinders > 0).length} Active Custody</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Search, Actions & Filter Controls Card */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Search Bar */}
                <div className="relative flex-1 max-w-xl">
                  <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by partner name, ID, or phone number..."
                    className="w-full bg-[#F1F4FA] rounded-2xl pl-11 pr-4 py-3 text-xs sm:text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  />
                </div>

                {/* Action Buttons to the right */}
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 active:scale-98 text-xs font-bold text-slate-700 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    <span>Clear Filters</span>
                  </button>

                  {can('inventory.handover') && (
                    <button
                      type="button"
                      onClick={() => setShowIssueModal(true)}
                      className="px-3.5 py-2.5 bg-white border border-red-200 text-[#BC0118] hover:bg-red-50/50 active:scale-98 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>+ Issue Cylinders</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="px-3.5 py-2.5 bg-[#EEF2F8] hover:bg-slate-200 active:scale-98 text-xs font-bold text-slate-800 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-700" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Filter Dropdowns Row */}
              <div className="flex items-center gap-2 flex-wrap pt-1 text-xs">
                <span className="font-extrabold text-[11px] text-slate-400 uppercase tracking-wider mr-1">
                  Filters:
                </span>

                {/* Status Filter */}
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold px-3.5 py-2 pr-7 rounded-xl text-xs appearance-none focus:outline-none cursor-pointer"
                  >
                    <option value="All">Status: All</option>
                    <option value="Active">Status: Active</option>
                    <option value="Standby">Status: Standby</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* Area Filter */}
                <div className="relative">
                  <select
                    value={areaFilter}
                    onChange={(e) => setAreaFilter(e.target.value)}
                    className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold px-3.5 py-2 pr-7 rounded-xl text-xs appearance-none focus:outline-none cursor-pointer"
                  >
                    <option value="All Areas">Area: All Areas</option>
                    <option value="Anna Nagar">Anna Nagar</option>
                    <option value="K.K. Nagar">K.K. Nagar</option>
                    <option value="Simmakkal">Simmakkal</option>
                    <option value="Commercial Hub">Commercial Hub</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* Assignment Filter */}
                <div className="relative">
                  <select
                    value={assignmentFilter}
                    onChange={(e) => setAssignmentFilter(e.target.value)}
                    className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold px-3.5 py-2 pr-7 rounded-xl text-xs appearance-none focus:outline-none cursor-pointer"
                  >
                    <option value="All">Assignment: All</option>
                    <option value="Assigned">Assigned Customers</option>
                    <option value="Unassigned">Zero Customers</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* Custody Filter */}
                <div className="relative">
                  <select
                    value={custodyFilter}
                    onChange={(e) => setCustodyFilter(e.target.value)}
                    className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold px-3.5 py-2 pr-7 rounded-xl text-xs appearance-none focus:outline-none cursor-pointer"
                  >
                    <option value="All">Custody: All</option>
                    <option value="Holding Cylinders">Holding Cylinders</option>
                    <option value="No Cylinders">No Cylinders</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                {/* Settlement Filter */}
                <div className="relative">
                  <select
                    value={settlementFilter}
                    onChange={(e) => setSettlementFilter(e.target.value)}
                    className="bg-[#F1F4FA] hover:bg-slate-200 text-slate-800 font-bold px-3.5 py-2 pr-7 rounded-xl text-xs appearance-none focus:outline-none cursor-pointer"
                  >
                    <option value="All">Settlement: All</option>
                    <option value="Action Required">Action Req.</option>
                    <option value="Settled">Settled</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Main 2-Column Section: Table on Left + Detail Drawer on Right */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Partners Table */}
              <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[700px]">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-[10px] font-bold uppercase text-slate-400 tracking-wider bg-slate-50/50">
                        <th className="py-4 pl-6 min-w-[170px]">Partner</th>
                        <th className="py-4 text-center min-w-[90px]">ID</th>
                        <th className="py-4 min-w-[150px]">Phone</th>
                        <th className="py-4 min-w-[130px]">Area</th>
                        <th className="py-4 text-center min-w-[90px]">Customers</th>
                        <th className="py-4 text-center pr-6 min-w-[100px]">Filled</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginateItems(filteredPartners, currentPage, pageSize).items.map((partner, index) => {
                        const rowKey = partner.id || partner.code || `partner-${index}`;
                        const isSelected = rowKey === selectedPartnerId || partner.code === selectedPartnerId;
                        return (
                          <tr
                            key={rowKey}
                            onClick={() => setSelectedPartnerId(rowKey)}
                            className={`hover:bg-slate-50/80 transition cursor-pointer select-none ${
                              isSelected ? 'bg-red-50/30 ring-1 ring-inset ring-red-200' : ''
                            }`}
                          >
                            {/* Partner Avatar, Name, Joined Date */}
                            <td className="py-4 pl-6">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-9 h-9 rounded-full ${partner.avatarBg} ${partner.avatarText} font-extrabold text-xs flex items-center justify-center shrink-0 shadow-2xs`}
                                >
                                  {partner.initials}
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-extrabold text-slate-900 text-sm">
                                      {partner.name}
                                    </span>
                                    {partner.hasWarning && (
                                      <AlertTriangle className="w-4 h-4 text-red-500 fill-red-100 stroke-[2.2]" />
                                    )}
                                  </div>
                                  <span className="text-[11px] text-slate-400 font-medium block mt-0.5">
                                    {partner.joinedDate}
                                  </span>
                                </div>
                              </div>
                            </td>

                            {/* ID Badge */}
                            <td className="py-4 text-center">
                              <span className="inline-block px-2.5 py-1 rounded-lg bg-[#EEF2F8] text-slate-800 font-extrabold text-xs">
                                {partner.code}
                              </span>
                            </td>

                            {/* Phone + Copy icon */}
                            <td className="py-4">
                              <button
                                type="button"
                                onClick={(e) => handleCopyPhone(partner.phone, e)}
                                className="group flex items-center gap-1.5 text-slate-700 hover:text-slate-950 font-semibold transition"
                                title="Copy phone"
                              >
                                <span>{partner.phone}</span>
                                <Copy className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition" />
                              </button>
                            </td>

                            {/* Area */}
                            <td className="py-4 font-bold text-slate-900">
                              {partner.isStandbyArea ? (
                                <span className="inline-block px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 font-semibold text-xs">
                                  {partner.area}
                                </span>
                              ) : (
                                partner.area
                              )}
                            </td>

                            {/* Customers Count */}
                            <td className="py-4 text-center font-black text-sm text-[#BC0118]">
                              {partner.customersCount}
                            </td>

                            {/* Filled Custody Badge */}
                            <td className="py-4 text-center pr-6">
                              {partner.filledCylinders > 0 ? (
                                <span className="inline-block px-2.5 py-1 rounded-lg bg-red-100 text-[#BC0118] font-bold text-xs">
                                  {partner.filledCylinders} filled
                                </span>
                              ) : (
                                <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 font-bold text-xs">
                                  0 filled
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Table Pagination Footer */}
                {(() => {
                  const dpPage = paginateItems(filteredPartners, currentPage, pageSize);
                  const dpNums = getVisiblePageNumbers(dpPage.currentPage, dpPage.totalPages);
                  return (
                    <div className="p-4 px-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
                      <span>
                        Showing <strong className="text-slate-800">{dpPage.startIndex}</strong> to{' '}
                        <strong className="text-slate-800">{dpPage.endIndex}</strong> of{' '}
                        <strong className="text-slate-800">{dpPage.totalItems}</strong> delivery partners
                      </span>

                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                          <span>Rows per page:</span>
                          <select
                            value={pageSize}
                            onChange={(e) => {
                              setPageSize(Number(e.target.value));
                              setCurrentPage(1);
                            }}
                            className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-800 font-bold focus:outline-none cursor-pointer"
                          >
                            <option value={10}>10 per page</option>
                            <option value={25}>25 per page</option>
                            <option value={50}>50 per page</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={dpPage.currentPage <= 1}
                            onClick={() => setCurrentPage(Math.max(1, dpPage.currentPage - 1))}
                            className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:text-slate-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          {dpNums.map((p, idx) =>
                            p === 'ellipsis' ? (
                              <span key={`dp-el-${idx}`} className="px-1 text-slate-400">...</span>
                            ) : (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setCurrentPage(p)}
                                className={`w-8 h-8 rounded-lg font-bold flex items-center justify-center cursor-pointer ${
                                  p === dpPage.currentPage
                                    ? 'bg-[#BC0118] text-white shadow-xs'
                                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {p}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            disabled={dpPage.currentPage >= dpPage.totalPages}
                            onClick={() => setCurrentPage(Math.min(dpPage.totalPages, dpPage.currentPage + 1))}
                            className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:text-slate-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Right Column: Selected Partner Detail Drawer */}
              <div className="lg:col-span-4 bg-white rounded-[24px] p-6 sm:p-7 border border-slate-200/90 shadow-2xs space-y-5 sticky top-24">
                {selectedPartner ? (
                  <>
                    {/* Partner Card Header */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3.5">
                        {selectedPartner.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={selectedPartner.photoUrl}
                            alt={selectedPartner.name}
                            className="w-12 h-12 rounded-2xl object-cover shrink-0 shadow-2xs border border-slate-200"
                          />
                        ) : (
                          <div
                            className={`w-12 h-12 rounded-2xl ${selectedPartner.avatarBg} ${selectedPartner.avatarText} font-black text-lg flex items-center justify-center shrink-0 shadow-2xs`}
                          >
                            {selectedPartner.initials}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-black text-slate-900 tracking-tight">
                              {selectedPartner.name}
                            </h3>
                            <span className="bg-red-50 text-red-700 border border-red-200 text-[10px] font-extrabold px-2 py-0.5 rounded-md">
                              {selectedPartner.code}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium mt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            <span>{selectedPartner.area}</span>
                            <span className="text-slate-300">·</span>
                            <select
                              aria-label="Partner status"
                              value={selectedPartner.status}
                              disabled={!can('delivery-partners.add')}
                              onChange={async (e) => {
                                const nextUiStatus = e.target.value as PartnerRecord['status'];
                                const nextDbStatus =
                                  nextUiStatus === 'On Leave'
                                    ? 'SUSPENDED'
                                    : nextUiStatus === 'Standby'
                                      ? 'OFF_DUTY'
                                      : 'ACTIVE';
                                try {
                                  const res = await fetch('/api/drivers', {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      id: selectedPartner.code,
                                      status: nextDbStatus,
                                    }),
                                  });
                                  if (!res.ok) {
                                    const err = await res.json().catch(() => null);
                                    triggerToast(err?.error?.message || 'Failed to update partner status');
                                    return;
                                  }
                                  setPartners((prev) =>
                                    prev.map((p) =>
                                      p.id === selectedPartner.id ? { ...p, status: nextUiStatus } : p
                                    )
                                  );
                                  triggerToast(`${selectedPartner.name} marked ${nextUiStatus}`);
                                } catch {
                                  triggerToast('Failed to update partner status');
                                }
                              }}
                              className="bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md px-1.5 py-0.5 text-[11px] font-bold cursor-pointer focus:outline-none"
                            >
                              <option value="Active">Active</option>
                              <option value="Standby">Standby</option>
                              <option value="On Leave">On Leave</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <Link
                        href="/admin/customers"
                        className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition"
                        title="View Assigned Customers"
                      >
                        <ExternalLink className="w-5 h-5" />
                      </Link>
                    </div>

                    {/* Today's Delivery Stat Banner */}
                    <div className="bg-[#EDF4FF] rounded-2xl p-4">
                      <span className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider block">
                        Today&apos;s Delivery
                      </span>
                      <span className="text-3xl font-black text-slate-900 mt-0.5 block">
                        {selectedPartner.todayDeliveries}
                      </span>
                    </div>

                    {/* 3 Tab Switcher */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailTab('Custody Ledger')}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                          detailTab === 'Custody Ledger'
                            ? 'bg-[#101828] text-white shadow-xs'
                            : 'bg-[#F1F4FA] text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Custody Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailTab('Customers')}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                          detailTab === 'Customers'
                            ? 'bg-[#101828] text-white shadow-xs'
                            : 'bg-[#F1F4FA] text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Customers ({selectedPartner.customersCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailTab('Settlement')}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                          detailTab === 'Settlement'
                            ? 'bg-[#101828] text-white shadow-xs'
                            : 'bg-[#F1F4FA] text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Settlement
                      </button>
                    </div>

                    {detailTab === 'Custody Ledger' && (
                      <>
                        {/* 2 Side-by-Side Van Custody Cards */}
                        <div className="grid grid-cols-2 gap-3">
                          {/* Left Card: Current Filled In Van */}
                          <div className="bg-[#FFF5F5] border border-red-100 rounded-2xl p-4 space-y-1">
                            <span className="text-xs font-bold text-red-500 block">Current Filled In Van</span>
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-2xl font-black text-[#BC0118]">
                                {selectedPartner.filledCylinders}
                              </span>
                              <span className="text-sm font-bold text-slate-900">Cylinders</span>
                            </div>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              {selectedPartner.cylinderTypeLabel || '14.2 kg Domestic'}
                            </span>
                          </div>

                          {/* Right Card: Picked Empty In Van */}
                          <div className="bg-[#F4F7FB] border border-slate-100 rounded-2xl p-4 space-y-1">
                            <span className="text-xs font-bold text-slate-500 block">Picked Empty In Van</span>
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-2xl font-black text-slate-900">
                                {selectedPartner.emptyCylinders}
                              </span>
                              <span className="text-sm font-bold text-slate-900">Cylinders</span>
                            </div>
                            <span className="text-[11px] text-slate-400 font-medium block">
                              Pending Depot Unload
                            </span>
                          </div>
                        </div>

                        {/* Active Gate Pass Card */}
                        <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">
                              Active Gate Pass
                            </span>
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md">
                              Confirmed
                            </span>
                          </div>

                          <div className="flex items-start justify-between">
                            <div>
                              <span className="text-sm font-black text-slate-900 block">
                                {selectedPartner.activeGatePass?.code || 'No Active Gate Pass'}
                              </span>
                              <span className="text-xs text-slate-400 font-medium block mt-0.5">
                                {selectedPartner.activeGatePass?.issuedAt || 'Pending first dispatch'}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-sm font-black text-slate-900 block">
                                {selectedPartner.activeGatePass?.loadedUnits ?? 0} Loaded
                              </span>
                              <span className="text-xs text-slate-400 font-medium block mt-0.5">
                                {selectedPartner.activeGatePass?.operator || 'Depot Gate'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Recent Custody Logs */}
                        <div className="space-y-2">
                          <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                            Recent Custody Logs
                          </span>

                          {selectedPartner.custodyLogs.length > 0 ? (
                            selectedPartner.custodyLogs.map((log) => (
                              <div
                                key={log.id}
                                className="bg-[#F4F8FA] rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                    <Package className="w-3.5 h-3.5" />
                                  </div>
                                  <div>
                                    <span className="font-bold text-slate-900 block text-xs">
                                      {log.action}
                                    </span>
                                    <span className="text-[11px] text-slate-400 font-medium">
                                      {log.customer} · {log.time}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-emerald-700 font-extrabold text-xs text-right shrink-0">
                                  {log.changeText}
                                </span>
                              </div>
                            ))
                          ) : (
                            <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-xl">
                              No recent custody transactions recorded for this partner today.
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {detailTab === 'Customers' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                              Assigned Customers
                            </span>
                            <span className="text-2xl font-black text-slate-900 block">
                              {selectedPartner.customersCount}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              Active accounts on beat
                            </span>
                          </div>
                          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                              Assigned Beat / Area
                            </span>
                            <span className="text-sm font-black text-slate-900 block pt-1">
                              {selectedPartner.area}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              {selectedPartner.phone}
                            </span>
                          </div>
                        </div>

                        <div className="bg-[#F4F8FA] rounded-2xl p-4 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-700">Joined Agency</span>
                            <span className="font-extrabold text-slate-900">{selectedPartner.joinedDate}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-700">Deliveries Completed Today</span>
                            <span className="font-extrabold text-emerald-700">{selectedPartner.todayDeliveries}</span>
                          </div>
                        </div>

                        <Link
                          href="/admin/customers"
                          className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs py-3 rounded-xl transition flex items-center justify-center gap-2"
                        >
                          <Users className="w-4 h-4" />
                          <span>View Beat Customers Directory</span>
                        </Link>
                      </div>
                    )}

                    {detailTab === 'Settlement' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-[#EDF4FF] rounded-2xl p-4 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider block">
                              Today&apos;s Deliveries
                            </span>
                            <span className="text-2xl font-black text-slate-900 block">
                              {selectedPartner.todayDeliveries}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              Trips logged today
                            </span>
                          </div>
                          <div className="bg-[#FFF5F5] border border-red-100 rounded-2xl p-4 space-y-1">
                            <span className="text-[10px] font-bold uppercase text-red-500 tracking-wider block">
                              Empties Pending Unload
                            </span>
                            <span className="text-2xl font-black text-[#BC0118] block">
                              {selectedPartner.emptyCylinders}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              {selectedPartner.filledCylinders} filled still in van
                            </span>
                          </div>
                        </div>

                        <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 text-xs space-y-1.5">
                          <span className="font-bold text-slate-800 block">Cash &amp; Shift Reconciliation</span>
                          <p className="text-slate-500 leading-relaxed">
                            Review {selectedPartner.name} ({selectedPartner.code}) cash handovers, vault drops, and shortfall flags on the Settlements ledger.
                          </p>
                        </div>

                        <Link
                          href="/admin/settlements"
                          className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs py-3 rounded-xl transition flex items-center justify-center gap-2"
                        >
                          <CreditCard className="w-4 h-4" />
                          <span>Open Partner Settlements</span>
                        </Link>
                      </div>
                    )}

                    {/* Bottom Issue New Gate Pass Button */}
                    {can('inventory.handover') && (
                      <button
                        type="button"
                        onClick={() => setShowIssueModal(true)}
                        className="w-full bg-[#101828] hover:bg-slate-800 active:scale-98 text-white font-bold text-sm py-3.5 rounded-2xl shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Printer className="w-4 h-4 stroke-[2.2]" />
                        <span>Issue New Gate Pass</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="py-16 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-500">No partner selected</p>
                    <p className="text-xs text-slate-400">Select a delivery partner from the list to view custody details.</p>
                  </div>
                )}
              </div>
            </div>
          </main>
        )}
      </div>

      {/* Modal: Quick Issue Cylinders to Partner */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-lg w-full shadow-2xl border border-slate-100 p-7 sm:p-8 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  Issue Cylinders to Partner
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-500 font-medium mt-1">
                  Assign filled stock and generate gate pass for {selectedPartner?.name || 'Partner'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="text-slate-900 hover:text-slate-600 p-1 cursor-pointer transition"
                title="Close"
              >
                <X className="w-6 h-6 stroke-[1.8]" />
              </button>
            </div>

            <div className="border-b border-slate-200/80 my-2" />

            <form onSubmit={handleIssueSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                  Delivery Partner
                </label>
                <div className="bg-[#F1F4FA] rounded-2xl px-5 py-3.5 text-sm font-bold text-slate-900">
                  {selectedPartner ? `${selectedPartner.name} (${selectedPartner.code}) · ${selectedPartner.area}` : 'No partner selected'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                    Cylinder Type
                  </label>
                  <select
                    value={issueSize}
                    onChange={(e) => setIssueSize(e.target.value)}
                    className="w-full bg-[#F1F4FA] rounded-2xl px-4 py-3 text-sm font-bold text-slate-900 focus:outline-none cursor-pointer"
                  >
                    <option value="14.2 kg Domestic (Red)">14.2 kg Domestic (Red)</option>
                    <option value="19.5 kg Commercial (Red)">19.5 kg Commercial (Red)</option>
                    <option value="47.5 kg Industrial (Blue)">47.5 kg Industrial (Blue)</option>
                    <option value="5 kg Domestic (Red)">5 kg Domestic (Red)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block mb-2">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={issueQuantity}
                    onChange={(e) => setIssueQuantity(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-[#F1F4FA] rounded-2xl px-4 py-3 text-sm font-bold text-slate-900 focus:outline-none"
                    placeholder="10"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="bg-[#EEF2F8] hover:bg-slate-200 active:scale-98 text-slate-800 font-bold text-sm px-6 py-3 rounded-2xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-[#BC0118] hover:bg-red-800 active:scale-98 text-white font-bold text-sm px-6 py-3 rounded-2xl shadow-xs transition cursor-pointer flex items-center gap-2"
                >
                  <Printer className="w-4 h-4 stroke-[2.2]" />
                  <span>Issue &amp; Print Pass</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Action Toast Feedback */}
      {actionToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <Check className="w-4 h-4 text-emerald-400 stroke-[2.5]" />
          <span>{actionToast}</span>
        </div>
      )}
    </div>
  );
}
