'use client';

import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { useAdminBranch } from '@/hooks/useAdminBranch';

interface AdminProfileBranchMenuProps {
  onBranchChange?: (branchCode: string, label: string) => void;
  displayName?: string;
}

export default function AdminProfileBranchMenu({
  onBranchChange,
  displayName,
}: AdminProfileBranchMenuProps) {
  const { selectedBranch, setSelectedBranch, branches, activeBranchLabel } = useAdminBranch();
  const [showMenu, setShowMenu] = useState(false);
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
        </div>
      )}
    </div>
  );
}
