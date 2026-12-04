import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireSuperAdmin } from '@/lib/api-middleware';
import {
  successResponse,
  notFoundResponse,
  badRequestResponse,
} from '@/lib/api-response';
import { Prisma, UserRole } from '@prisma/client';
import { hashPassword } from '@/lib/password';
import { normalizeAllowedPages } from '@/lib/admin-permissions';

export const PATCH = withApiHandler(
  async (
    req: NextRequest,
    context?: { params?: Promise<Record<string, string | string[]>> }
  ) => {
    const params = await context?.params;
    const id = Array.isArray(params?.id) ? params?.id[0] : params?.id;

    if (!id) {
      return badRequestResponse('User ID is required.');
    }

    // Role check: Only SUPER_ADMIN can modify user accounts & credentials
    const auth = await requireSuperAdmin(req);
    if (!auth.authorized) return auth.response;

    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        partnerProfile: true,
      },
    });

    if (!user) {
      return notFoundResponse('User');
    }

    const body = await req.json().catch(() => ({}));
    const {
      name,
      phone,
      email,
      role,
      isActive,
      password,
      depotId,
      assignedVehicleId,
      allowedPages,
    } = body;

    const dataToUpdate: Record<string, unknown> = {};

    if (name && typeof name === 'string' && name.trim().length >= 2) {
      dataToUpdate.name = name.trim();
    }

    if (phone && typeof phone === 'string' && phone.trim().length >= 8) {
      const compact = phone.trim().replace(/[\s\-()]/g, '');
      const digits = compact.replace(/\D/g, '');
      if (digits.length === 10) {
        dataToUpdate.phone = `+91${digits}`;
      } else if (digits.length === 11 && digits.startsWith('0')) {
        dataToUpdate.phone = `+91${digits.slice(1)}`;
      } else if (digits.length === 12 && digits.startsWith('91')) {
        dataToUpdate.phone = `+${digits}`;
      } else {
        dataToUpdate.phone = compact.startsWith('+91') ? compact : `+91${compact.replace(/^0+/, '')}`;
      }
    }

    if (email !== undefined) {
      dataToUpdate.email = email && typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
    }

    if (
      id === auth.user.id &&
      ((role && role !== UserRole.SUPER_ADMIN) || isActive === false)
    ) {
      return badRequestResponse('You cannot demote or deactivate your own Super Admin account.');
    }

    if (
      user.role === UserRole.SUPER_ADMIN &&
      ((role && role !== UserRole.SUPER_ADMIN) || isActive === false)
    ) {
      const otherSuperAdmins = await prisma.user.count({
        where: {
          role: UserRole.SUPER_ADMIN,
          isActive: true,
          id: { not: id },
        },
      });
      if (otherSuperAdmins === 0) {
        return badRequestResponse('Cannot demote or deactivate the last active Super Admin.');
      }
    }

    if (role && [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.DELIVERY_PARTNER].includes(role)) {
      dataToUpdate.role = role as UserRole;
    }

    if (typeof isActive === 'boolean') {
      dataToUpdate.isActive = isActive;
    }

    if (password && typeof password === 'string' && password.length >= 6) {
      dataToUpdate.passwordHash = await hashPassword(password);
    }

    if (allowedPages !== undefined) {
      const normalizedPages = normalizeAllowedPages(allowedPages);
      dataToUpdate.allowedPages = normalizedPages === null ? Prisma.DbNull : normalizedPages;
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const savedUser = await tx.user.update({
        where: { id },
        data: dataToUpdate,
        include: {
          partnerProfile: {
            include: {
              depot: true,
              assignedVehicle: true,
            },
          },
        },
      });

      // Update partner profile if linked and depot/vehicle/phone/name passed
      if (
        savedUser.partnerProfile &&
        (depotId !== undefined ||
          assignedVehicleId !== undefined ||
          dataToUpdate.phone !== undefined ||
          dataToUpdate.name !== undefined)
      ) {
        await tx.deliveryPartner.update({
          where: { id: savedUser.partnerProfile.id },
          data: {
            ...(depotId !== undefined ? { depotId: depotId || null } : {}),
            ...(assignedVehicleId !== undefined ? { assignedVehicleId: assignedVehicleId || null } : {}),
            ...(dataToUpdate.phone !== undefined ? { phone: String(dataToUpdate.phone) } : {}),
            ...(dataToUpdate.name !== undefined ? { name: String(dataToUpdate.name) } : {}),
          },
        });
      }

      return savedUser;
    });

    return successResponse({
      message: `User ${updatedUser.name} updated successfully.`,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        phone: updatedUser.phone,
        email: updatedUser.email,
        role: updatedUser.role,
        allowedPages: updatedUser.allowedPages,
        isActive: updatedUser.isActive,
        createdAt: updatedUser.createdAt,
        partnerProfile: updatedUser.partnerProfile,
      },
    });
  }
);

export const DELETE = withApiHandler(
  async (
    req: NextRequest,
    context?: { params?: Promise<Record<string, string | string[]>> }
  ) => {
    const params = await context?.params;
    const id = Array.isArray(params?.id) ? params?.id[0] : params?.id;

    if (!id) {
      return badRequestResponse('User ID is required.');
    }

    // Role check: Only SUPER_ADMIN can delete accounts
    const auth = await requireSuperAdmin(req);
    if (!auth.authorized) return auth.response;

    if (id === auth.user.id) {
      return badRequestResponse('You cannot delete your own Super Admin account.');
    }

    const user = await prisma.user.findUnique({
      where: { id },
      include: { partnerProfile: true },
    });

    if (!user) {
      return notFoundResponse('User');
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      const otherSuperAdmins = await prisma.user.count({
        where: {
          role: UserRole.SUPER_ADMIN,
          isActive: true,
          id: { not: id },
        },
      });
      if (otherSuperAdmins === 0) {
        return badRequestResponse('Cannot delete the last active Super Admin account.');
      }
    }

    // Unlink delivery partner and delete user atomically
    await prisma.$transaction(async (tx) => {
      if (user.partnerProfile) {
        await tx.deliveryPartner.update({
          where: { id: user.partnerProfile.id },
          data: { userId: null },
        });
      }

      await tx.user.delete({
        where: { id },
      });
    });

    return successResponse({
      message: `User account ${user.name} removed successfully.`,
    });
  }
);
