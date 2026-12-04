'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

export interface BranchOption {
  id: string;
  code: string;
  name: string;
  city: string;
}

export const DEFAULT_BRANCHES: BranchOption[] = [
  { id: 'tirunelveli', code: 'TVL-01', name: 'Tirunelveli Branch Hub', city: 'Tirunelveli' },
  { id: 'tenkasi', code: 'TKS-01', name: 'Tenkasi Branch Hub', city: 'Tenkasi' },
  { id: 'madurai', code: 'MDU-HQ', name: 'Madurai Central Hub', city: 'Madurai' },
];

const STORAGE_KEY = 'sg_admin_branch';
const BRANCH_EVENT = 'sg-admin-branch-change';
const BRANCHES_LIST_EVENT = 'sg-admin-branches-updated';

let cachedBranches: BranchOption[] | null = null;

function subscribeBranch(callback: () => void) {
  window.addEventListener(BRANCH_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(BRANCH_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getBranchSnapshot(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || 'ALL';
  } catch {
    return 'ALL';
  }
}

function getServerBranchSnapshot(): string {
  return 'ALL';
}

/**
 * Shared hook to read, persist, and broadcast the active admin operating branch.
 */
export function useAdminBranch() {
  const selectedBranch = useSyncExternalStore(
    subscribeBranch,
    getBranchSnapshot,
    getServerBranchSnapshot
  );
  const [branches, setBranches] = useState<BranchOption[]>(cachedBranches || DEFAULT_BRANCHES);

  useEffect(() => {
    const onBranchesUpdated = () => {
      if (cachedBranches) {
        setBranches(cachedBranches);
      }
    };
    window.addEventListener(BRANCHES_LIST_EVENT, onBranchesUpdated);

    if (!cachedBranches) {
      let ignore = false;
      async function loadBranches() {
        try {
          const res = await fetch('/api/admin/branches');
          if (!res.ok) return;
          const json = await res.json();
          const list = json?.data?.branches;
          if (!ignore && Array.isArray(list) && list.length > 0) {
            cachedBranches = list;
            setBranches(list);
          }
        } catch {
          // fallback to DEFAULT_BRANCHES
        }
      }
      loadBranches();
      return () => {
        ignore = true;
        window.removeEventListener(BRANCHES_LIST_EVENT, onBranchesUpdated);
      };
    }

    return () => {
      window.removeEventListener(BRANCHES_LIST_EVENT, onBranchesUpdated);
    };
  }, []);

  const setSelectedBranch = useCallback((nextBranch: string) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, nextBranch);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent<string>(BRANCH_EVENT, { detail: nextBranch }));
  }, []);

  const updateBranches = useCallback((next: BranchOption[]) => {
    if (next.length > 0) {
      cachedBranches = next;
      setBranches(next);
      window.dispatchEvent(new CustomEvent(BRANCHES_LIST_EVENT));
    }
  }, []);

  const activeBranchInfo =
    selectedBranch === 'ALL'
      ? null
      : branches.find((b) => b.code === selectedBranch) || null;

  const activeBranchLabel =
    selectedBranch === 'ALL'
      ? 'All Branches (HQ)'
      : activeBranchInfo?.city || selectedBranch;

  return {
    selectedBranch,
    setSelectedBranch,
    branches,
    updateBranches,
    activeBranchInfo,
    activeBranchLabel,
  };
}
