import { expect, test } from '@playwright/test';

const uid = Date.now();

test.describe('Session Persistence & Cross-Tab Sync', () => {
  test('persists login across page reload, sets httpOnly Lax cookie, and syncs logout across two tabs', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const tab1 = await context.newPage();

    try {
      // 1. Register user on Tab 1
      const email = `session_e2e_${uid}@e2e.test`;
      await tab1.goto('/register');
      await tab1.getByLabel(/full name/i).fill('Session Tester');
      await tab1.getByLabel(/email/i).fill(email);
      await tab1.getByRole('textbox', { name: /password/i }).fill('Password123');
      await tab1.getByRole('button', { name: /create account/i }).click();
      await expect(tab1).toHaveURL(/\/dashboard/, { timeout: 15_000 });

      // Verify refreshToken cookie attributes
      const cookies = await context.cookies();
      const refreshCookie = cookies.find((c) => c.name === 'refreshToken');
      expect(refreshCookie).toBeTruthy();
      expect(refreshCookie.httpOnly).toBe(true);
      expect(refreshCookie.sameSite).toBe('Lax');
      expect(refreshCookie.path).toBe('/api/auth');

      // 2. Reload Tab 1 -> remains logged in (restoreSession succeeds)
      await tab1.reload();
      await expect(tab1).toHaveURL(/\/dashboard/, { timeout: 15_000 });
      await expect(tab1.getByRole('heading', { name: /your rooms/i })).toBeVisible();

      // 3. Open Tab 2 in same context -> also authenticated on /dashboard
      const tab2 = await context.newPage();
      await tab2.goto('/dashboard');
      await expect(tab2).toHaveURL(/\/dashboard/, { timeout: 15_000 });
      await expect(tab2.getByRole('heading', { name: /your rooms/i })).toBeVisible();

      // 4. Logout in Tab 1 -> Tab 2 automatically logs out and redirects to /login
      await tab1.getByRole('button', { name: /log out/i }).click();
      await expect(tab1).toHaveURL(/\/login/, { timeout: 15_000 });
      await expect(tab2).toHaveURL(/\/login/, { timeout: 15_000 });
    } finally {
      await context.close();
    }
  });
});
