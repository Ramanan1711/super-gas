import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export interface BranchDepotInfo {
  id: string;
  code: string;
  name: string;
  city: string;
}

export const DEFAULT_BRANCH_OPTIONS: BranchDepotInfo[] = [
  { id: 'madurai', code: 'MDU-HQ', name: 'Madurai Central Hub', city: 'Madurai' },
  { id: 'tirunelveli', code: 'TVL-01', name: 'Tirunelveli Branch Hub', city: 'Tirunelveli' },
  { id: 'tenkasi', code: 'TKS-01', name: 'Tenkasi Branch Hub', city: 'Tenkasi' },
];

/**
 * Resolves a branch query parameter (depot code, city name, or id) to a Depot record.
 * Returns null when branch is omitted or 'ALL'.
 */
export async function resolveBranchDepot(branchParam?: string | null): Promise<BranchDepotInfo | null> {
  const raw = branchParam?.trim();
  if (!raw || raw.toUpperCase() === 'ALL') {
    return null;
  }

  const depot = await prisma.depot.findFirst({
    where: {
      OR: [
        { code: { equals: raw, mode: 'insensitive' } },
        { city: { equals: raw, mode: 'insensitive' } },
        { id: raw },
      ],
    },
    select: {
      id: true,
      code: true,
      name: true,
      city: true,
    },
  });

  if (depot) return depot;

  const fallback = DEFAULT_BRANCH_OPTIONS.find(
    (b) =>
      b.code.toLowerCase() === raw.toLowerCase() ||
      b.city.toLowerCase() === raw.toLowerCase() ||
      b.id === raw
  );

  return {
    id: `__UNSEEDED_${raw.toUpperCase()}__`,
    code: fallback?.code ?? raw,
    name: fallback?.name ?? raw,
    city: fallback?.city ?? raw,
  };
}

/**
 * Builds a Prisma CustomerWhereInput matching customers belonging to a branch
 * either by area/route/address city name or by delivery tasks fulfilled by that depot's drivers.
 */
export function buildBranchCustomerWhere(depot: BranchDepotInfo): Prisma.CustomerWhereInput {
  return {
    OR: [
      { route: { contains: depot.city, mode: 'insensitive' } },
      { address: { contains: depot.city, mode: 'insensitive' } },
      {
        deliveryTasks: {
          some: {
            trip: {
              partner: {
                depotId: depot.id,
              },
            },
          },
        },
      },
    ],
  };
}
