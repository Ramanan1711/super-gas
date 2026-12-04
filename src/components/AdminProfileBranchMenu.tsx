'use client';

import React, { useEffect, useState } from 'react';
import { Building2, Check, ChevronDown, MapPin, Plus, X } from 'lucide-react';
import { useAdminBranch } from '@/hooks/useAdminBranch';
import { useAdminPermissions } from '@/hooks/useAdminPermissions';

interface AdminProfileBranchMenuProps {
  onBranchChange?: (branchCode: string, label: string) => void;
  displayName?: string;
}

export default function AdminProfileBranchMenu({
  onBranchChange,
  displayName,
}: AdminProfileBranchMenuProps) {
  const { selectedBranch, setSelectedBranch, branches, updateBranches, activeBranchLabel } = useAdminBranch();
  const { can } = useAdminPermissions();
  const [showMenu, setShowMenu] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [adminName, setAdminName] = useState<string>('Agency Admin');
  const resolvedName = displayName || adminName;

  useEffect(() => {
    if (displayName) return;
    let ignore = false;
    async function loadMe() {
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) return;
        const json = await res.json();
        const name = json?.data?.user?.name;
        if (!ignore && name) {
          setAdminName(name);
        }
      } catch {
        // keep fallback
      }
    }
    loadMe();
    return () => {
      ignore = true;
    };
  }, [displayName]);

  const handleSelect = (code: string, label: string) => {
    setSelectedBranch(code);
    setShowMenu(false);
    onBranchChange?.(code, label);
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setIsCreating(true);
    try {
      const res = await fetch('/api/admin/branches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: branchCode.trim().toUpperCase(),
          name: branchName.trim(),
          city: branchCity.trim(),
          address: branchAddress.trim() || undefined,
          phone: branchPhone.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to create branch');
      }
      if (Array.isArray(json.data?.branches)) {
        updateBranches(json.data.branches);
      }
      const created = json.data?.branch;
      setBranchCode('');
      setBranchName('');
      setBranchCity('');
      setBranchAddress('');
      setBranchPhone('');
      setShowAddModal(false);
      if (created?.code) {
        handleSelect(created.code, `${created.city} (${created.code})`);
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Error creating branch');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="relative pl-2 border-l border-slate-200/90">
      <button
        type="button"
        onClick={() => setShowMenu((prev) => !prev)}
        className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-50 transition cursor-pointer"
        aria-expanded={showMenu}
        aria-label="Switch branch"
      >
        <div className="w-8 h-8 rounded-full bg-[#BC0118] text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-2xs">
          {resolvedName.charAt(0).toUpperCase() || 'A'}
        </div>
        <div className="hidden sm:block text-left">
          <p className="text-xs font-bold text-slate-900 leading-tight">{resolvedName}</p>
          <p className="text-[10px] text-[#BC0118] font-bold flex items-center gap-1">
            <MapPin className="w-2.5 h-2.5" />
            <span>{activeBranchLabel}</span>
          </p>
        </div>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {showMenu && (
        <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 p-2 space-y-1 text-xs">
          <div className="px-2.5 py-1.5 border-b border-slate-100">
            <p className="font-extrabold text-slate-900">Switch Operating Branch</p>
            <p className="text-[10px] text-slate-400 font-medium">
              Filter drivers, customers &amp; metrics by area
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleSelect('ALL', 'All Branches (HQ)')}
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
                onClick={() => handleSelect(branch.code, `${branch.city} (${branch.code})`)}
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

          {can('settings.agency') && (
            <div className="pt-1.5 mt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setCreateError(null);
                  setShowAddModal(true);
                }}
                className="w-full text-left px-2.5 py-2 rounded-xl flex items-center gap-2 text-[#BC0118] hover:bg-red-50 font-bold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Branch</span>
              </button>
            </div>
          )}
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateBranch}
            className="w-full max-w-md bg-white rounded-2xl p-5 shadow-2xl border border-slate-100 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-red-50 text-[#BC0118] flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Add New Operating Branch</h3>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Creates depot hub &amp; initializes cylinder inventory
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-xs font-semibold text-rose-700">
                {createError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Branch Code *</label>
                <input
                  type="text"
                  required
                  value={branchCode}
                  onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
                  placeholder="e.g. CBE-01"
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">City *</label>
                <input
                  type="text"
                  required
                  value={branchCity}
                  onChange={(e) => setBranchCity(e.target.value)}
                  placeholder="e.g. Coimbatore"
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-bold text-slate-700 block mb-1">Branch Hub Name *</label>
              <input
                type="text"
                required
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="e.g. Coimbatore Branch Hub"
                className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={branchPhone}
                  onChange={(e) => setBranchPhone(e.target.value)}
                  placeholder="+91 422 ..."
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Hub Address</label>
                <input
                  type="text"
                  value={branchAddress}
                  onChange={(e) => setBranchAddress(e.target.value)}
                  placeholder="Optional street / area"
                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isCreating}
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="px-4 py-2 rounded-xl bg-[#BC0118] hover:bg-red-800 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isCreating ? 'Creating...' : 'Create Branch'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
