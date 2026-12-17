# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: theme-smoke.spec.js >> Theme Smoke QA (Dark, Light, System) >> toggles Dark, Light, System (including OS change), persists on reload, and renders all pages/panels cleanly at 1280px and 390px
- Location: e2e\theme-smoke.spec.js:35:3

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: false
Received: true
```

# Test source

```ts
  68  |       await page.reload();
  69  |       await assertThemeColors(page, 'light');
  70  | 
  71  |       // Cycle Light -> System (currently dark media)
  72  |       await page.getByRole('button', { name: /theme: light/i }).click();
  73  |       await expect(page.getByRole('button', { name: /theme: system/i })).toBeVisible();
  74  |       await assertThemeColors(page, 'dark');
  75  | 
  76  |       // Emulate OS theme change while app is open in System mode
  77  |       await page.emulateMedia({ colorScheme: 'light' });
  78  |       await assertThemeColors(page, 'light');
  79  |       await page.emulateMedia({ colorScheme: 'dark' });
  80  |       await assertThemeColors(page, 'dark');
  81  | 
  82  |       // Check Login, Register, NotFound in Dark & Light
  83  |       for (const route of ['/login', '/register', '/non-existent-route-qa']) {
  84  |         await page.goto(route);
  85  |         await assertThemeColors(page, 'dark');
  86  |         await page.evaluate(() => {
  87  |           localStorage.setItem(
  88  |             'devdynamics-app-theme',
  89  |             JSON.stringify({ state: { theme: 'light', resolvedTheme: 'light' }, version: 0 })
  90  |           );
  91  |         });
  92  |         await page.reload();
  93  |         await assertThemeColors(page, 'light');
  94  |         await page.evaluate(() => {
  95  |           localStorage.setItem(
  96  |             'devdynamics-app-theme',
  97  |             JSON.stringify({ state: { theme: 'dark', resolvedTheme: 'dark' }, version: 0 })
  98  |           );
  99  |         });
  100 |       }
  101 | 
  102 |       // 2. Register, Dashboard, Settings, Room in Dark and Light
  103 |       await page.goto('/register');
  104 |       await page.getByLabel(/full name/i).fill('Theme QA User');
  105 |       await page.getByLabel(/email/i).fill(`theme_qa_${uid}@e2e.test`);
  106 |       await page.getByRole('textbox', { name: /password/i }).fill('Password123');
  107 |       await page.getByRole('button', { name: /create account/i }).click();
  108 |       await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  109 |       await assertThemeColors(page, 'dark');
  110 | 
  111 |       // Open Create Room modal in Dark, then create room
  112 |       await page.getByRole('button', { name: /create room/i }).first().click();
  113 |       await assertThemeColors(page, 'dark');
  114 |       await page.getByLabel(/room name/i).fill(`Theme QA Room ${uid}`);
  115 |       await page.getByRole('button', { name: /create room/i }).last().click();
  116 |       await expect(page).toHaveURL(/\/room\/[A-Za-z0-9_-]+/);
  117 | 
  118 |       // Wait for Monaco to mount
  119 |       await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 20_000 });
  120 |       await assertThemeColors(page, 'dark');
  121 | 
  122 |       // Check right sidebar tabs & bottom panel tabs in Dark
  123 |       const rightTablist = page.getByRole('tablist', { name: 'Room sidebar tabs' });
  124 |       for (const tabName of ['Chat', 'AI', 'History', 'Activity', 'Participants']) {
  125 |         await rightTablist.getByRole('tab', { name: tabName, exact: true }).click();
  126 |         await assertThemeColors(page, 'dark');
  127 |       }
  128 |       for (const bTab of ['Input', 'History', 'Debugger', 'Output']) {
  129 |         await page.getByRole('tab', { name: bTab, exact: true }).last().click();
  130 |         await assertThemeColors(page, 'dark');
  131 |       }
  132 | 
  133 |       // Open Command Palette & Shortcuts Modal in Dark
  134 |       await page.keyboard.press('Control+k');
  135 |       const paletteDialog = page.getByRole('dialog', { name: /command palette/i });
  136 |       await expect(paletteDialog).toBeVisible();
  137 |       await assertThemeColors(page, 'dark');
  138 |       await paletteDialog.click({ position: { x: 5, y: 5 } });
  139 |       await expect(paletteDialog).toBeHidden();
  140 | 
  141 |       // Switch to Light live in Room and verify Monaco & panels update
  142 |       await page.getByRole('button', { name: /theme: dark/i }).click();
  143 |       await assertThemeColors(page, 'light');
  144 | 
  145 |       // Check ProfileSettings in Light & Dark (cycle Light -> System -> Dark)
  146 |       await page.goto('/settings');
  147 |       await assertThemeColors(page, 'light');
  148 |       await page.getByRole('button', { name: /theme: light/i }).click();
  149 |       await page.getByRole('button', { name: /theme: system/i }).click();
  150 |       await assertThemeColors(page, 'dark');
  151 | 
  152 |       // 3. Responsive desktop & mobile width checks (1920, 1440, 1280, 1024, 768, 390)
  153 |       const widths = [
  154 |         { width: 1920, height: 1080 },
  155 |         { width: 1440, height: 900 },
  156 |         { width: 1280, height: 800 },
  157 |         { width: 1024, height: 768 },
  158 |         { width: 768, height: 1024 },
  159 |         { width: 390, height: 844 },
  160 |       ];
  161 |       for (const vp of widths) {
  162 |         await page.setViewportSize(vp);
  163 |         for (const route of ['/', '/dashboard']) {
  164 |           await page.goto(route);
  165 |           const overflow = await page.evaluate(
  166 |             () => document.documentElement.scrollWidth > window.innerWidth
  167 |           );
> 168 |           expect(overflow).toBe(false);
      |                            ^ Error: expect(received).toBe(expected) // Object.is equality
  169 | 
  170 |           // Verify navbar, main container, and footer align on the same left/right edges
  171 |           const edges = await page.evaluate(() => {
  172 |             const nav = document.querySelector('header > div')?.getBoundingClientRect();
  173 |             const main = document.querySelector('main section > div.max-w-7xl, main > div.max-w-7xl')?.getBoundingClientRect();
  174 |             const footer = document.querySelector('footer > div')?.getBoundingClientRect();
  175 |             return {
  176 |               navLeft: Math.round(nav?.left || 0),
  177 |               mainLeft: Math.round(main?.left || 0),
  178 |               footerLeft: Math.round(footer?.left || 0),
  179 |               navRight: Math.round(nav?.right || 0),
  180 |               mainRight: Math.round(main?.right || 0),
  181 |               footerRight: Math.round(footer?.right || 0),
  182 |             };
  183 |           });
  184 |           expect(Math.abs(edges.navLeft - edges.footerLeft)).toBeLessThanOrEqual(2);
  185 |           expect(Math.abs(edges.navRight - edges.footerRight)).toBeLessThanOrEqual(2);
  186 |           expect(Math.abs(edges.navLeft - edges.mainLeft)).toBeLessThanOrEqual(2);
  187 |         }
  188 |       }
  189 | 
  190 |       // 4. Dashboard card star & menu buttons do not navigate into room
  191 |       await page.setViewportSize({ width: 1440, height: 900 });
  192 |       await page.goto('/dashboard');
  193 |       const favBtn = page.getByRole('button', { name: /add to favorites/i }).first();
  194 |       await expect(favBtn).toBeVisible();
  195 |       await favBtn.click();
  196 |       await expect(page).toHaveURL(/\/dashboard/);
  197 | 
  198 |       // 5. Mobile hamburger menu: open, Escape closes, route change closes
  199 |       await page.setViewportSize({ width: 390, height: 844 });
  200 |       await page.goto('/');
  201 |       const menuBtn = page.getByRole('button', { name: /open navigation menu/i });
  202 |       await menuBtn.click();
  203 |       await expect(page.locator('#mobile-nav-menu')).toBeVisible();
  204 |       await page.keyboard.press('Escape');
  205 |       await expect(page.locator('#mobile-nav-menu')).toBeHidden();
  206 |       await page.getByRole('button', { name: /open navigation menu/i }).click();
  207 |       await page.locator('#mobile-nav-menu').getByRole('link', { name: /dashboard/i }).click();
  208 |       await expect(page).toHaveURL(/\/dashboard/);
  209 |       await expect(page.locator('#mobile-nav-menu')).toBeHidden();
  210 | 
  211 |       await assertThemeColors(page, 'dark');
  212 |       await page.getByRole('button', { name: /theme: dark/i }).click();
  213 |       await assertThemeColors(page, 'light');
  214 | 
  215 |       expect(consoleErrors).toEqual([]);
  216 |     } finally {
  217 |       await context.close();
  218 |     }
  219 |   });
  220 | });
  221 | 
```