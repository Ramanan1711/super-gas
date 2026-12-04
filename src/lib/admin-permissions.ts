export interface AdminSubPageDef {
  key: string;
  label: string;
  description: string;
}

export interface AdminPageDef {
  key: string;
  label: string;
  href: string;
  subPages: AdminSubPageDef[];
}

export const ADMIN_PAGES: AdminPageDef[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    href: '/admin',
    subPages: [],
  },
  {
    key: 'customers',
    label: 'Customers',
    href: '/admin/customers',
    subPages: [
      {
        key: 'customers.ledger',
        label: 'Customer Ledger',
        description: 'View customer ledger balances & transaction history',
      },
      {
        key: 'customers.manage',
        label: 'Add / Edit Customers',
        description: 'Create new customers, edit profiles & assign partners',
      },
    ],
  },
  {
    key: 'dispatch',
    label: 'Dispatch & Trips',
    href: '/admin/dispatch',
    subPages: [
      {
        key: 'dispatch.create',
        label: 'Create & Assign Trips',
        description: 'Create daily delivery trips and load vehicle stock',
      },
    ],
  },
  {
    key: 'inventory',
    label: 'Inventory',
    href: '/admin/inventory',
    subPages: [
      {
        key: 'inventory.movements',
        label: 'Depot Refills & Adjustments',
        description: 'Record inward stock, plant dispatches & adjustments',
      },
      {
        key: 'inventory.handover',
        label: 'Issue & Return Cylinders',
        description: 'Issue filled cylinders and record empty returns',
      },
    ],
  },
  {
    key: 'delivery-partners',
    label: 'Delivery Partners',
    href: '/admin/delivery-partners',
    subPages: [
      {
        key: 'delivery-partners.add',
        label: 'Onboard New Partner',
        description: 'Create new delivery partner profiles and credentials',
      },
    ],
  },
  {
    key: 'invoices',
    label: 'Invoices & Payments',
    href: '/admin/invoices',
    subPages: [
      {
        key: 'invoices.payments',
        label: 'Record Payments',
        description: 'Create invoices and record customer payments',
      },
      {
        key: 'invoices.cash-reconciliation',
        label: 'Cash Reconciliation',
        description: 'Access cash reconciliation & discrepancy workflows',
      },
    ],
  },
  {
    key: 'settlements',
    label: 'Settlements',
    href: '/admin/settlements',
    subPages: [
      {
        key: 'settlements.verify',
        label: 'Verify & Close Shifts',
        description: 'Verify cash handovers and settle daily shifts',
      },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    href: '/admin/expenses',
    subPages: [
      {
        key: 'expenses.review',
        label: 'Approve / Reject Claims',
        description: 'Review, approve, or reject driver expense claims',
      },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    href: '/admin/reports',
    subPages: [
      {
        key: 'reports.export',
        label: 'Export & Activity Logs',
        description: 'View detailed operational activities and download CSVs',
      },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    href: '/admin/settings',
    subPages: [
      {
        key: 'settings.agency',
        label: 'Agency & Pricing Config',
        description: 'Update agency details, cylinder prices & fleet rules',
      },
      {
        key: 'settings.users',
        label: 'View User Accounts',
        description: 'View registered admin and driver accounts',
      },
    ],
  },
];

export const ALL_ADMIN_PERMISSION_KEYS: string[] = ADMIN_PAGES.flatMap((p) => [
  p.key,
  ...p.subPages.map((sp) => sp.key),
]);

const VALID_PERMISSION_SET = new Set(ALL_ADMIN_PERMISSION_KEYS);

/**
 * Normalizes an incoming allowedPages payload:
 * - null / undefined -> null (unrestricted)
 * - string[] -> deduplicated array of valid permission keys
 */
export function normalizeAllowedPages(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) return null;
  const cleaned = raw.filter(
    (k): k is string => typeof k === 'string' && VALID_PERMISSION_SET.has(k)
  );
  return Array.from(new Set(cleaned));
}

/**
 * Checks whether a user with (role, allowedPages) can access a given page or sub-page key.
 * - SUPER_ADMIN always has full access.
 * - ADMIN with allowedPages === null (unrestricted legacy) has full access.
 * - ADMIN with an explicit allowedPages array must have the key (or for a parent page,
 *   the parent key or any of its sub-page keys; for a sub-page, either the sub-page key
 *   or its parent key if no sub-pages were explicitly restricted—wait: if sub-pages are
 *   checked individually, require the exact sub-page key OR if parent key is selected without
 *   explicit sub-pages? We store both parent and sub-page keys explicitly in checkboxes!).
 */
export function hasPageAccess(
  role: string | undefined | null,
  allowedPages: string[] | null | undefined,
  permissionKey: string | null
): boolean {
  if (!permissionKey) return true;
  if (role === 'SUPER_ADMIN') return true;
  if (role !== 'ADMIN') return false;
  if (allowedPages === null || allowedPages === undefined) return true;

  if (allowedPages.includes(permissionKey)) return true;

  // If checking a parent page key (no dot), allow access if at least one of its sub-pages is allowed
  if (!permissionKey.includes('.')) {
    return allowedPages.some((k) => k.startsWith(`${permissionKey}.`));
  }

  return false;
}

/**
 * Maps an /admin/... pathname to its required permission key.
 */
export function getPageKeyForPath(pathname: string): string | null {
  if (!pathname.startsWith('/admin')) return null;

  if (pathname === '/admin' || pathname === '/admin/') return 'dashboard';
  if (pathname.startsWith('/admin/customer-ledger')) return 'customers.ledger';
  if (pathname.startsWith('/admin/customers') || pathname.startsWith('/admin/customer')) {
    return 'customers';
  }
  if (pathname.startsWith('/admin/dispatch')) return 'dispatch';
  if (pathname.startsWith('/admin/inventory')) return 'inventory';
  if (pathname.startsWith('/admin/delivery-partners/add')) return 'delivery-partners.add';
  if (
    pathname.startsWith('/admin/delivery-partners') ||
    pathname.startsWith('/admin/delivery-partner')
  ) {
    return 'delivery-partners';
  }
  if (pathname.startsWith('/admin/cash-reconciliation')) return 'invoices.cash-reconciliation';
  if (pathname.startsWith('/admin/payments')) return 'invoices.payments';
  if (
    pathname.startsWith('/admin/invoices') ||
    pathname.startsWith('/admin/invoice')
  ) {
    return 'invoices';
  }
  if (pathname.startsWith('/admin/settlements') || pathname.startsWith('/admin/settlement')) {
    return 'settlements';
  }
  if (pathname.startsWith('/admin/expenses') || pathname.startsWith('/admin/expense')) {
    return 'expenses';
  }
  if (pathname.startsWith('/admin/reports') || pathname.startsWith('/admin/report')) {
    return 'reports';
  }
  if (pathname.startsWith('/admin/settings')) return 'settings';

  return 'dashboard';
}

/**
 * Maps an admin API route + HTTP method to its required permission key.
 */
export function getApiPermissionForRequest(pathname: string, method: string): string | null {
  const upperMethod = method.toUpperCase();

  if (pathname.startsWith('/api/admin/metrics')) return 'dashboard';
  if (pathname.startsWith('/api/admin/trips')) {
    return upperMethod === 'GET' ? 'dispatch' : 'dispatch.create';
  }
  if (pathname.startsWith('/api/admin/invoices')) {
    return upperMethod === 'GET' ? 'invoices' : 'invoices.payments';
  }
  if (pathname.startsWith('/api/admin/reports/activities')) return 'reports.export';
  if (pathname.startsWith('/api/admin/reports')) return 'reports';
  if (pathname.startsWith('/api/admin/settings')) {
    return upperMethod === 'GET' ? 'settings' : 'settings.agency';
  }
  if (pathname.startsWith('/api/admin/branches')) {
    return upperMethod === 'GET' ? null : 'settings.agency';
  }
  if (pathname.startsWith('/api/admin/users')) {
    return upperMethod === 'GET' ? 'settings.users' : null; // POST/PATCH/DELETE already enforce requireSuperAdmin or self/superadmin
  }

  // Shared / resource endpoints when called by ADMIN
  if (pathname.startsWith('/api/customers')) {
    if (pathname.endsWith('/ledger')) return 'customers.ledger';
    return upperMethod === 'GET' ? 'customers' : 'customers.manage';
  }
  if (pathname.startsWith('/api/drivers/documents') || pathname.startsWith('/api/drivers/profile')) {
    return upperMethod === 'GET' ? 'delivery-partners' : 'delivery-partners.add';
  }
  if (pathname.startsWith('/api/drivers')) {
    return upperMethod === 'GET' ? null : 'delivery-partners.add';
  }
  if (pathname.startsWith('/api/deliveries')) {
    return upperMethod === 'GET' ? 'dispatch' : 'dispatch.create';
  }
  if (pathname.startsWith('/api/realtime/alerts')) {
    return upperMethod === 'GET' ? null : 'dispatch';
  }
  if (pathname.startsWith('/api/inventory/depot')) {
    return upperMethod === 'GET' ? 'inventory' : 'inventory.movements';
  }
  if (pathname.startsWith('/api/inventory/ledger')) return 'inventory';
  if (pathname.startsWith('/api/inventory/vehicle')) return 'inventory';
  if (pathname.startsWith('/api/inventory/handover')) return 'inventory.handover';
  if (pathname.startsWith('/api/settlements/verify')) return 'settlements.verify';
  if (pathname.startsWith('/api/settlements/handover')) return 'settlements.verify';
  if (
    pathname.startsWith('/api/settlements/history') ||
    pathname.startsWith('/api/settlements/today')
  ) {
    return 'settlements';
  }
  if (pathname.startsWith('/api/expenses') && pathname.endsWith('/review')) {
    return 'expenses.review';
  }
  if (pathname.startsWith('/api/expenses')) {
    return upperMethod === 'GET' ? 'expenses' : 'expenses.review';
  }

  if (pathname.startsWith('/uploads/receipts')) return 'expenses';
  if (pathname.startsWith('/uploads/kyc') || pathname.startsWith('/uploads/documents')) {
    return 'delivery-partners';
  }

  return null;
}

/**
 * Returns the first /admin/... path an admin user is permitted to visit, or null if none.
 */
export function getFirstAllowedAdminPath(
  role: string | undefined | null,
  allowedPages: string[] | null | undefined
): string | null {
  if (role === 'SUPER_ADMIN') return '/admin';
  if (role !== 'ADMIN') return null;
  if (allowedPages === null || allowedPages === undefined) return '/admin';

  for (const page of ADMIN_PAGES) {
    if (hasPageAccess(role, allowedPages, page.key)) {
      return page.href;
    }
  }

  return null;
}
