import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

test('the peek shows confidence, cluster chips, and undo after a chip move', async ({ page }) => {
  await page.goto('/?note=hiring-sync');
  const peek = page.locator('aside');
  await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
  await expect(peek.getByLabel('AI confidence: Uncertain, 46%')).toBeVisible();
  await expect(peek.getByText('46%')).toBeVisible();
  await expect(peek.getByRole('group', { name: 'Move to another cluster' })).toBeVisible();
  await expect(peek.getByRole('button', { name: 'Move to Interview prep' })).toBeVisible();
  await expect(peek.getByRole('button', { name: 'Move to Meetings' })).toHaveCount(0);

  await peek.getByRole('button', { name: 'Move to Interview prep' }).click();
  await expect(peek.getByRole('button', { name: 'Interview prep', exact: true })).toBeVisible();
  await expect(peek.getByText('Moved by you')).toBeVisible();
  await expect(peek.getByLabel('AI confidence: High, 100%')).toBeVisible();
  await expect(page.getByText("Moved ‘Hiring sync’ to Interview prep")).toBeVisible();

  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' }).click();
  await expect(peek.getByRole('button', { name: 'Meetings', exact: true })).toBeVisible();
  await expect(peek.getByLabel('AI confidence: Uncertain, 46%')).toBeVisible();
  await expect(peek.getByText('A hiring meeting that is also interview-loop planning.')).toBeVisible();
});

test('a high-confidence note is labeled High', async ({ page }) => {
  await page.goto('/?note=atlas-kickoff');
  const peek = page.locator('aside');
  await expect(peek.getByRole('heading', { name: 'Atlas kickoff' })).toBeVisible();
  await expect(peek.getByLabel(/AI confidence: High,/)).toBeVisible();
  await expect(peek.getByRole('button', { name: 'Move to Meetings' })).toHaveCount(0);
});

test.describe('phone peek', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('chips wrap, move a note, and undo from the toast', async ({ page }) => {
    await page.goto('/?note=hiring-sync');
    const peek = page.locator('aside');
    await expect(peek.getByLabel('AI confidence: Uncertain, 46%')).toBeVisible();
    const chips = peek.getByRole('group', { name: 'Move to another cluster' });
    await chips.scrollIntoViewIfNeeded();
    await expect(chips).toBeVisible();
    const box = await chips.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(390);

    await peek.getByRole('button', { name: 'Move to Design work' }).click();
    await expect(peek.getByText('Moved by you')).toBeVisible();
    await expect(page.getByText("Moved ‘Hiring sync’ to Design work")).toBeVisible();
    await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' }).click();
    await expect(peek.getByRole('button', { name: 'Meetings', exact: true })).toBeVisible();
    await expect(peek.getByLabel('AI confidence: Uncertain, 46%')).toBeVisible();
  });
});
