import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { withApiHandler, requireAdmin } from '@/lib/api-middleware';
import { successResponse, notFoundResponse, badRequestResponse } from '@/lib/api-response';

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAdmin(req);
  if (!auth.authorized) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { settlementId, handoverCode, handoverId, auditRemarks, action, cashCounted, allowShortfall } = body;
  const isFlagging = action === 'FLAG_DISCREPANCY';
  const trimmedRemarks = typeof auditRemarks === 'string' ? auditRemarks.trim() : '';

  if (cashCounted !== undefined && cashCounted !== null && cashCounted !== '') {
    const parsedCounted = Number(cashCounted);
    if (!Number.isFinite(parsedCounted) || parsedCounted < 0) {
      return badRequestResponse('Invalid cashCounted amount.');
    }
  }

  if (!settlementId && !handoverCode && !handoverId) {
    return badRequestResponse('Provide settlementId, handoverId, or handoverCode to verify.');
  }

  // 1. Verify by Handover Event atomically
  if (handoverId || handoverCode) {
    const result = await prisma.$transaction(async (tx) => {
      const event = await tx.cashHandoverEvent.findFirst({
        where: {
          OR: [
            ...(handoverId ? [{ id: handoverId }] : []),
            ...(handoverCode ? [{ handoverCode }] : []),
          ],
        },
      });

      if (!event) {
        return null;
      }

      const updatedEvent = await tx.cashHandoverEvent.update({
        where: { id: event.id },
        data: {
          status: isFlagging ? 'Discrepancy Found' : 'Verified',
        },
      });

      // Only mark parent settlement VERIFIED if all handovers are verified AND remainingBalance is 0
      const settlement = await tx.dailySettlement.findUnique({
        where: { id: event.settlementId },
      });

      let updatedSettlement = settlement;
      if (settlement) {
        if (isFlagging) {
          updatedSettlement = await tx.dailySettlement.update({
            where: { id: settlement.id },
            data: {
              status: 'DIFFERENCE_FOUND',
              auditRemarks: auditRemarks || 'Discrepancy flagged by Admin',
            },
          });
        } else {
          const pendingHandovers = await tx.cashHandoverEvent.count({
            where: {
              settlementId: settlement.id,
              status: { not: 'Verified' },
            },
          });
          if (pendingHandovers === 0 && Number(settlement.remainingBalance) <= 0) {
            updatedSettlement = await tx.dailySettlement.update({
              where: { id: settlement.id },
              data: {
                status: 'VERIFIED',
                auditRemarks: auditRemarks || 'Verified by Admin',
              },
            });
          }
        }
      }

      return { event, updatedEvent, settlement: updatedSettlement };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!result) {
      return notFoundResponse('Cash handover drop');
    }

    return successResponse({
      message: `Cash handover ${result.event.handoverCode} verified successfully.`,
      event: result.updatedEvent,
      settlement: result.settlement,
    });
  }

  // 2. Verify by Settlement or Expense Claim fallback atomically
  if (settlementId) {
    const settlementResult = await prisma.$transaction(async (tx) => {
      const settlement = await tx.dailySettlement.findUnique({
        where: { id: settlementId },
      });

      if (!settlement) {
        return null;
      }

      const parsedCounted =
        cashCounted !== undefined && cashCounted !== null && cashCounted !== ''
          ? Number(cashCounted)
          : null;

      if (!isFlagging) {
        const remaining = Number(settlement.remainingBalance);
        const reportedHandedOver = Number(settlement.cashHandedOver);
        const hasSpecificRemarks =
          trimmedRemarks.length > 0 && trimmedRemarks !== 'Verified by Agency Admin';

        if (remaining > 0 && !allowShortfall && !hasSpecificRemarks) {
          return {
            validationError: `Settlement has an unreconciled remaining balance of ₹${remaining}. Provide specific audit remarks or flag a discrepancy.`,
          };
        }

        if (
          parsedCounted !== null &&
          parsedCounted < reportedHandedOver &&
          !allowShortfall &&
          !hasSpecificRemarks
        ) {
          return {
            validationError: `Counted cash (₹${parsedCounted}) is less than reported cash (₹${reportedHandedOver}). Provide discrepancy remarks or flag a discrepancy.`,
          };
        }
      }

      const countedFields =
        parsedCounted !== null
          ? {
              cashHandedOver: parsedCounted,
              remainingBalance: Math.max(0, Number(settlement.cashExpected) - parsedCounted),
              shortfallAmount: Math.max(0, Number(settlement.cashExpected) - parsedCounted),
            }
          : {};

      const updated = await tx.dailySettlement.update({
        where: { id: settlement.id },
        data: {
          ...countedFields,
          status: isFlagging ? 'DIFFERENCE_FOUND' : 'VERIFIED',
          auditRemarks:
            trimmedRemarks ||
            (isFlagging
              ? 'Discrepancy flagged by Admin'
              : 'Reconciled & Verified by Admin'),
        },
      });

      await tx.cashHandoverEvent.updateMany({
        where: { settlementId: settlement.id },
        data: { status: isFlagging ? 'Discrepancy Found' : 'Verified' },
      });

      return { settlement: updated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (settlementResult && 'validationError' in settlementResult) {
      return badRequestResponse(settlementResult.validationError as string);
    }

    if (settlementResult?.settlement) {
      return successResponse({
        message: `Settlement for ${settlementResult.settlement.businessDate.toISOString().slice(0, 10)} verified.`,
        settlement: settlementResult.settlement,
      });
    }

    // Fallback: check if settlementId is an expense claim
    const claim = await prisma.expenseClaim.findFirst({
      where: {
        OR: [{ id: settlementId }, { claimNumber: settlementId }],
      },
    });

    if (claim) {
      const isFlaggingClaim = action === 'FLAG_DISCREPANCY';
      const updatedClaim = await prisma.expenseClaim.update({
        where: { id: claim.id },
        data: isFlaggingClaim
          ? {
              status: 'REJECTED',
              adminRemark: auditRemarks || 'Flagged for supervisor discrepancy inquiry',
              paymentStatus: 'N/A',
              disbursedAmount: 0,
              reviewedAt: new Date(),
            }
          : {
              status: 'APPROVED',
              adminRemark: auditRemarks || 'Verified by Admin',
              paymentStatus: 'Paid in Full',
              disbursedAmount: claim.amount,
              reviewedAt: new Date(),
            },
      });

      return successResponse({
        message: isFlaggingClaim
          ? `Expense claim ${claim.claimNumber} flagged for discrepancy.`
          : `Expense claim ${claim.claimNumber} verified & approved.`,
        claim: updatedClaim,
      });
    }

    return notFoundResponse('Daily settlement or expense claim');
  }

  return badRequestResponse('Invalid request parameters');
});
