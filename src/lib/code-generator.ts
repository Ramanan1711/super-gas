import crypto from 'crypto';

/**
 * Generates a collision-resistant daily operational code (e.g. INV-20261201-A3F9C2)
 * without relying on race-prone `count() + 1` queries.
 */
export function generateDailyCode(prefix: string, date: Date = new Date()): string {
  const dateStr = date.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${dateStr}-${suffix}`;
}
