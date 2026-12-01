import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse, notFoundResponse } from '@/lib/api-response';

export const GET = withApiHandler(async (
  req: NextRequest,
  context?: { params?: Promise<Record<string, string | string[]>> }
) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const params = await context?.params;
  const id = Array.isArray(params?.id) ? params?.id[0] : params?.id;

  if (!id) {
    return notFoundResponse('Customer');
  }

  const customer = await prisma.customer.findFirst({
    where: {
      OR: [{ id }, { customerCode: id }],
    },
  });

  if (!customer) {
    return notFoundResponse('Customer');
  }

  const entries = await prisma.customerLedgerEntry.findMany({
    where: { customerId: customer.id },
    orderBy: { createdAt: 'desc' },
  });

  return successResponse({
    customer: {
      id: customer.id,
      customerCode: customer.customerCode,
      name: customer.name,
      currentBalance: customer.currentBalance,
      creditLimit: customer.creditLimit,
    },
    ledger: entries,
  });
});
