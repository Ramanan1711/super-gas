import { NextRequest } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin, validateBody } from '@/lib/api-middleware';
import { successResponse, forbiddenResponse } from '@/lib/api-response';
import { getAgencySettings, saveAgencySettings } from '@/lib/agency-settings';

const agencySettingsUpdateSchema = z.object({
  agency: z
    .object({
      name: z.string().min(1).max(200).optional(),
      brandName: z.string().min(1).max(200).optional(),
      gstin: z.string().max(30).optional(),
      pan: z.string().max(20).optional(),
      cin: z.string().max(40).optional(),
      headOfficeAddress: z.string().max(500).optional(),
      contactPhone: z.string().max(40).optional(),
      dispatchHotline: z.string().max(40).optional(),
      accountsEmail: z.string().email().or(z.literal('')).optional(),
      supportEmail: z.string().email().or(z.literal('')).optional(),
    })
    .optional(),
  commercialPricing: z
    .object({
      cylinder19kgCommercial: z.number().positive().optional(),
      cylinder47kgIndustrial: z.number().positive().optional(),
      cylinder14kgDomestic: z.number().positive().optional(),
      cylinder5kgMiniCommercial: z.number().positive().optional(),
      commercialGstPercent: z.number().min(0).max(100).optional(),
      domesticGstPercent: z.number().min(0).max(100).optional(),
      cylinderDeposit19kg: z.number().min(0).optional(),
      cylinderDeposit47kg: z.number().min(0).optional(),
      cylinderDeposit14kg: z.number().min(0).optional(),
      defaultCreditDays: z.number().int().min(0).max(365).optional(),
      defaultCreditLimit: z.number().min(0).optional(),
    })
    .optional(),
  fleetControls: z
    .object({
      maxVanCapacity: z.number().int().min(1).max(500).optional(),
      dailyCashHandoverCutoffTime: z
        .string()
        .regex(/^\d{2}:\d{2}$/, 'Cutoff time must be HH:MM')
        .optional(),
      mandatorySignaturePod: z.boolean().optional(),
      emptyCylinderAuditRequired: z.boolean().optional(),
      autoRescheduleFailedDrops: z.boolean().optional(),
      expenseAutoApprovalLimit: z.number().min(0).optional(),
    })
    .optional(),
});

export const GET = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const action = req.nextUrl.searchParams.get('action');
  const settings = await getAgencySettings();

  // Database Backup export provision (Super Admin only)
  if (action === 'backup') {
    if (auth.user.role !== 'SUPER_ADMIN') {
      return forbiddenResponse('Only Super Admin can export full database backups.');
    }
    const [customers, partners, invoices, payments, expenses, depots, vehicles] =
      await Promise.all([
        prisma.customer.findMany({ take: 1000 }),
        prisma.deliveryPartner.findMany({ take: 1000 }),
        prisma.invoice.findMany({ take: 1000 }),
        prisma.paymentTransaction.findMany({ take: 1000 }),
        prisma.expenseClaim.findMany({ take: 1000 }),
        prisma.depot.findMany(),
        prisma.vehicle.findMany(),
      ]);

    const backupDump = {
      exportTimestamp: new Date().toISOString(),
      metadata: {
        system: 'Super Gas Enterprise System Backup',
        version: settings.systemInfo.appVersion,
        totalCustomers: customers.length,
        totalPartners: partners.length,
        totalInvoices: invoices.length,
        totalPayments: payments.length,
        totalExpenses: expenses.length,
      },
      data: {
        customers,
        partners,
        invoices,
        payments,
        expenses,
        depots,
        vehicles,
      },
    };

    return successResponse(backupDump);
  }

  // Count active stats for health verification
  const [customerCount, partnerCount, vehicleCount, depotCount] = await Promise.all([
    prisma.customer.count(),
    prisma.deliveryPartner.count(),
    prisma.vehicle.count(),
    prisma.depot.count(),
  ]);

  return successResponse({
    settings,
    stats: {
      customerCount,
      partnerCount,
      vehicleCount,
      depotCount,
      dbStatus: 'CONNECTED',
    },
  });
});

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const { agency, commercialPricing, fleetControls } = await validateBody(
    req,
    agencySettingsUpdateSchema
  );

  const settings = await saveAgencySettings({
    agency,
    commercialPricing,
    fleetControls,
  });

  return successResponse({
    message: 'Agency settings saved successfully.',
    settings,
  });
});
