'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import AdminSidebar from './AdminSidebar';
import AdminProfileBranchMenu from './AdminProfileBranchMenu';
import { ADMIN_PAGES, ALL_ADMIN_PERMISSION_KEYS, hasPageAccess } from '@/lib/admin-permissions';
import {
  Shield,
  KeyRound,
  Users,
  UserPlus,
  Building2,
  DollarSign,
  Truck,
  Database,
  Search,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Copy,
  RefreshCw,
  Trash2,
  Save,
  Download,
  X,
  Phone,
  Mail,
  Sparkles,
  Clock,
  ShieldCheck,
  Fuel,
  MoreVertical,
} from 'lucide-react';

interface UserItem {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'DELIVERY_PARTNER';
  allowedPages?: string[] | null;
  isActive: boolean;
  createdAt: string;
  partnerProfile?: {
    id: string;
    partnerCode: string;
    name: string;
    status: string;
    depot?: { id: string; code: string; name: string };
    assignedVehicle?: { id: string; regNumber: string; model: string };
  } | null;
}

interface DepotItem {
  id: string;
  code: string;
  name: string;
  city: string;
}

interface VehicleItem {
  id: string;
  regNumber: string;
  model: string;
  capacity: number;
  depotId?: string | null;
}

interface UnlinkedPartnerItem {
  id: string;
  partnerCode: string;
  name: string;
  phone: string;
  status: string;
  depot?: { id: string; name: string };
}

export default function AdminSettingsPage() {
  const [activeTab, setActiveTab] = useState<
    'users' | 'agency' | 'pricing' | 'fleet' | 'backup'
  >('users');

  // Authentication role of current viewer (populated from /api/auth/me in useEffect to prevent SSR hydration mismatch)
  const [currentUserRole, setCurrentUserRole] = useState<'SUPER_ADMIN' | 'ADMIN' | 'DELIVERY_PARTNER' | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string>('');
  const [currentAllowedPages, setCurrentAllowedPages] = useState<string[] | null>(null);

  // Loading & notification states
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [depotsList, setDepotsList] = useState<DepotItem[]>([]);
  const [vehiclesList, setVehiclesList] = useState<VehicleItem[]>([]);
  const [unlinkedPartners, setUnlinkedPartners] = useState<UnlinkedPartnerItem[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters for user directory
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'SUPER_ADMIN' | 'DELIVERY_PARTNER'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Create User Modal
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [createRole, setCreateRole] = useState<'ADMIN' | 'SUPER_ADMIN' | 'DELIVERY_PARTNER'>('ADMIN');
  const [createName, setCreateName] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [partnerMode, setPartnerMode] = useState<'link' | 'new'>('new');
  const [selectedUnlinkedPartnerId, setSelectedUnlinkedPartnerId] = useState('');
  const [customPartnerCode, setCustomPartnerCode] = useState('');
  const [selectedDepotId, setSelectedDepotId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [createAllowedPages, setCreateAllowedPages] = useState<string[]>(ALL_ADMIN_PERMISSION_KEYS);
  const [isSubmittingUser, setIsSubmittingUser] = useState(false);

  // Edit Admin Page Permissions Modal
  const [permissionsTargetUser, setPermissionsTargetUser] = useState<UserItem | null>(null);
  const [editAllowedPages, setEditAllowedPages] = useState<string[]>([]);
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);

  // Delete User Confirmation Modal
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserItem | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Row Actions Dropdown
  const [openActionUserId, setOpenActionUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!openActionUserId) return;
    const handleOutsideClick = () => setOpenActionUserId(null);
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenActionUserId(null);
    };
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openActionUserId]);

  // Reset Password Modal
  const [resetTargetUser, setResetTargetUser] = useState<UserItem | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Settings State
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [systemInfo, setSystemInfo] = useState<{
    appVersion: string;
    framework: string;
    databaseProvider: string;
    environment: string;
    lastSyncTimestamp: string;
  } | null>(null);
  const [dbStats, setDbStats] = useState<{
    customerCount: number;
    partnerCount: number;
    vehicleCount: number;
    depotCount: number;
    dbStatus: string;
  } | null>(null);

  const [agencyForm, setAgencyForm] = useState({
    name: '',
    brandName: '',
    gstin: '',
    pan: '',
    cin: '',
    headOfficeAddress: '',
    contactPhone: '',
    dispatchHotline: '',
    accountsEmail: '',
    supportEmail: '',
  });

  const [pricingForm, setPricingForm] = useState({
    cylinder19kgCommercial: 0,
    cylinder47kgIndustrial: 0,
    cylinder14kgDomestic: 0,
    cylinder5kgMiniCommercial: 0,
    commercialGstPercent: 0,
    domesticGstPercent: 0,
    cylinderDeposit19kg: 0,
    cylinderDeposit47kg: 0,
    cylinderDeposit14kg: 0,
    defaultCreditDays: 0,
    defaultCreditLimit: 0,
  });

  const [fleetForm, setFleetForm] = useState({
    maxVanCapacity: 0,
    dailyCashHandoverCutoffTime: '',
    mandatorySignaturePod: false,
    emptyCylinderAuditRequired: false,
    autoRescheduleFailedDrops: false,
    expenseAutoApprovalLimit: 0,
  });

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Load live users & settings respecting sub-page permissions
  const loadData = async (isCancelled?: () => boolean) => {
    try {
      let viewerRole = currentUserRole;
      let viewerAllowedPages = currentAllowedPages;

      const meRes = await fetch('/api/auth/me');
      if (meRes.ok) {
        const meJson = await meRes.json();
        if (!isCancelled?.() && meJson.success && meJson.data?.user) {
          viewerRole = meJson.data.user.role;
          viewerAllowedPages = meJson.data.user.allowedPages ?? null;
          setCurrentUserRole(viewerRole);
          setCurrentUserName(meJson.data.user.name);
          setCurrentAllowedPages(viewerAllowedPages);

          const permittedTabs: Array<'users' | 'agency' | 'pricing' | 'fleet' | 'backup'> = [];
          if (hasPageAccess(viewerRole, viewerAllowedPages, 'settings.users')) {
            permittedTabs.push('users');
          }
          if (hasPageAccess(viewerRole, viewerAllowedPages, 'settings.agency')) {
            permittedTabs.push('agency', 'pricing', 'fleet');
          }
          if (viewerRole === 'SUPER_ADMIN') {
            permittedTabs.push('backup');
          }
          if (permittedTabs.length > 0) {
            setActiveTab((prev) => (permittedTabs.includes(prev) ? prev : permittedTabs[0]));
          }
        }
      }

      const canUsers = hasPageAccess(viewerRole, viewerAllowedPages, 'settings.users');
      const canAgency = hasPageAccess(viewerRole, viewerAllowedPages, 'settings.agency');

      const [usersRes, settingsRes, branchesRes] = await Promise.all([
        canUsers ? fetch('/api/admin/users') : Promise.resolve(null),
        canAgency || viewerRole === 'SUPER_ADMIN'
          ? fetch('/api/admin/settings')
          : Promise.resolve(null),
        canAgency || canUsers || viewerRole === 'SUPER_ADMIN'
          ? fetch('/api/admin/branches')
          : Promise.resolve(null),
      ]);

      if (!isCancelled?.() && branchesRes?.ok) {
        const bJson = await branchesRes.json();
        if (bJson.success && Array.isArray(bJson.data?.branches)) {
          setDepotsList(bJson.data.branches);
          setSelectedDepotId((prev) => prev || bJson.data.branches[0]?.id || '');
        }
      }

      if (!isCancelled?.() && usersRes?.ok) {
        const json = await usersRes.json();
        if (json.success && json.data) {
          setUsersList(json.data.users || []);
          setDepotsList(json.data.depots || []);
          setVehiclesList(json.data.vehicles || []);
          setUnlinkedPartners(json.data.unlinkedPartners || []);
          if (json.data.depots?.[0]) setSelectedDepotId(json.data.depots[0].id);
          if (json.data.vehicles?.[0]) setSelectedVehicleId(json.data.vehicles[0].id);
        }
      }

      if (!isCancelled?.() && settingsRes?.ok) {
        const json = await settingsRes.json();
        if (json.success && json.data?.settings) {
          const s = json.data.settings;
          if (s.agency) setAgencyForm(s.agency);
          if (s.commercialPricing) setPricingForm(s.commercialPricing);
          if (s.fleetControls) setFleetForm(s.fleetControls);
          if (s.systemInfo) setSystemInfo(s.systemInfo);
        }
        if (json.success && json.data?.stats) {
          setDbStats(json.data.stats);
        }
      }
    } catch (err) {
      console.warn('Failed loading settings or users:', err);
    } finally {
      if (!isCancelled?.()) {
        setLoadingUsers(false);
      }
    }
  };

  useEffect(() => {
    let isMounted = true;
    void Promise.resolve().then(() => {
      if (isMounted) {
        return loadData(() => !isMounted);
      }
    });
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canViewUsersTab = hasPageAccess(currentUserRole, currentAllowedPages, 'settings.users');
  const canViewAgencyTabs = hasPageAccess(currentUserRole, currentAllowedPages, 'settings.agency');
  const canViewBackupTab = currentUserRole === 'SUPER_ADMIN';

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;

      if (userSearch.trim()) {
        const q = userSearch.toLowerCase();
        const matchesName = u.name.toLowerCase().includes(q);
        const matchesPhone = u.phone.toLowerCase().includes(q);
        const matchesEmail = u.email ? u.email.toLowerCase().includes(q) : false;
        const matchesPartner = u.partnerProfile?.partnerCode?.toLowerCase().includes(q) || false;
        if (!matchesName && !matchesPhone && !matchesEmail && !matchesPartner) return false;
      }
      return true;
    });
  }, [usersList, roleFilter, statusFilter, userSearch]);

  // Generate random strong password
  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    let res = '';
    for (let i = 0; i < 10; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res;
  };

  // Copy to clipboard
  const copyToClipboard = (text: string, label = 'Copied') => {
    navigator.clipboard?.writeText(text);
    triggerToast(`${label} copied to clipboard`);
  };

  // Submit User Creation
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentUserRole !== 'SUPER_ADMIN') {
      triggerToast('Access Denied: Only Super Admin is authorized to create user accounts and provision credentials.');
      return;
    }
    if (!createName.trim()) {
      triggerToast('Please enter user full name');
      return;
    }
    if (!createPhone.trim()) {
      triggerToast('Please enter valid user login phone number');
      return;
    }
    if (!createPassword || createPassword.length < 6) {
      triggerToast('Password must be at least 6 characters long');
      return;
    }

    setIsSubmittingUser(true);
    try {
      const payload = {
        name: createName.trim(),
        phone: createPhone.trim(),
        email: createEmail.trim() || undefined,
        password: createPassword,
        role: createRole,
        partnerId:
          createRole === 'DELIVERY_PARTNER' && partnerMode === 'link'
            ? selectedUnlinkedPartnerId || undefined
            : undefined,
        createPartnerProfile:
          createRole === 'DELIVERY_PARTNER' && partnerMode === 'new',
        partnerCode: customPartnerCode.trim() || undefined,
        depotId:
          createRole === 'DELIVERY_PARTNER' && partnerMode === 'new'
            ? selectedDepotId || undefined
            : undefined,
        assignedVehicleId:
          createRole === 'DELIVERY_PARTNER' && partnerMode === 'new'
            ? selectedVehicleId || undefined
            : undefined,
        allowedPages: createRole === 'ADMIN' ? createAllowedPages : undefined,
      };

      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || 'Failed to create user account');
      }

      triggerToast(`Account for ${createName} created successfully!`);
      setShowCreateUserModal(false);
      setCreateName('');
      setCreatePhone('');
      setCreateEmail('');
      setCreatePassword('');
      setCustomPartnerCode('');
      setCreateAllowedPages(ALL_ADMIN_PERMISSION_KEYS);
      await loadData();
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error creating user');
    } finally {
      setIsSubmittingUser(false);
    }
  };

  const togglePermissionSelection = (
    current: string[],
    targetKey: string,
    parentKey?: string,
    subKeys: string[] = []
  ): string[] => {
    const next = new Set(current);
    if (!parentKey) {
      // Toggling a top-level page
      const isChecked = next.has(targetKey);
      if (isChecked) {
        next.delete(targetKey);
        subKeys.forEach((sk) => next.delete(sk));
      } else {
        next.add(targetKey);
        subKeys.forEach((sk) => next.add(sk));
      }
    } else {
      // Toggling a sub-page
      if (next.has(targetKey)) {
        next.delete(targetKey);
      } else {
        next.add(targetKey);
        next.add(parentKey);
      }
    }
    return Array.from(next);
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissionsTargetUser || currentUserRole !== 'SUPER_ADMIN') return;

    setIsSavingPermissions(true);
    try {
      const res = await fetch(`/api/admin/users/${permissionsTargetUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowedPages: editAllowedPages }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to update page permissions');
      }
      setUsersList((prev) =>
        prev.map((u) =>
          u.id === permissionsTargetUser.id ? { ...u, allowedPages: editAllowedPages } : u
        )
      );
      triggerToast(`Updated page access for ${permissionsTargetUser.name}!`);
      setPermissionsTargetUser(null);
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error updating permissions');
    } finally {
      setIsSavingPermissions(false);
    }
  };

  // Reset Password Submit
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser) return;
    if (!newPasswordInput || newPasswordInput.length < 6) {
      triggerToast('New password must be at least 6 characters');
      return;
    }

    setIsResettingPassword(true);
    try {
      const res = await fetch(`/api/admin/users/${resetTargetUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPasswordInput }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || 'Failed to update password');
      }

      triggerToast(`Password updated for ${resetTargetUser.name}!`);
      setResetTargetUser(null);
      setNewPasswordInput('');
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Error updating password');
    } finally {
      setIsResettingPassword(false);
    }
  };

  // Toggle User Active Status
  const handleToggleActive = async (user: UserItem) => {
    const nextStatus = !user.isActive;
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextStatus }),
      });
      if (res.ok) {
        setUsersList((prev) =>
          prev.map((u) => (u.id === user.id ? { ...u, isActive: nextStatus } : u))
        );
        triggerToast(`User ${user.name} marked as ${nextStatus ? 'Active' : 'Inactive'}`);
      } else {
        const json = await res.json().catch(() => null);
        triggerToast(
          json?.error?.message || json?.message || 'Failed to update user status'
        );
      }
    } catch (err) {
      console.warn('Status toggle error:', err);
      triggerToast('Network error updating user status');
    }
  };

  // Delete User (triggered from confirmation modal)
  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser || isDeletingUser) return;
    setIsDeletingUser(true);
    try {
      const res = await fetch(`/api/admin/users/${deleteTargetUser.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setUsersList((prev) => prev.filter((u) => u.id !== deleteTargetUser.id));
        triggerToast(`User account ${deleteTargetUser.name} removed successfully`);
        setDeleteTargetUser(null);
      } else {
        const json = await res.json().catch(() => null);
        triggerToast(json?.error?.message || json?.message || 'Failed to remove user account');
      }
    } catch {
      triggerToast('Error deleting user account');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Save Settings
  const handleSaveSettings = async () => {
    setIsSavingSettings(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agency: agencyForm,
          commercialPricing: pricingForm,
          fleetControls: fleetForm,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        triggerToast('System settings saved & updated across all terminals!');
      } else {
        triggerToast(json?.error?.message || json?.message || 'Failed saving settings');
      }
    } catch {
      triggerToast('Network error saving settings');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Download System Data Backup
  const handleDownloadBackup = async () => {
    try {
      triggerToast('Preparing complete system data backup...');
      const res = await fetch('/api/admin/settings?action=backup');
      if (!res.ok) throw new Error('Backup failed');
      const json = await res.json();
      const blob = new Blob([JSON.stringify(json.data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SuperGas_System_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      triggerToast('System database backup downloaded successfully!');
    } catch {
      triggerToast('Error exporting system backup');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex text-slate-800 font-sans antialiased">
      {/* 1. Left Sidebar Navigation */}
      <AdminSidebar className="sticky top-0 h-screen z-30 border-r border-slate-200/90 rounded-none shrink-0" />

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200/90 px-6 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-2 text-xs">
            <span className="w-4 h-4 rounded-full bg-[#E81B24] inline-block shrink-0"></span>
            <Link href="/admin" className="text-slate-500 hover:text-slate-800 transition">
              Dashboard
            </Link>
            <span className="text-slate-300">/</span>
            <span className="font-bold text-slate-800">Settings</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Postgres: Synchronized
            </div>
            {(currentUserRole === 'SUPER_ADMIN' ||
              hasPageAccess(currentUserRole, currentAllowedPages, 'settings.agency')) && (
              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={isSavingSettings}
                className="flex items-center gap-1.5 bg-[#BC0118] hover:bg-red-800 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl shadow-xs transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingSettings ? 'Saving...' : 'Save All Changes'}</span>
              </button>
            )}
            <AdminProfileBranchMenu />
          </div>
        </header>

        {/* Settings Body */}
        <div className="p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Header Banner */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-2 bg-red-50 text-[#BC0118] rounded-xl inline-block">
                  <KeyRound className="w-5 h-5" />
                </span>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  System Settings &amp; Access Provisioning
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
                Configure user credentials, agency registration details, commercial cylinder prices, and fleet automation rules.
              </p>
            </div>

            {/* Only SUPER_ADMIN can see and use Create User & Credentials */}
            {currentUserRole === 'SUPER_ADMIN' ? (
              <button
                type="button"
                onClick={() => {
                  setCreateRole('ADMIN');
                  setCreatePassword(generateStrongPassword());
                  setShowCreateUserModal(true);
                }}
                className="flex items-center justify-center gap-2 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-xs transition active:scale-98 cursor-pointer shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create User &amp; Credentials</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold bg-slate-100 px-3 py-2 rounded-xl shrink-0">
                <Shield className="w-4 h-4 text-slate-400" />
                <span>Role: {currentUserRole === 'ADMIN' ? 'Agency Admin' : currentUserRole || 'Admin'}</span>
              </div>
            )}
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto pb-1 text-xs font-bold scrollbar-none">
            {canViewUsersTab && (
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'users'
                    ? 'bg-[#BC0118] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>User Accounts &amp; Credentials</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    activeTab === 'users' ? 'bg-red-900/40 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {usersList.length}
                </span>
              </button>
            )}

            {canViewAgencyTabs && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('agency')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'agency'
                      ? 'bg-[#BC0118] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-4 h-4" />
                  <span>Agency &amp; Hub Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('pricing')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'pricing'
                      ? 'bg-[#BC0118] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <DollarSign className="w-4 h-4" />
                  <span>LPG Pricing &amp; GST Rates</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('fleet')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'fleet'
                      ? 'bg-[#BC0118] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                  <span>Fleet &amp; Terminal Controls</span>
                </button>
              </>
            )}

            {canViewBackupTab && (
              <button
                type="button"
                onClick={() => setActiveTab('backup')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'backup'
                    ? 'bg-[#BC0118] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Database className="w-4 h-4" />
                <span>Database &amp; Data Backup</span>
              </button>
            )}
          </div>

          {/* TAB 1: USER ACCOUNTS & CREDENTIALS PROVISIONING */}
          {canViewUsersTab && activeTab === 'users' && (
            <div className="space-y-6">
              {/* Super Admin Access Control Banner */}
              {currentUserRole && currentUserRole !== 'SUPER_ADMIN' && (
                <div className="bg-amber-50 border border-amber-200/90 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-amber-900">User Creation &amp; Provisioning Restricted to Super Admin</h4>
                      <p className="text-[11px] text-amber-700 font-medium">
                        You are signed in as an Administrator ({currentUserName || 'Admin'}). Only Super Admin can create user credentials or modify administrative accounts.
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-200 text-amber-900 px-2.5 py-1 rounded-full whitespace-nowrap self-start sm:self-auto">
                    View Only Access
                  </span>
                </div>
              )}

              {/* Quick Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                      TOTAL USERS PROVISIONED
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                      <Users className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-slate-900 mt-2">{usersList.length}</div>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    {usersList.filter((u) => u.isActive).length} active credentials
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                      ADMINISTRATORS
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-red-50 text-[#BC0118] flex items-center justify-center">
                      <Shield className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-[#BC0118] mt-2">
                    {usersList.filter((u) => u.role === 'ADMIN' || u.role === 'SUPER_ADMIN').length}
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    {usersList.filter((u) => u.role === 'SUPER_ADMIN').length} Super Admin / {usersList.filter((u) => u.role === 'ADMIN').length} Admin
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                      DELIVERY PARTNER TERMINALS
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                      <Truck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-blue-700 mt-2">
                    {usersList.filter((u) => u.role === 'DELIVERY_PARTNER').length}
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    Active driver mobile terminal accounts
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                      CREDENTIAL ENCRYPTION
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-emerald-700 mt-2">SHA-256</div>
                  <p className="text-[11px] text-slate-500 font-medium mt-1">
                    Salted hash verification active
                  </p>
                </div>
              </div>

              {/* User Directory Toolbar */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search by name, phone/login ID, email, or DP code..."
                    className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-xs font-semibold focus:outline-none focus:border-red-500 focus:bg-white transition"
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Role filter */}
                  <div className="flex items-center gap-1 bg-[#F8FAFC] p-1 border border-slate-200 rounded-xl text-xs font-bold">
                    {(['ALL', 'ADMIN', 'SUPER_ADMIN', 'DELIVERY_PARTNER'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRoleFilter(r)}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer text-[11px] ${
                          roleFilter === r
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {r === 'ALL'
                          ? 'All Roles'
                          : r === 'SUPER_ADMIN'
                          ? 'Super Admin'
                          : r === 'ADMIN'
                          ? 'Admin'
                          : 'Driver / DP'}
                      </button>
                    ))}
                  </div>

                  {/* Status filter */}
                  <div className="flex items-center gap-1 bg-[#F8FAFC] p-1 border border-slate-200 rounded-xl text-xs font-bold">
                    {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer text-[11px] ${
                          statusFilter === st
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {st === 'ALL' ? 'All' : st === 'ACTIVE' ? 'Active' : 'Suspended'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => loadData()}
                    title="Refresh Directory"
                    className="p-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-slate-600 transition cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Users Table */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#EDF2F9] text-slate-600 font-extrabold uppercase tracking-wider text-[10px] border-b border-slate-200">
                        <th className="py-3 px-4 whitespace-nowrap">USER / IDENTITY</th>
                        <th className="py-3 px-4 whitespace-nowrap">LOGIN USER ID (PHONE)</th>
                        <th className="py-3 px-4 whitespace-nowrap">SYSTEM ROLE</th>
                        <th className="py-3 px-4 whitespace-nowrap">ASSIGNED DEPOT &amp; FLEET</th>
                        <th className="py-3 px-4 text-center whitespace-nowrap">STATUS</th>
                        <th className="py-3 px-4 text-center whitespace-nowrap">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                      {loadingUsers ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                            Loading user credentials from database...
                          </td>
                        </tr>
                      ) : filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                            No user accounts match the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((user, idx) => {
                          const initials = user.name
                            .split(' ')
                            .map((p) => p[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase();

                          return (
                            <tr key={user.id} className="hover:bg-slate-50/80 transition">
                              {/* User Info */}
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <div className="flex items-center gap-3">
                                  <div
                                    className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs ${
                                      user.role === 'SUPER_ADMIN'
                                        ? 'bg-purple-100 text-purple-800'
                                        : user.role === 'ADMIN'
                                        ? 'bg-red-100 text-[#BC0118]'
                                        : 'bg-blue-100 text-blue-800'
                                    }`}
                                  >
                                    {initials}
                                  </div>
                                  <div>
                                    <div className="font-extrabold text-slate-900 leading-tight">
                                      {user.name}
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                                      {user.email || 'No email registered'}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Phone / User ID */}
                              <td className="py-3.5 px-4 whitespace-nowrap font-mono text-slate-800 font-bold">
                                <div className="flex items-center gap-1.5">
                                  <span>{user.phone}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(user.phone, 'User ID / Phone')}
                                    title="Copy User ID"
                                    className="p-1 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>

                              {/* Role */}
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {user.role === 'SUPER_ADMIN' && (
                                  <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                    <Sparkles className="w-3 h-3" />
                                    <span>Super Admin</span>
                                  </span>
                                )}
                                {user.role === 'ADMIN' && (
                                  <div className="space-y-1">
                                    <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 border border-red-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                      <Shield className="w-3 h-3" />
                                      <span>Agency Admin</span>
                                    </span>
                                    <div className="text-[10px] text-slate-500 font-semibold">
                                      {Array.isArray(user.allowedPages)
                                        ? `${user.allowedPages.length} modules allowed`
                                        : 'All Pages (Unrestricted)'}
                                    </div>
                                  </div>
                                )}
                                {user.role === 'DELIVERY_PARTNER' && (
                                  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                    <Truck className="w-3 h-3" />
                                    <span>
                                      Driver {user.partnerProfile ? `(${user.partnerProfile.partnerCode})` : ''}
                                    </span>
                                  </span>
                                )}
                              </td>

                              {/* Assigned Depot & Vehicle */}
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {user.partnerProfile ? (
                                  <div>
                                    <div className="font-bold text-slate-800">
                                      {user.partnerProfile.depot?.name || 'No depot assigned'}
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                                      {user.partnerProfile.assignedVehicle
                                        ? `${user.partnerProfile.assignedVehicle.regNumber} (${user.partnerProfile.assignedVehicle.model})`
                                        : 'No vehicle assigned'}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400 font-medium">Headquarters (All Hubs)</span>
                                )}
                              </td>

                              {/* Status */}
                              <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                {user.isActive ? (
                                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Active</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                    <AlertCircle className="w-3 h-3" />
                                    <span>Suspended</span>
                                  </span>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                {currentUserRole === 'SUPER_ADMIN' ? (
                                  <div
                                    className="relative inline-block text-left"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenActionUserId((prev) => (prev === user.id ? null : user.id))
                                      }
                                      className="p-1.5 border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-lg transition cursor-pointer inline-flex items-center justify-center"
                                      title="User Actions"
                                      aria-label={`Actions for ${user.name}`}
                                      aria-expanded={openActionUserId === user.id}
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>

                                    {openActionUserId === user.id && (
                                      <div
                                        className={`absolute right-0 w-48 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30 text-left ${
                                          idx >= filteredUsers.length - 2 && filteredUsers.length > 2
                                            ? 'bottom-full mb-1.5'
                                            : 'top-full mt-1.5'
                                        }`}
                                      >
                                        {user.role === 'ADMIN' && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenActionUserId(null);
                                              setPermissionsTargetUser(user);
                                              setEditAllowedPages(
                                                Array.isArray(user.allowedPages)
                                                  ? user.allowedPages
                                                  : ALL_ADMIN_PERMISSION_KEYS
                                              );
                                            }}
                                            className="w-full px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 flex items-center gap-2 transition cursor-pointer"
                                          >
                                            <ShieldCheck className="w-3.5 h-3.5" />
                                            <span>Manage Pages</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenActionUserId(null);
                                            setResetTargetUser(user);
                                            setNewPasswordInput(generateStrongPassword());
                                          }}
                                          className="w-full px-3.5 py-2 text-xs font-bold text-[#BC0118] hover:bg-red-50 flex items-center gap-2 transition cursor-pointer"
                                        >
                                          <KeyRound className="w-3.5 h-3.5" />
                                          <span>Reset Password</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenActionUserId(null);
                                            handleToggleActive(user);
                                          }}
                                          className="w-full px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition cursor-pointer"
                                        >
                                          <PowerIcon active={user.isActive} />
                                          <span>{user.isActive ? 'Deactivate User' : 'Activate User'}</span>
                                        </button>

                                        <div className="my-1 border-t border-slate-100" />

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenActionUserId(null);
                                            setDeleteTargetUser(user);
                                          }}
                                          className="w-full px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 flex items-center gap-2 transition cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>Delete User</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400 font-medium italic">
                                    Super Admin Managed
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="p-4 bg-[#F8FAFC] border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 font-medium">
                  <span>
                    Showing {filteredUsers.length} of {usersList.length} registered accounts
                  </span>
                  <span>
                    Passwords are individually hashed with scrypt; use Reset Password to issue new credentials.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AGENCY & HUB PROFILE */}
          {canViewAgencyTabs && activeTab === 'agency' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-6">
                <div className="border-b border-slate-100 pb-4">
                  <h3 className="text-base font-extrabold text-slate-900">Agency Legal &amp; Registration Identity</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Official business registration details printed on customer invoices, tax vouchers, and delivery receipts.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs font-semibold">
                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Legal Entity Name</label>
                    <input
                      type="text"
                      value={agencyForm.name}
                      onChange={(e) => setAgencyForm({ ...agencyForm, name: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Brand Name (Display)</label>
                    <input
                      type="text"
                      value={agencyForm.brandName}
                      onChange={(e) => setAgencyForm({ ...agencyForm, brandName: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">GSTIN Number</label>
                    <input
                      type="text"
                      value={agencyForm.gstin}
                      onChange={(e) => setAgencyForm({ ...agencyForm, gstin: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">PAN Number</label>
                    <input
                      type="text"
                      value={agencyForm.pan}
                      onChange={(e) => setAgencyForm({ ...agencyForm, pan: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">CIN / Registration No</label>
                    <input
                      type="text"
                      value={agencyForm.cin}
                      onChange={(e) => setAgencyForm({ ...agencyForm, cin: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Dispatch Contact Phone</label>
                    <input
                      type="text"
                      value={agencyForm.dispatchHotline}
                      onChange={(e) => setAgencyForm({ ...agencyForm, dispatchHotline: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-slate-500 font-bold block mb-1">Registered Logistics HQ Address</label>
                    <input
                      type="text"
                      value={agencyForm.headOfficeAddress}
                      onChange={(e) => setAgencyForm({ ...agencyForm, headOfficeAddress: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-medium focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Accounts Email Address</label>
                    <input
                      type="email"
                      value={agencyForm.accountsEmail}
                      onChange={(e) => setAgencyForm({ ...agencyForm, accountsEmail: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-medium focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Primary Contact Phone</label>
                    <input
                      type="text"
                      value={agencyForm.contactPhone}
                      onChange={(e) => setAgencyForm({ ...agencyForm, contactPhone: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-bold focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Support Email Address</label>
                    <input
                      type="email"
                      value={agencyForm.supportEmail}
                      onChange={(e) => setAgencyForm({ ...agencyForm, supportEmail: e.target.value })}
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-medium focus:bg-white focus:outline-none focus:border-red-500 transition"
                    />
                  </div>
                </div>

                <div className="pt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveSettings}
                    disabled={isSavingSettings}
                    className="flex items-center gap-2 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-xs transition cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingSettings ? 'Saving...' : 'Update Agency Profile'}</span>
                  </button>
                </div>
              </div>

              {/* Active Hub Depots */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Registered Depots &amp; Hub Nodes</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Distribution depots holding cylinder inventory and vehicle handovers.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {depotsList.map((depot) => (
                    <div
                      key={depot.id}
                      className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4 flex items-start gap-3.5"
                    >
                      <div className="w-10 h-10 rounded-xl bg-red-50 text-[#BC0118] flex items-center justify-center shrink-0 font-black text-xs">
                        {depot.code}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-extrabold text-slate-900 text-sm">{depot.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{depot.city} Cluster Logistics Node</div>
                        <div className="inline-block mt-2 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[10px] font-bold">
                          Active Dispatch Depot
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LPG PRICING & GST RATES */}
          {canViewAgencyTabs && activeTab === 'pricing' && (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-extrabold text-slate-900">Commercial &amp; Domestic LPG Cylinder Rates</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Default rate card loaded into driver terminals during invoice generation and bill creation.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-semibold">
                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-slate-600 font-bold mb-1">
                    <Fuel className="w-4 h-4 text-[#BC0118]" />
                    <span>19kg Commercial Cylinder</span>
                  </div>
                  <div className="mt-2">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">Unit Base Price (₹)</label>
                    <input
                      type="number"
                      value={pricingForm.cylinder19kgCommercial}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinder19kgCommercial: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-base font-black text-slate-900 focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div className="mt-3">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">
                      Security Deposit (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={pricingForm.cylinderDeposit19kg}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinderDeposit19kg: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-slate-600 font-bold mb-1">
                    <Fuel className="w-4 h-4 text-purple-600" />
                    <span>47.5kg Industrial Cylinder</span>
                  </div>
                  <div className="mt-2">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">Unit Base Price (₹)</label>
                    <input
                      type="number"
                      value={pricingForm.cylinder47kgIndustrial}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinder47kgIndustrial: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-base font-black text-slate-900 focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div className="mt-3">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">
                      Security Deposit (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={pricingForm.cylinderDeposit47kg}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinderDeposit47kg: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-slate-600 font-bold mb-1">
                    <Fuel className="w-4 h-4 text-emerald-600" />
                    <span>14.2kg Domestic Cylinder</span>
                  </div>
                  <div className="mt-2">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">Unit Base Price (₹)</label>
                    <input
                      type="number"
                      value={pricingForm.cylinder14kgDomestic}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinder14kgDomestic: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-base font-black text-slate-900 focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div className="mt-3">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">
                      Security Deposit (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={pricingForm.cylinderDeposit14kg}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinderDeposit14kg: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <div className="flex items-center gap-2 text-slate-600 font-bold mb-1">
                    <Fuel className="w-4 h-4 text-amber-600" />
                    <span>5kg Mini Commercial</span>
                  </div>
                  <div className="mt-2">
                    <label className="text-[10px] text-slate-400 font-bold block uppercase">Unit Base Price (₹)</label>
                    <input
                      type="number"
                      value={pricingForm.cylinder5kgMiniCommercial}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, cylinder5kgMiniCommercial: Number(e.target.value) })
                      }
                      className="w-full mt-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-base font-black text-slate-900 focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500">Non-subsidized commercial</div>
                </div>
              </div>

              {/* Taxation & Credit Rules */}
              <div className="border-t border-slate-100 pt-6 space-y-4">
                <h4 className="text-sm font-extrabold text-slate-800">GST Rates &amp; Credit Configuration</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-semibold">
                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Commercial LPG GST Rate (%)</label>
                    <div className="relative">
                      <input
                        type="number"
                        value={pricingForm.commercialGstPercent}
                        onChange={(e) =>
                          setPricingForm({ ...pricingForm, commercialGstPercent: Number(e.target.value) })
                        }
                        className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black focus:bg-white focus:outline-none focus:border-red-500"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">%</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Domestic LPG GST Rate (%)</label>
                    <div className="relative">
                      <input
                        type="number"
                        value={pricingForm.domesticGstPercent}
                        onChange={(e) =>
                          setPricingForm({ ...pricingForm, domesticGstPercent: Number(e.target.value) })
                        }
                        className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black focus:bg-white focus:outline-none focus:border-red-500"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">%</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Default Customer Credit Days</label>
                    <div className="relative">
                      <input
                        type="number"
                        value={pricingForm.defaultCreditDays}
                        onChange={(e) =>
                          setPricingForm({ ...pricingForm, defaultCreditDays: Number(e.target.value) })
                        }
                        className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black focus:bg-white focus:outline-none focus:border-red-500"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">Days</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-500 font-bold block mb-1">Default Credit Limit (₹)</label>
                    <input
                      type="number"
                      value={pricingForm.defaultCreditLimit}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, defaultCreditLimit: Number(e.target.value) })
                      }
                      className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black focus:bg-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="flex items-center gap-2 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-xs transition cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingSettings ? 'Saving...' : 'Save LPG Price Matrix'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: FLEET & TERMINAL CONTROLS */}
          {canViewAgencyTabs && activeTab === 'fleet' && (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-extrabold text-slate-900">Fleet Operations &amp; Driver Terminal Rules</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automated checks enforced when drivers complete drops, submit cash handovers, or file expense claims.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 text-xs font-semibold">
                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
                    <Truck className="w-4 h-4 text-[#BC0118]" />
                    <span>Maximum Van Cylinder Capacity</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Caps the maximum filled cylinders that can be checked out during Quick Issue handovers.
                  </p>
                  <div className="relative">
                    <input
                      type="number"
                      value={fleetForm.maxVanCapacity}
                      onChange={(e) => setFleetForm({ ...fleetForm, maxVanCapacity: Number(e.target.value) })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black text-sm focus:outline-none focus:border-red-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">Units</span>
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <span>Daily Cash Handover Cutoff</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Time by which drivers must drop route collections at depot vault before day-end settlement freeze.
                  </p>
                  <input
                    type="time"
                    value={fleetForm.dailyCashHandoverCutoffTime}
                    onChange={(e) => setFleetForm({ ...fleetForm, dailyCashHandoverCutoffTime: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black text-sm focus:outline-none focus:border-red-500"
                  />
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 font-extrabold text-sm">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    <span>Expense Auto-Approval Limit</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Routine fuel/toll expense claims up to this amount are auto-approved immediately upon submission (set 0 to require manual admin approval for all claims).
                  </p>
                  <div className="relative">
                    <input
                      type="number"
                      value={fleetForm.expenseAutoApprovalLimit}
                      onChange={(e) => setFleetForm({ ...fleetForm, expenseAutoApprovalLimit: Number(e.target.value) })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-black text-sm focus:outline-none focus:border-red-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">INR</span>
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="border-t border-slate-100 pt-6 space-y-4">
                <h4 className="text-sm font-extrabold text-slate-800">Compliance &amp; Proof of Delivery Rules</h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex items-start gap-3 p-4 bg-[#F8FAFC] border border-slate-200/80 rounded-xl cursor-pointer hover:bg-slate-50 transition">
                    <input
                      type="checkbox"
                      checked={fleetForm.mandatorySignaturePod}
                      onChange={(e) => setFleetForm({ ...fleetForm, mandatorySignaturePod: e.target.checked })}
                      className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">Enforce Customer Signature / OTP at Delivery</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Requires driver to capture physical acknowledgment before marking drop completed.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-4 bg-[#F8FAFC] border border-slate-200/80 rounded-xl cursor-pointer hover:bg-slate-50 transition">
                    <input
                      type="checkbox"
                      checked={fleetForm.emptyCylinderAuditRequired}
                      onChange={(e) => setFleetForm({ ...fleetForm, emptyCylinderAuditRequired: e.target.checked })}
                      className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">Mandatory Empty Cylinder Collection Check</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Prompts driver to confirm tare/empty cylinder return count on every replacement.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="pt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="flex items-center gap-2 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-xs transition cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingSettings ? 'Saving...' : 'Save Fleet Rules'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: DATABASE & BACKUP EXPORT */}
          {canViewBackupTab && activeTab === 'backup' && (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h3 className="text-base font-extrabold text-slate-900">System Health, Infrastructure &amp; Data Backup</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Real-time database connection diagnostics and export tools for regulatory compliance and safety backups.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Database Server</span>
                    <span
                      className={`w-2 h-2 rounded-full ${
                        dbStats?.dbStatus === 'CONNECTED'
                          ? 'bg-emerald-500 animate-pulse'
                          : 'bg-slate-400'
                      }`}
                    ></span>
                  </div>
                  <div className="text-base font-black text-slate-900 mt-2">
                    {systemInfo?.databaseProvider || 'Loading...'}
                  </div>
                  <div className="text-[11px] text-emerald-600 font-bold mt-1">
                    Status: {dbStats?.dbStatus || 'Checking...'}
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Application Build</span>
                  <div className="text-base font-black text-slate-900 mt-2">
                    {systemInfo?.framework || 'Loading...'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-semibold mt-1">
                    {systemInfo
                      ? `${systemInfo.appVersion} (${systemInfo.environment})`
                      : 'Checking runtime...'}
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Live Record Counts</span>
                  <div className="text-base font-black text-slate-900 mt-2">
                    {dbStats
                      ? `${dbStats.customerCount} Customers · ${dbStats.partnerCount} Partners`
                      : 'Loading...'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-semibold mt-1">
                    {dbStats
                      ? `${dbStats.depotCount} Depots · ${dbStats.vehicleCount} Vehicles`
                      : 'Querying live counts...'}
                  </div>
                </div>
              </div>

              {/* Data Export Box */}
              <div className="bg-red-50/60 border border-red-200/80 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="text-sm font-extrabold text-[#BC0118] flex items-center gap-1.5">
                    <Download className="w-4 h-4" />
                    <span>Download Comprehensive Master Data Backup</span>
                  </h4>
                  <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                    Exports an uncompressed, structured JSON snapshot of all active customers, delivery partners, registered vehicles, invoices, payment transactions, and expense records.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="flex items-center justify-center gap-2 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs px-5 py-3 rounded-xl shadow-xs transition active:scale-98 cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Backup JSON</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: CREATE USER & CREDENTIALS */}
      {showCreateUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-red-50 text-[#BC0118] rounded-lg">
                  <UserPlus className="w-4 h-4" />
                </span>
                <h3 className="font-extrabold text-base text-slate-900">Provision User ID &amp; Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateUserModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4 pt-4 text-xs font-semibold">
              {/* Role Selection */}
              <div>
                <label className="text-slate-500 font-bold block mb-1">Select System Role *</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateRole('ADMIN')}
                    className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                      createRole === 'ADMIN'
                        ? 'bg-red-50 border-red-500 text-[#BC0118] font-black'
                        : 'bg-[#F8FAFC] border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Shield className="w-4 h-4 mx-auto mb-1 text-[#BC0118]" />
                    <span>Admin</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCreateRole('DELIVERY_PARTNER')}
                    className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                      createRole === 'DELIVERY_PARTNER'
                        ? 'bg-blue-50 border-blue-500 text-blue-700 font-black'
                        : 'bg-[#F8FAFC] border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Truck className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                    <span>Driver / DP</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCreateRole('SUPER_ADMIN')}
                    className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                      createRole === 'SUPER_ADMIN'
                        ? 'bg-purple-50 border-purple-500 text-purple-700 font-black'
                        : 'bg-[#F8FAFC] border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 mx-auto mb-1 text-purple-600" />
                    <span>Super Admin</span>
                  </button>
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="text-slate-500 font-bold block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Karthik Raja"
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3.5 py-2 text-slate-900 font-bold focus:bg-white focus:outline-none focus:border-red-500"
                />
              </div>

              {/* User ID / Phone */}
              <div>
                <label className="text-slate-500 font-bold block mb-1">
                  User ID / Phone Number (Login Identifier) *
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="+91 98421 54321 or 9842154321"
                    className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9 pr-3.5 py-2 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  This phone number will serve as the primary login User ID for web &amp; mobile terminals.
                </p>
              </div>

              {/* Email (Optional) */}
              <div>
                <label className="text-slate-500 font-bold block mb-1">Email Address (Optional)</label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={createEmail}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    placeholder="e.g. karthik@supergas.in"
                    className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9 pr-3.5 py-2 text-slate-900 font-semibold focus:bg-white focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-500 font-bold">Initial Password *</label>
                  <button
                    type="button"
                    onClick={() => setCreatePassword(generateStrongPassword())}
                    className="text-[#BC0118] hover:underline text-[11px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Auto-Generate</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showCreatePassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Enter password (min 6 chars)"
                    className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-3.5 pr-10 py-2 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none focus:border-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword(!showCreatePassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  >
                    {showCreatePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Admin Page & Sub-Page Access Control */}
              {createRole === 'ADMIN' && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-extrabold text-slate-900 text-xs block">
                        Page &amp; Sub-Page Access
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        Select which Admin pages and actions this Admin can view
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCreateAllowedPages(ALL_ADMIN_PERMISSION_KEYS)}
                        className="text-[10px] font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setCreateAllowedPages([])}
                        className="text-[10px] font-bold text-slate-500 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                    {ADMIN_PAGES.map((page) => {
                      const subKeys = page.subPages.map((sp) => sp.key);
                      const isPageChecked = createAllowedPages.includes(page.key);
                      return (
                        <div
                          key={page.key}
                          className="bg-white border border-slate-200/80 rounded-lg p-2.5 space-y-1.5"
                        >
                          <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900 text-xs">
                            <input
                              type="checkbox"
                              checked={isPageChecked}
                              onChange={() =>
                                setCreateAllowedPages((prev) =>
                                  togglePermissionSelection(prev, page.key, undefined, subKeys)
                                )
                              }
                              className="h-3.5 w-3.5 accent-[#BC0118] rounded cursor-pointer"
                            />
                            <span>{page.label}</span>
                          </label>
                          {page.subPages.length > 0 && (
                            <div className="pl-5 space-y-1 border-l border-slate-200 ml-1.5">
                              {page.subPages.map((sp) => (
                                <label
                                  key={sp.key}
                                  className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-slate-600"
                                >
                                  <input
                                    type="checkbox"
                                    checked={createAllowedPages.includes(sp.key)}
                                    onChange={() =>
                                      setCreateAllowedPages((prev) =>
                                        togglePermissionSelection(prev, sp.key, page.key)
                                      )
                                    }
                                    className="h-3 w-3 accent-[#BC0118] rounded cursor-pointer"
                                  />
                                  <span>{sp.label}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Delivery Partner Options */}
              {createRole === 'DELIVERY_PARTNER' && (
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-blue-900 text-xs">Driver Profile Assignment</span>
                    <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-blue-200">
                      <button
                        type="button"
                        onClick={() => setPartnerMode('new')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                          partnerMode === 'new' ? 'bg-blue-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        Create New
                      </button>
                      <button
                        type="button"
                        onClick={() => setPartnerMode('link')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                          partnerMode === 'link' ? 'bg-blue-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        Link Existing
                      </button>
                    </div>
                  </div>

                  {partnerMode === 'link' ? (
                    <div>
                      <label className="text-slate-600 font-bold block mb-1">Select Driver to Link</label>
                      <select
                        value={selectedUnlinkedPartnerId}
                        onChange={(e) => setSelectedUnlinkedPartnerId(e.target.value)}
                        className="w-full bg-white border border-blue-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-800"
                      >
                        <option value="">-- Choose unlinked partner --</option>
                        {unlinkedPartners.map((dp) => (
                          <option key={dp.id} value={dp.id}>
                            {dp.partnerCode} - {dp.name} ({dp.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-600 font-bold block mb-1">Assigned Depot</label>
                        <select
                          value={selectedDepotId}
                          onChange={(e) => {
                            const nextDepot = e.target.value;
                            setSelectedDepotId(nextDepot);
                            const matchingVeh = vehiclesList.find(
                              (v) => !nextDepot || !v.depotId || v.depotId === nextDepot
                            );
                            setSelectedVehicleId(matchingVeh?.id || '');
                          }}
                          className="w-full bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800"
                        >
                          {depotsList.map((depot) => (
                            <option key={depot.id} value={depot.id}>
                              {depot.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-slate-600 font-bold block mb-1">Assigned Vehicle</label>
                        <select
                          value={selectedVehicleId}
                          onChange={(e) => setSelectedVehicleId(e.target.value)}
                          className="w-full bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800"
                        >
                          {vehiclesList
                            .filter((veh) => !selectedDepotId || !veh.depotId || veh.depotId === selectedDepotId)
                            .map((veh) => (
                              <option key={veh.id} value={veh.id}>
                                {veh.regNumber}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateUserModal(false)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingUser}
                  className="flex-1 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-xs transition cursor-pointer text-center"
                >
                  {isSubmittingUser ? 'Provisioning...' : 'Confirm & Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT ADMIN PAGE & SUB-PAGE PERMISSIONS */}
      {permissionsTargetUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-blue-50 text-blue-700 rounded-lg">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    Manage Page &amp; Sub-Page Access
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {permissionsTargetUser.name} ({permissionsTargetUser.phone})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPermissionsTargetUser(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePermissions} className="space-y-4 pt-4 text-xs font-semibold">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-bold">
                  Selected: {editAllowedPages.length} of {ALL_ADMIN_PERMISSION_KEYS.length} permissions
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditAllowedPages(ALL_ADMIN_PERMISSION_KEYS)}
                    className="text-blue-700 hover:underline font-bold cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setEditAllowedPages([])}
                    className="text-slate-500 hover:underline font-bold cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
                {ADMIN_PAGES.map((page) => {
                  const subKeys = page.subPages.map((sp) => sp.key);
                  const isPageChecked = editAllowedPages.includes(page.key);
                  return (
                    <div
                      key={page.key}
                      className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 space-y-2"
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer font-extrabold text-slate-900 text-xs">
                        <input
                          type="checkbox"
                          checked={isPageChecked}
                          onChange={() =>
                            setEditAllowedPages((prev) =>
                              togglePermissionSelection(prev, page.key, undefined, subKeys)
                            )
                          }
                          className="h-4 w-4 accent-[#BC0118] rounded cursor-pointer"
                        />
                        <span>{page.label}</span>
                        <span className="text-[10px] font-mono text-slate-400 ml-auto">
                          {page.href}
                        </span>
                      </label>

                      {page.subPages.length > 0 && (
                        <div className="pl-6 space-y-1.5 border-l-2 border-slate-200 ml-2">
                          {page.subPages.map((sp) => (
                            <label
                              key={sp.key}
                              className="flex items-start gap-2 cursor-pointer text-[11px] font-medium text-slate-700"
                            >
                              <input
                                type="checkbox"
                                checked={editAllowedPages.includes(sp.key)}
                                onChange={() =>
                                  setEditAllowedPages((prev) =>
                                    togglePermissionSelection(prev, sp.key, page.key)
                                  )
                                }
                                className="h-3.5 w-3.5 accent-[#BC0118] rounded cursor-pointer mt-0.5"
                              />
                              <div>
                                <span className="font-bold text-slate-800 block">{sp.label}</span>
                                <span className="text-[10px] text-slate-500">{sp.description}</span>
                              </div>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPermissionsTargetUser(null)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPermissions}
                  className="flex-1 bg-[#BC0118] hover:bg-red-800 disabled:opacity-60 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-xs transition cursor-pointer text-center"
                >
                  {isSavingPermissions ? 'Saving...' : 'Save Page Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM DELETE USER */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-red-50 text-red-600 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </span>
                <h3 className="font-extrabold text-base text-slate-900">Remove User Account</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 font-medium leading-relaxed">
              Are you sure you want to remove{' '}
              <span className="font-extrabold text-slate-900">{deleteTargetUser.name}</span> (
              <span className="font-mono">{deleteTargetUser.phone}</span>)? This action cannot be
              undone.
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                disabled={isDeletingUser}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={isDeletingUser}
                className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-xs transition cursor-pointer"
              >
                {isDeletingUser ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-red-50 text-[#BC0118] rounded-lg">
                  <KeyRound className="w-4 h-4" />
                </span>
                <h3 className="font-extrabold text-base text-slate-900">Reset User Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4 pt-4 text-xs font-semibold">
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3">
                <div className="text-[10px] text-slate-400 font-bold uppercase">Target Account</div>
                <div className="font-extrabold text-slate-900 text-sm mt-0.5">{resetTargetUser.name}</div>
                <div className="font-mono text-slate-600 text-xs mt-0.5">
                  {resetTargetUser.phone} ({resetTargetUser.role})
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-500 font-bold">New Password (min 6 chars)</label>
                  <button
                    type="button"
                    onClick={() => setNewPasswordInput(generateStrongPassword())}
                    className="text-[#BC0118] hover:underline text-[11px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Auto-Generate</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-3 pr-10 py-2 text-slate-900 font-mono font-bold focus:bg-white focus:outline-none focus:border-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResettingPassword}
                  className="flex-1 bg-[#BC0118] hover:bg-red-800 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-xs transition cursor-pointer text-center"
                >
                  {isResettingPassword ? 'Updating...' : 'Save New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1E293B] text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

function PowerIcon({ active }: { active: boolean }) {
  return (
    <svg
      className={`w-3.5 h-3.5 ${active ? 'text-emerald-600' : 'text-slate-400'}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
      <line x1="12" y1="2" x2="12" y2="12" />
    </svg>
  );
}
