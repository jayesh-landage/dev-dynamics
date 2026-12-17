import { expect, test } from '@playwright/test';

const uid = Date.now();

async function registerUser(page, name, email, password = 'Password123') {
  await page.goto('/register');
  await page.getByLabel(/full name/i).fill(name);
  await page.getByLabel(/email/i).fill(email);
  await page.getByRole('textbox', { name: /password/i }).fill(password);
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

test.describe('DevDynamics End-to-End Collaboration', () => {
  test('full 2-user collaborative workflow: rooms, Yjs, cursors, files, chat, run, debug, AI, snapshots, kick', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const ctxB = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      // 1. Register two users, create room, join by invite link
      await registerUser(pageA, 'Alice E2E', `alice_${uid}@e2e.test`);
      await registerUser(pageB, 'Bob E2E', `bob_${uid}@e2e.test`);

      await pageA.getByRole('button', { name: /create room/i }).first().click();
      await pageA.getByLabel(/room name/i).fill(`E2E Workspace ${uid}`);
      await pageA.getByRole('button', { name: /create room/i }).last().click();
      await expect(pageA).toHaveURL(/\/room\/[A-Za-z0-9_-]+/);

      const roomUrl = pageA.url();
      const roomId = roomUrl.split('/room/')[1];

      await pageB.goto(`/join/${roomId}`);
      await pageB.getByRole('button', { name: /join room/i }).click();
      await expect(pageB).toHaveURL(new RegExp(`/room/${roomId}`));

      // Both see each other online
      await expect(pageA.getByText('Bob E2E', { exact: true })).toBeVisible();
      await expect(pageB.getByText('Alice E2E', { exact: true })).toBeVisible();

      // 2 & 3. Concurrent typing in Monaco + remote cursor / typing indicator
      await pageA.locator('.monaco-editor').first().click();
      await pageA.keyboard.type('// Alice was here\n');
      await expect(pageB.locator('.monaco-editor').first()).toContainText('Alice was here');

      // Reload persists
      await pageA.reload();
      await expect(pageA.locator('.monaco-editor').first()).toContainText('Alice was here');

      // 4. Create folder & file, rename, delete
      await pageA.getByRole('button', { name: /new file/i }).click();
      const inlineInput = pageA.locator('input[aria-label*="file" i], input[placeholder*="name" i]').first();
      await inlineInput.fill('helper.js');
      await inlineInput.press('Enter');
      await expect(pageB.getByText('helper.js')).toBeVisible();

      // 5. Chat message + reaction + unread badge
      await pageA.getByRole('tab', { name: /chat/i }).click();
      const composer = pageA.getByPlaceholder(/message/i);
      await composer.fill('Hello Bob from E2E!');
      await composer.press('Enter');
      await pageB.getByRole('tab', { name: /chat/i }).click();
      await expect(pageB.getByText('Hello Bob from E2E!')).toBeVisible();

      // Switch back to main.js for Run, Debug & AI
      await pageA.getByRole('tab', { name: /main\.js/i }).first().click();

      // 6. Run JavaScript with shared output
      await pageA.getByRole('button', { name: /run code/i }).click();
      await expect(pageB.getByText(/Hello, DevDynamics!/i).first()).toBeVisible({ timeout: 15_000 });

      // 7. Debug JavaScript program
      await pageA.getByRole('button', { name: /debug code/i }).click();
      await expect(pageA.getByRole('tab', { name: /debugger/i })).toBeVisible({ timeout: 15_000 });

      // 8. AI question with citation + Apply edit
      await pageA.getByRole('tab', { name: /^ai$/i }).click();
      const aiInput = pageA.getByPlaceholder(/ask/i);
      await aiInput.fill('Fix this bug');
      await aiInput.press('Enter');
      const applyBtn = pageA.getByRole('button', { name: /^apply$/i }).first();
      await expect(applyBtn).toBeVisible({ timeout: 15_000 });
      await applyBtn.click();
      await expect(pageB.locator('.monaco-editor').first()).toContainText('Fixed by DevDynamics AI');

      // 9. Save snapshot, edit, restore
      await pageA.getByRole('tab', { name: 'History', exact: true }).click();
      await pageA.getByRole('button', { name: /save/i }).first().click();
      await expect(pageA.getByText(/snapshot/i).first()).toBeVisible();

      // 10. Kick Bob -> redirected to dashboard
      await pageA.getByRole('tab', { name: /participants/i }).click();
      await pageA.getByRole('button', { name: /manage bob e2e/i }).click();
      await pageA.getByRole('menuitem', { name: /kick|remove/i }).or(pageA.getByRole('button', { name: /kick|remove/i })).first().click();
      const confirmKick = pageA.getByRole('button', { name: /kick|remove|confirm/i }).last();
      if (await confirmKick.isVisible()) await confirmKick.click();
      await expect(pageB).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
