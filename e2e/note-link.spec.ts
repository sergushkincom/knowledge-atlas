import { expect, test } from '@playwright/test';

test.use({
  permissions: ['clipboard-read', 'clipboard-write'],
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

test('a note link opens the peek, and copy link shares that note', async ({ page }) => {
  await page.goto('/?note=hiring-sync');

  const peek = page.locator('aside');
  await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
  await expect(page).toHaveURL(/note=hiring-sync/);

  await page.reload();
  await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();

  await peek.getByRole('button', { name: 'Copy link' }).click();
  await expect(peek.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(copied).searchParams.get('note')).toBe('note-hiring-sync');
  await expect(peek.getByRole('button', { name: 'Copy link' })).toBeVisible();

  await peek.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('aside')).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]note=/);

  await page.getByRole('tab', { name: 'List' }).click();
  await page.getByRole('button', { name: /Hiring sync/ }).click();
  await expect(page).toHaveURL(/note=note-hiring-sync/);
  await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();

  await page.reload();
  await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
  await expect(page).toHaveURL(/note=note-hiring-sync/);

  await page.keyboard.press('Escape');
  await expect(page.locator('aside')).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]note=/);
});

test('an unknown note id leaves the peek closed', async ({ page }) => {
  await page.goto('/?note=note-not-a-real-note');
  await expect(page.locator('[data-note-url="ready"]')).toBeAttached();
  await expect(page.locator('aside')).toHaveCount(0);
  await expect(page).toHaveURL(/note=note-not-a-real-note/);
});
