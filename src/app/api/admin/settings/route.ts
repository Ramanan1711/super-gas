import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse, forbiddenResponse } from '@/lib/api-response';
import { getAgencySettings, saveAgencySettings } from '@/lib/agency-settings';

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

  const body = await req.json().catch(() => ({}));
  const { agency, commercialPricing, fleetControls } = body;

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
