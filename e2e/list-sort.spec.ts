import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

async function chooseSort(page: Page, label: string) {
  await page.getByRole('button', { name: 'Sort notes' }).click();
  await page.getByRole('menuitemradio', { name: label }).click();
  await expect(page.getByRole('button', { name: 'Sort notes' })).toContainText(label);
}

function listTitles(page: Page) {
  return page.locator('[data-collection-view="list"] ul > li > button').evaluateAll((buttons) =>
    buttons.map((button) => button.textContent?.replace(/\s+/g, ' ').trim() ?? ''),
  );
}

test('list and folder can sort by date, name, or doubtful first', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'List' }).click();

  const sort = page.getByRole('button', { name: 'Sort notes' });
  await expect(sort).toBeVisible();
  await expect(sort).toContainText('Date');

  const byDate = await listTitles(page);
  expect(byDate[0]).toContain('Untitled');
  expect(byDate[0]).not.toContain('#1 Tell me about yourself');

  await chooseSort(page, 'Name');
  const byName = await listTitles(page);
  expect(byName[0]).toContain('#1 Tell me about yourself');

  await chooseSort(page, 'Doubtful first');
  const byDoubt = await listTitles(page);
  expect(byDoubt[0]).toContain('Untitled');
  const compensation = byDoubt.findIndex((title) => title.includes('Compensation notes'));
  const hiring = byDoubt.findIndex((title) => title.includes('Hiring sync'));
  expect(compensation).toBeGreaterThanOrEqual(0);
  expect(hiring).toBeGreaterThan(compensation);

  await page.getByRole('tab', { name: 'Folder' }).click();
  await expect(page.getByRole('button', { name: 'Sort notes' })).toContainText('Doubtful first');
  const meetings = page
    .locator('[data-collection-view="folder"] > div > ul > li')
    .filter({ has: page.getByRole('button', { name: /Meetings/ }) })
    .first();
  const meetingNotes = meetings.locator('ul > li > button');
  await expect(meetingNotes.first()).toContainText('Brainstorm: graph view');

  await chooseSort(page, 'Name');
  await expect(meetingNotes.first()).toContainText('All-hands notes');
});
