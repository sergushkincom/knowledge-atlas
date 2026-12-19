import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

test('⌘K lists notes that need review and opens one from the keyboard', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-note-url="ready"]')).toBeAttached();

  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Needs review')).toBeVisible();
  await expect(dialog.getByText('↑↓ · ↵ · Esc')).toBeVisible();

  const options = dialog.getByRole('option');
  await expect(options.first()).toContainText('Untitled');
  await expect(options.first()).toContainText('33%');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByRole('combobox', { name: 'Search' })).toHaveAttribute(
    'aria-activedescendant',
    'command-option-0',
  );

  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(options.first()).toHaveAttribute('aria-selected', 'false');
  await expect(dialog.getByRole('combobox', { name: 'Search' })).toHaveAttribute(
    'aria-activedescendant',
    'command-option-1',
  );

  await page.keyboard.press('ArrowUp');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('ArrowDown');
  const secondLabel = (await options.nth(1).innerText()).split('\n')[0]?.trim() ?? '';
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('aside').getByRole('heading', { name: secondLabel })).toBeVisible();
});

test('typed search moves with arrows and Enter opens the highlighted hit', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-note-url="ready"]')).toBeAttached();

  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await dialog.getByRole('combobox', { name: 'Search' }).fill('design');

  const options = dialog.getByRole('option');
  await expect(options.nth(1)).toBeVisible();
  await expect(dialog.getByText('Needs review')).toHaveCount(0);
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');

  await dialog.getByRole('combobox', { name: 'Search' }).fill('Hiring sync');
  await expect(options.first()).toContainText('Hiring sync');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('aside').getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
});

test('Escape closes the palette', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-note-url="ready"]')).toBeAttached();

  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
