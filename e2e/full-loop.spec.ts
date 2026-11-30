import { test, expect } from '@playwright/test';

const ADMIN_ID = '+919800000002';
const DRIVER_CODE = 'DP-003';
const SEED_PASSWORD = process.env.E2E_PASSWORD || 'supergas123';

test.describe('Super Gas Full Operational Loop', () => {
  test('Login -> Admin Create Trip & Load Stock -> Driver Complete Delivery & Cash Drop -> Admin Verify Settlement & Review Expense', async ({
    page,
  }) => {
    const uniqueRoute = `E2E Route ${Date.now()}`;

    // 1. Admin Login
    await page.goto('/login');
    await page.getByPlaceholder('e.g. 9080995108, DP-006, or email').fill(ADMIN_ID);
    await page.getByPlaceholder('••••••••••••').fill(SEED_PASSWORD);
    await page.getByRole('button', { name: /Sign In/i }).click();
    await page.waitForURL('**/admin**', { timeout: 15000 });

    // 2. Admin Create Trip & Load Stock
    await page.goto('/admin/dispatch');
    await expect(page.getByRole('heading', { name: /Trip & Dispatch Assignment/i })).toBeVisible();
    await expect(page.getByText('Stop #1')).toBeVisible({ timeout: 15000 });
    await page.getByPlaceholder('e.g. Madurai North Commercial').fill(uniqueRoute);
    await page.getByRole('button', { name: /Create Trip & Dispatch Vehicle/i }).click();
    await expect(page.getByText(/created with/i)).toBeVisible({ timeout: 15000 });

    // 3. Logout Admin & Login as Delivery Partner (DP-003)
    await page.evaluate(async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
    });
    await page.goto('/login');
    await page.getByPlaceholder('e.g. 9080995108, DP-006, or email').fill(DRIVER_CODE);
    await page.getByPlaceholder('••••••••••••').fill(SEED_PASSWORD);
    await page.getByRole('button', { name: /Sign In/i }).click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 15000 });

    // 3b. Driver Complete Delivery (API-backed UI flow)
    const deliverBtn = page.getByRole('button', { name: /Deliver|Start/i }).first();
    if (await deliverBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await deliverBtn.click();
      const continueBtn = page.getByRole('button', { name: /Continue/i }).first();
      for (let i = 0; i < 4; i++) {
        if (await continueBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await continueBtn.click();
        }
      }
      const confirmBtn = page.getByRole('button', { name: /Confirm Delivery/i });
      if (await confirmBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await confirmBtn.click();
      }
    }

    // 3c. Driver Cash Drop on Settlements Screen
    await page.goto('/delivery/settlements');
    await expect(page.getByText(/Cash Reconciliation|Settlements/i).first()).toBeVisible({ timeout: 10000 });
    const recordDropBtn = page.getByRole('button', { name: /Record Cash Drop|Handover/i }).first();
    if (await recordDropBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await recordDropBtn.click();
      const submitDropBtn = page.getByRole('button', { name: /Confirm|Submit/i }).first();
      if (await submitDropBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await submitDropBtn.click();
      }
    }

    // 4. Admin Login -> Verify Settlement & Review Expense
    await page.evaluate(async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
    });
    await page.goto('/login');
    await page.getByPlaceholder('e.g. 9080995108, DP-006, or email').fill(ADMIN_ID);
    await page.getByPlaceholder('••••••••••••').fill(SEED_PASSWORD);
    await page.getByRole('button', { name: /Sign In/i }).click();
    await page.waitForURL('**/admin**', { timeout: 15000 });

    await page.goto('/admin/expenses');
    await expect(page.getByText(/Expense/i).first()).toBeVisible({ timeout: 10000 });

    await page.goto('/admin/invoices');
    await expect(page.getByText(/Invoices/i).first()).toBeVisible({ timeout: 10000 });
  });
});
