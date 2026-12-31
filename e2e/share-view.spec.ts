import { expect, test } from '@playwright/test';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('Share copies a link that opens the same map in another browser', async ({ page, browser }) => {
  await page.goto('/');
  await expect(page.locator('[data-note-url="ready"]')).toBeAttached();
  await page.getByRole('switch', { name: 'Similarity' }).click();
  await page.getByRole('switch', { name: 'Links' }).click();
  const slider = page.getByRole('slider');
  await slider.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  const at = await slider.getAttribute('aria-valuetext');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText('Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guest = await other.newPage();
  await guest.goto(link);
  await expect(guest.getByRole('switch', { name: 'Similarity' })).toBeChecked();
  await expect(guest.getByRole('switch', { name: 'Links' })).not.toBeChecked();
  await expect(guest.getByRole('slider')).toHaveAttribute('aria-valuetext', at ?? '');
  await expect(guest).not.toHaveURL(/shown=|layers=/);
  await other.close();
});

test('a shared cluster and a shared list open directly', async ({ page }) => {
  await page.goto('/?layers=topics.links&topic=topic-german');
  await expect(page.getByRole('button', { name: 'All notes' })).toBeVisible();
  await expect(page).not.toHaveURL(/topic=/);
  await page.goto('/?view=list&note=hiring-sync');
  await expect(page.getByRole('tab', { name: 'List' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('aside').getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
});

test('a topic that does not exist opens the whole map', async ({ page }) => {
  await page.goto('/?topic=topic-nope&shown=99999');
  await expect(page.locator('[data-note-url="ready"]')).toBeAttached();
  await expect(page.getByRole('heading', { name: 'Notes', exact: true })).toBeVisible();
  await expect(page.getByText('120 of 120')).toBeVisible();
});
