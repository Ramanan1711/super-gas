import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin, requireSuperAdmin, validateBody } from '@/lib/api-middleware';
import {
  successResponse,
  conflictResponse,
} from '@/lib/api-response';
import { UserRole } from '@prisma/client';
import { hashPassword } from '@/lib/password';
import { normalizeAllowedPages } from '@/lib/admin-permissions';

const createAdminUserSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required (minimum 2 characters).').max(120),
  phone: z.string().trim().min(8, 'Valid User ID / Phone number is required.').max(25),
  email: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().email('Invalid email address.').nullable().optional()
  ),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(128, 'Password cannot exceed 128 characters.'),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'DELIVERY_PARTNER']).default('ADMIN'),
  partnerId: z.string().optional(),
  createPartnerProfile: z.boolean().optional(),
  partnerCode: z.string().optional(),
  depotId: z.string().optional(),
  assignedVehicleId: z.string().optional(),
  allowedPages: z.array(z.string()).nullable().optional(),
});

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const [users, unlinkedPartners, depots, vehicles] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        allowedPages: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        partnerProfile: {
          select: {
            id: true,
            partnerCode: true,
            name: true,
            status: true,
            depotId: true,
            depot: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
            assignedVehicleId: true,
            assignedVehicle: {
              select: {
                id: true,
                regNumber: true,
                model: true,
              },
            },
          },
        },
      },
    }),
    prisma.deliveryPartner.findMany({
      where: { userId: null },
      select: {
        id: true,
        partnerCode: true,
        name: true,
        phone: true,
        status: true,
        depot: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { partnerCode: 'asc' },
    }),
    prisma.depot.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        city: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.vehicle.findMany({
      where: { isActive: true },
      select: {
        id: true,
        regNumber: true,
        model: true,
        capacity: true,
        depotId: true,
      },
      orderBy: { regNumber: 'asc' },
    }),
  ]);

  type UserItem = (typeof users)[number];

  return successResponse({
    users,
    unlinkedPartners,
    depots,
    vehicles,
    metrics: {
      totalUsers: users.length,
      admins: users.filter((u: UserItem) => u.role === 'ADMIN' || u.role === 'SUPER_ADMIN').length,
      deliveryPartners: users.filter((u: UserItem) => u.role === 'DELIVERY_PARTNER').length,
      activeUsers: users.filter((u: UserItem) => u.isActive).length,
    },
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  // Authorize: Only SUPER_ADMIN can create user accounts & credentials
  const auth = await requireSuperAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await validateBody(req, createAdminUserSchema);
  const {
    name,
    phone,
    email,
    password,
    role,
    partnerId,
    createPartnerProfile,
    partnerCode,
    depotId,
    assignedVehicleId,
  } = body;

  const compactPhone = phone.trim().replace(/[\s\-()]/g, '');
  const phoneDigits = compactPhone.replace(/\D/g, '');
  const normalizedPhone =
    phoneDigits.length === 10
      ? `+91${phoneDigits}`
      : phoneDigits.length === 11 && phoneDigits.startsWith('0')
        ? `+91${phoneDigits.slice(1)}`
        : phoneDigits.length === 12 && phoneDigits.startsWith('91')
          ? `+${phoneDigits}`
          : compactPhone.startsWith('+91')
            ? compactPhone
            : `+91${compactPhone.replace(/^0+/, '')}`;
  const cleanEmail = email ? email.trim().toLowerCase() : null;

  // Check unique phone
  const existingPhone = await prisma.user.findFirst({
    where: {
      OR: [
        { phone: compactPhone },
        { phone: normalizedPhone },
        ...(phoneDigits.length >= 10 ? [{ phone: phoneDigits.slice(-10) }] : []),
      ],
    },
  });

  if (existingPhone) {
    return conflictResponse(`User with phone/ID "${normalizedPhone}" already exists.`);
  }

  // Check unique email if provided
  if (cleanEmail) {
    const existingEmail = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existingEmail) {
      return conflictResponse(`User with email "${cleanEmail}" already exists.`);
    }
  }

  // Hash password with scrypt
  const passwordHash = await hashPassword(password);
  const resolvedAllowedPages =
    role === 'ADMIN' && body.allowedPages !== undefined
      ? normalizeAllowedPages(body.allowedPages)
      : null;

  // 1 & 2. Create User and optionally link/create Delivery Partner inside a single transaction
  const { newUser, linkedPartner } = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        name: name.trim(),
        phone: normalizedPhone,
        email: cleanEmail,
        passwordHash,
        role: role as UserRole,
        allowedPages: resolvedAllowedPages ?? undefined,
        isActive: true,
      },
    });

    let partnerRecord = null;

    if (role === 'DELIVERY_PARTNER') {
      if (partnerId) {
        // Connect existing delivery partner
        partnerRecord = await tx.deliveryPartner.update({
          where: { id: partnerId },
          data: {
            userId: createdUser.id,
            depotId: depotId || undefined,
            assignedVehicleId: assignedVehicleId || undefined,
          },
          include: {
            depot: true,
            assignedVehicle: true,
          },
        });
      } else if (createPartnerProfile !== false) {
        // Create new Delivery Partner profile
        let codeToUse = partnerCode?.trim();
        if (!codeToUse) {
          const count = await tx.deliveryPartner.count();
          codeToUse = `DP-${String(count + 1).padStart(3, '0')}`;
          const existingCode = await tx.deliveryPartner.findUnique({ where: { partnerCode: codeToUse } });
          if (existingCode) {
            codeToUse = `DP-${Date.now().toString().slice(-4)}`;
          }
        }

        partnerRecord = await tx.deliveryPartner.create({
          data: {
            partnerCode: codeToUse,
            name: name.trim(),
            phone: createdUser.phone,
            userId: createdUser.id,
            depotId: depotId || undefined,
            assignedVehicleId: assignedVehicleId || undefined,
            status: 'ACTIVE',
          },
          include: {
            depot: true,
            assignedVehicle: true,
          },
        });
      }
    }

    return { newUser: createdUser, linkedPartner: partnerRecord };
  });

  return successResponse(
    {
      message: `Account for ${newUser.name} (${newUser.role}) created successfully.`,
      user: {
        id: newUser.id,
        name: newUser.name,
        phone: newUser.phone,
        email: newUser.email,
        role: newUser.role,
        isActive: newUser.isActive,
        createdAt: newUser.createdAt,
        partnerProfile: linkedPartner,
      },
    },
    201
  );
});
