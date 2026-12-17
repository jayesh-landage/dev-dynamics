import { expect, test } from '@playwright/test';

const uid = Date.now();

async function assertThemeColors(page, mode) {
  const isDark = mode === 'dark';
  if (isDark) {
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  } else {
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  }

  await expect(async () => {
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe(isDark ? 'rgb(9, 9, 11)' : 'rgb(250, 250, 250)');

    if (isDark) {
      const whiteBoxes = await page.evaluate(() => {
        const hits = [];
        for (const el of document.querySelectorAll('header, main, aside, section, div, button, input, select, textarea')) {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          if (style.backgroundColor === 'rgb(255, 255, 255)') {
            hits.push(`${el.tagName}.${el.className}`);
          }
        }
        return hits;
      });
      expect(whiteBoxes).toEqual([]);
    }
  }).toPass({ timeout: 3000 });
}

test.describe('Theme Smoke QA (Dark, Light, System)', () => {
  test('toggles Dark, Light, System (including OS change), persists on reload, and renders all pages/panels cleanly at 1280px and 390px', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (
          text.includes('status of 401 (Unauthorized)') ||
          text.includes('status of 404 (Not Found)')
        ) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    try {
      // 1. Public pages in Dark & Light
      await page.goto('/');
      await assertThemeColors(page, 'dark');

      // Cycle Dark -> Light
      await page.getByRole('button', { name: /theme: dark/i }).click();
      await assertThemeColors(page, 'light');

      // Reload in Light -> should stay Light without flash
      await page.reload();
      await assertThemeColors(page, 'light');

      // Cycle Light -> System (currently dark media)
      await page.getByRole('button', { name: /theme: light/i }).click();
      await expect(page.getByRole('button', { name: /theme: system/i })).toBeVisible();
      await assertThemeColors(page, 'dark');

      // Emulate OS theme change while app is open in System mode
      await page.emulateMedia({ colorScheme: 'light' });
      await assertThemeColors(page, 'light');
      await page.emulateMedia({ colorScheme: 'dark' });
      await assertThemeColors(page, 'dark');

      // Check Login, Register, NotFound in Dark & Light
      for (const route of ['/login', '/register', '/non-existent-route-qa']) {
        await page.goto(route);
        await assertThemeColors(page, 'dark');
        await page.evaluate(() => {
          localStorage.setItem(
            'devdynamics-app-theme',
            JSON.stringify({ state: { theme: 'light', resolvedTheme: 'light' }, version: 0 })
          );
        });
        await page.reload();
        await assertThemeColors(page, 'light');
        await page.evaluate(() => {
          localStorage.setItem(
            'devdynamics-app-theme',
            JSON.stringify({ state: { theme: 'dark', resolvedTheme: 'dark' }, version: 0 })
          );
        });
      }

      // 2. Register, Dashboard, Settings, Room in Dark and Light
      await page.goto('/register');
      await page.getByLabel(/full name/i).fill('Theme QA User');
      await page.getByLabel(/email/i).fill(`theme_qa_${uid}@e2e.test`);
      await page.getByRole('textbox', { name: /password/i }).fill('Password123');
      await page.getByRole('button', { name: /create account/i }).click();
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
      await assertThemeColors(page, 'dark');

      // Open Create Room modal in Dark, then create room
      await page.getByRole('button', { name: /create room/i }).first().click();
      await assertThemeColors(page, 'dark');
      await page.getByLabel(/room name/i).fill(`Theme QA Room ${uid}`);
      await page.getByRole('button', { name: /create room/i }).last().click();
      await expect(page).toHaveURL(/\/room\/[A-Za-z0-9_-]+/);

      // Wait for Monaco to mount
      await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 20_000 });
      await assertThemeColors(page, 'dark');

      // Check right sidebar tabs & bottom panel tabs in Dark
      const rightTablist = page.getByRole('tablist', { name: 'Room sidebar tabs' });
      for (const tabName of ['Chat', 'AI', 'History', 'Activity', 'Participants']) {
        await rightTablist.getByRole('tab', { name: tabName, exact: true }).click();
        await assertThemeColors(page, 'dark');
      }
      for (const bTab of ['Input', 'History', 'Debugger', 'Output']) {
        await page.getByRole('tab', { name: bTab, exact: true }).last().click();
        await assertThemeColors(page, 'dark');
      }

      // Open Command Palette & Shortcuts Modal in Dark
      await page.keyboard.press('Control+k');
      const paletteDialog = page.getByRole('dialog', { name: /command palette/i });
      await expect(paletteDialog).toBeVisible();
      await assertThemeColors(page, 'dark');
      await paletteDialog.click({ position: { x: 5, y: 5 } });
      await expect(paletteDialog).toBeHidden();

      // Switch to Light live in Room and verify Monaco & panels update
      await page.getByRole('button', { name: /theme: dark/i }).click();
      await assertThemeColors(page, 'light');

      // Check ProfileSettings in Light & Dark (cycle Light -> System -> Dark)
      await page.goto('/settings');
      await assertThemeColors(page, 'light');
      await page.getByRole('button', { name: /theme: light/i }).click();
      await page.getByRole('button', { name: /theme: system/i }).click();
      await assertThemeColors(page, 'dark');

      // 3. Responsive desktop & mobile width checks (1920, 1440, 1280, 1024, 768, 390)
      const widths = [
        { width: 1920, height: 1080 },
        { width: 1440, height: 900 },
        { width: 1280, height: 800 },
        { width: 1024, height: 768 },
        { width: 768, height: 1024 },
        { width: 390, height: 844 },
      ];
      for (const vp of widths) {
        await page.setViewportSize(vp);
        for (const route of ['/', '/dashboard']) {
          await page.goto(route);
          const overflowInfo = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
          }));
          expect(
            { route, width: vp.width, ...overflowInfo },
            `Horizontal overflow on ${route} at ${vp.width}px`
          ).toEqual({ route, width: vp.width, scrollWidth: overflowInfo.innerWidth, innerWidth: overflowInfo.innerWidth });

          // Verify navbar, main container, and footer align on the same left/right edges
          const edges = await page.evaluate(() => {
            const nav = document.querySelector('header > div')?.getBoundingClientRect();
            const main = document.querySelector('main section > div.max-w-7xl, main > div.max-w-7xl')?.getBoundingClientRect();
            const footer = document.querySelector('footer > div')?.getBoundingClientRect();
            return {
              navLeft: Math.round(nav?.left || 0),
              mainLeft: Math.round(main?.left || 0),
              footerLeft: Math.round(footer?.left || 0),
              navRight: Math.round(nav?.right || 0),
              mainRight: Math.round(main?.right || 0),
              footerRight: Math.round(footer?.right || 0),
            };
          });
          expect(Math.abs(edges.navLeft - edges.footerLeft)).toBeLessThanOrEqual(2);
          expect(Math.abs(edges.navRight - edges.footerRight)).toBeLessThanOrEqual(2);
          expect(Math.abs(edges.navLeft - edges.mainLeft)).toBeLessThanOrEqual(2);
        }
      }

      // 4. Dashboard card star & menu buttons do not navigate into room
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/dashboard');
      const favBtn = page.getByRole('button', { name: /add to favorites/i }).first();
      await expect(favBtn).toBeVisible();
      await favBtn.click();
      await expect(page).toHaveURL(/\/dashboard/);

      // 5. Mobile hamburger menu: open, Escape closes, route change closes
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/');
      const menuBtn = page.getByRole('button', { name: /open navigation menu/i });
      await menuBtn.click();
      await expect(page.locator('#mobile-nav-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#mobile-nav-menu')).toBeHidden();
      await page.getByRole('button', { name: /open navigation menu/i }).click();
      await page.locator('#mobile-nav-menu').getByRole('link', { name: /dashboard/i }).click();
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(page.locator('#mobile-nav-menu')).toBeHidden();

      await assertThemeColors(page, 'dark');
      await page.getByRole('button', { name: /theme: dark/i }).click();
      await assertThemeColors(page, 'light');

      expect(consoleErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
