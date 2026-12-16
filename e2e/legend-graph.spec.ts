import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

function noteCount(page: Page) {
  return page.getByTestId('cluster-note-count');
}

async function openAtlas(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Clusters' })).toBeVisible();
  await expect(noteCount(page)).toHaveAttribute('data-count', '120');
}

test('the legend and the graph share a cluster', async ({ page }) => {
  await openAtlas(page);
  const notes = noteCount(page);
  const meetings = page.getByRole('button', { name: /^Meetings,/ });

  await meetings.hover();
  await expect(meetings).toHaveAttribute('aria-current', 'true');
  await expect(notes).toHaveAttribute('data-topic', 'topic-meetings');
  await expect(notes).toHaveAttribute('data-count', '28');
  await expect(notes).toContainText(/28\s*notes in Meetings/);
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-active-topic', 'topic-meetings');

  await meetings.focus();
  await page.keyboard.press('ArrowDown');
  const ones = page.getByRole('button', { name: /^1:1s,/ });
  await expect(ones).toBeFocused();
  await expect(ones).toHaveAttribute('aria-current', 'true');
  await expect(notes).toHaveAttribute('data-topic', 'topic-one-on-ones');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-active-topic', 'topic-one-on-ones');

  await page.keyboard.press('Tab');
  await expect(notes).toHaveAttribute('data-count', '120');
  await expect(notes).toHaveAttribute('data-topic', '');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-active-topic', '');

  await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });
  const graph = page.locator('#atlas-graph');
  const hubs = (await graph.getAttribute('data-hubs')) ?? '';
  const canvas = graph.locator('canvas');
  const canvasBox = await canvas.boundingBox();
  const legendBox = await page.getByRole('list', { name: 'Clusters' }).boundingBox();
  const overviewBox = await page.getByTestId('atlas-minimap').boundingBox();
  expect(canvasBox).not.toBeNull();
  if (!canvasBox) {
    return;
  }

  const spot = hubs
    .split(',')
    .map((item) => {
      const [id, x, y] = item.split(':');
      return { id, x: Number(x), y: Number(y) };
    })
    .filter((item) => item.id && Number.isFinite(item.x) && Number.isFinite(item.y))
    .map((item) => ({ ...item, left: canvasBox.x + item.x, top: canvasBox.y + item.y }))
    .find((item) => {
      const inside =
        item.left >= canvasBox.x + 8 &&
        item.left <= canvasBox.x + canvasBox.width - 8 &&
        item.top >= canvasBox.y + 8 &&
        item.top <= canvasBox.y + canvasBox.height - 8;
      const onLegend =
        legendBox !== null &&
        item.left >= legendBox.x &&
        item.left <= legendBox.x + legendBox.width &&
        item.top >= legendBox.y &&
        item.top <= legendBox.y + legendBox.height;
      const onOverview =
        overviewBox !== null &&
        item.left >= overviewBox.x &&
        item.left <= overviewBox.x + overviewBox.width &&
        item.top >= overviewBox.y &&
        item.top <= overviewBox.y + overviewBox.height;
      return inside && !onLegend && !onOverview;
    });
  expect(spot).toBeTruthy();
  if (!spot) {
    return;
  }

  await page.mouse.move(spot.left, spot.top);
  const row = page.locator(`[data-topic-id="${spot.id}"]`);
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(notes).toHaveAttribute('data-topic', spot.id);
  await expect(graph).toHaveAttribute('data-active-topic', spot.id);

  await page.getByRole('button', { name: 'Share' }).hover();
  await expect(notes).toHaveAttribute('data-count', '120');
  await expect(row).not.toHaveAttribute('aria-current', 'true');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the count lands on the cluster total without rolling', async ({ page }) => {
    await openAtlas(page);
    await page.getByRole('button', { name: /^Meetings,/ }).focus();
    const notes = noteCount(page);
    await expect(notes).toHaveAttribute('data-count', '28');
    await expect(notes).toContainText(/28\s*notes in Meetings/);
    await expect(page.locator('.digit-reel')).toHaveCount(0);
  });
});
