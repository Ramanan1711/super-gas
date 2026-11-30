import { z } from 'zod';

export const tripStopItemSchema = z.object({
  productId: z.string().min(1, 'Product is required'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
});

export const tripStopSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  sequence: z.coerce.number().int().min(1).optional(),
  notes: z.string().max(300).optional(),
  items: z.array(tripStopItemSchema).min(1, 'At least one cylinder item is required per stop'),
});

export const createTripSchema = z.object({
  partnerId: z.string().min(1, 'Delivery Partner is required'),
  vehicleId: z.string().min(1, 'Vehicle is required'),
  routeName: z.string().trim().min(2, 'Route name is required').max(120),
  shiftDate: z.string().optional(),
  loadStockToVehicle: z.boolean().default(true),
  stockLoadNotes: z.string().max(300).optional(),
  stops: z.array(tripStopSchema).min(1, 'At least one delivery stop is required'),
});

export const updateTripSchema = z.object({
  tripId: z.string().min(1, 'Trip ID is required'),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  orderedTaskIds: z.array(z.string().min(1)).optional(),
});
