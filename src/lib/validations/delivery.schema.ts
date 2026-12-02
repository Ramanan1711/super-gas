import { z } from 'zod';

export const deliveryItemInputSchema = z.object({
  productId: z.string().optional(),
  productCode: z.string().optional(),
  category: z.string().optional(),
  filledDelivered: z.number().int().min(0, 'Delivered count cannot be negative').default(1),
  emptyCollected: z.number().int().min(0, 'Empty collected count cannot be negative').default(0),
  unitPrice: z.number().min(0, 'Unit price cannot be negative').default(0),
});

export const completeDeliverySchema = z.object({
  taskId: z.string().min(1, 'Delivery Task ID is required'),
  items: z.array(deliveryItemInputSchema).optional(),
  paymentMethod: z.union([
    z.enum(['CASH', 'UPI_QR', 'BANK_TRANSFER', 'CREDIT_TERMS']),
    z.literal('UPI').transform(() => 'UPI_QR' as const),
    z.literal('ONLINE').transform(() => 'UPI_QR' as const),
  ]).default('CASH'),
  amountCollected: z.number().min(0, 'Collected amount cannot be negative').default(0),
  amount: z.number().min(0, 'Amount cannot be negative').optional(),
  emptyCollected: z.number().int().min(0, 'Empty collected count cannot be negative').optional(),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').optional(),
  paymentReference: z.string().optional(),
  customerSignatureOrOtp: z.string().optional(),
  gstRequired: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

export const rescheduleDeliverySchema = z.object({
  taskId: z.string().min(1, 'Task ID is required'),
  reason: z.string().min(3, 'Reschedule reason is required'),
  rescheduleDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
});

export const updateLegacyDeliverySchema = z
  .object({
    status: z.enum(['PENDING', 'DELIVERED', 'CANCELLED']).optional(),
    emptyCollected: z.number().int().min(0, 'Empty collected count cannot be negative').optional(),
    paymentMethod: z
      .enum(['CASH', 'UPI', 'ONLINE', 'UPI_QR', 'BANK_TRANSFER', 'CREDIT_TERMS'])
      .optional(),
    paymentStatus: z.enum(['PENDING', 'PAID', 'PARTIALLY_PAID', 'UNPAID']).optional(),
    notes: z.string().max(500, 'Notes cannot exceed 500 characters').nullable().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'At least one valid field must be provided to update.',
  });

export type DeliveryItemInput = z.infer<typeof deliveryItemInputSchema>;
export type CompleteDeliveryInput = z.infer<typeof completeDeliverySchema>;
export type RescheduleDeliveryInput = z.infer<typeof rescheduleDeliverySchema>;
export type UpdateLegacyDeliveryInput = z.infer<typeof updateLegacyDeliverySchema>;
