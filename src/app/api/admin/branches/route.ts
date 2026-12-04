import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin, validateBody } from '@/lib/api-middleware';
import { successResponse, conflictResponse } from '@/lib/api-response';

const createBranchSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Branch code must be at least 2 characters')
    .max(20, 'Branch code must be at most 20 characters')
    .regex(/^[A-Za-z0-9-]+$/, 'Branch code can only contain letters, numbers, and hyphens')
    .transform((val) => val.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, 'Branch name must be at least 2 characters')
    .max(100, 'Branch name is too long'),
  city: z
    .string()
    .trim()
    .min(2, 'City name must be at least 2 characters')
    .max(60, 'City name is too long'),
  address: z.string().trim().max(250).optional(),
  phone: z.string().trim().max(25).optional(),
});

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const branches = await prisma.depot.findMany({
    orderBy: { city: 'asc' },
    select: {
      id: true,
      code: true,
      name: true,
      city: true,
      address: true,
      phone: true,
      _count: {
        select: {
          partners: true,
          vehicles: true,
        },
      },
    },
  });

  return successResponse({ branches });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, createBranchSchema);

  const existing = await prisma.depot.findFirst({
    where: {
      code: { equals: body.code, mode: 'insensitive' },
    },
  });

  if (existing) {
    return conflictResponse(`Branch with code "${body.code}" already exists.`);
  }

  const branch = await prisma.$transaction(async (tx) => {
    const created = await tx.depot.create({
      data: {
        code: body.code,
        name: body.name,
        city: body.city,
        address: body.address || null,
        phone: body.phone || null,
      },
      select: {
        id: true,
        code: true,
        name: true,
        city: true,
        address: true,
        phone: true,
      },
    });

    // Seed zeroed DepotInventory rows for all active cylinder products so Inventory works immediately
    const products = await tx.cylinderProduct.findMany({
      where: { isActive: true },
      select: { id: true },
    });

    if (products.length > 0) {
      await tx.depotInventory.createMany({
        data: products.map((p) => ({
          depotId: created.id,
          productId: p.id,
          filledCount: 0,
          emptyCount: 0,
          damagedCount: 0,
        })),
        skipDuplicates: true,
      });
    }

    return created;
  });

  const branches = await prisma.depot.findMany({
    orderBy: { city: 'asc' },
    select: {
      id: true,
      code: true,
      name: true,
      city: true,
    },
  });

  return successResponse(
    {
      message: `Branch "${branch.name}" (${branch.code}) created successfully.`,
      branch,
      branches,
    },
    201
  );
});
