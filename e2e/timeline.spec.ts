import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

test('the timeline reveals notes by date and grows the clusters', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });

  const timeline = page.getByTestId('atlas-timeline');
  await expect(timeline).toBeVisible();
  await expect(timeline).toHaveAttribute('data-visible-count', '120');
  await expect(page.getByTestId('cluster-note-count')).toHaveAttribute('data-count', '120');

  const slider = page.getByRole('slider', { name: 'Knowledge base timeline' });
  await slider.focus();
  await page.keyboard.press('Home');
  await expect(timeline).toHaveAttribute('data-visible-count', '0');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-timeline-count', '0');
  await expect(page.getByTestId('cluster-note-count')).toHaveAttribute('data-count', '0');

  await page.keyboard.press('ArrowRight');
  await expect(timeline).toHaveAttribute('data-visible-count', '1');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-timeline-count', '1');

  await page.getByRole('button', { name: 'Play timeline' }).click();
  await expect(timeline).toHaveAttribute('data-playing', 'true');
  await expect.poll(async () => Number(await timeline.getAttribute('data-visible-count'))).toBeGreaterThan(1);

  await page.getByRole('button', { name: 'Pause timeline' }).click();
  await expect(timeline).toHaveAttribute('data-playing', 'false');

  await slider.focus();
  await page.keyboard.press('End');
  await expect(timeline).toHaveAttribute('data-visible-count', '120');
  await expect(page.getByTestId('cluster-note-count')).toHaveAttribute('data-count', '120');
});
