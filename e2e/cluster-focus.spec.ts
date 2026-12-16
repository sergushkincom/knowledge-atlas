import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

function zoomOf(page: Page) {
  return page.locator('#atlas-graph').getAttribute('data-zoom').then((value) => Number(value));
}

async function openAtlas(page: Page) {
  await page.goto('/');
  await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(0);
}

test('enter a cluster from the keyboard and leave it', async ({ page }) => {
  await openAtlas(page);
  const graph = page.locator('#atlas-graph');
  const before = await zoomOf(page);
  const meetings = page.getByRole('button', { name: /^Meetings,/ });

  await meetings.focus();
  await page.keyboard.press('Enter');

  const crumb = page.getByRole('navigation', { name: 'Cluster' });
  await expect(crumb).toBeVisible();
  await expect(crumb.getByRole('button', { name: 'All notes' })).toBeVisible();
  await expect(crumb.getByText('Meetings')).toBeVisible();
  await expect(graph).toHaveAttribute('data-focused-topic', 'topic-meetings');
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(before + 0.15);

  const focusedZoom = await zoomOf(page);
  await page.keyboard.press('Escape');
  await expect(crumb).toHaveCount(0);
  await expect(graph).toHaveAttribute('data-focused-topic', '');
  await expect.poll(() => zoomOf(page)).toBeLessThan(focusedZoom - 0.1);

  await meetings.focus();
  await page.keyboard.press('Enter');
  await expect(crumb).toBeVisible();
  await crumb.getByRole('button', { name: 'All notes' }).click();
  await expect(crumb).toHaveCount(0);
  await expect(graph).toHaveAttribute('data-focused-topic', '');
});

test('double-click a cluster membrane to enter it', async ({ page }) => {
  await openAtlas(page);
  const graph = page.locator('#atlas-graph');
  const canvas = graph.locator('canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (!box) {
    return;
  }
  const hubs = (await graph.getAttribute('data-hubs')) ?? '';
  const notes = (await graph.getAttribute('data-notes')) ?? '';
  const zoom = Number(await graph.getAttribute('data-zoom')) || 1;
  const points = (raw: string) =>
    raw
      .split(',')
      .map((item) => {
        const [id, x, y, topic] = item.split(':');
        return { id, x: Number(x), y: Number(y), topic: topic ?? '' };
      })
      .filter((item) => item.id && Number.isFinite(item.x) && Number.isFinite(item.y));
  const hubList = points(hubs);
  const noteList = points(notes);
  const legend = await page.getByRole('list', { name: 'Clusters' }).boundingBox();
  const overview = await page.getByTestId('atlas-minimap').boundingBox();
  // Just outside the outermost note, still inside the membrane's padding.
  const clear = 12 * zoom;

  const spot = hubList
    .flatMap((hub) => {
      const members = [hub, ...noteList.filter((note) => note.topic === hub.id)];
      const cx = members.reduce((sum, item) => sum + item.x, 0) / members.length;
      const cy = members.reduce((sum, item) => sum + item.y, 0) / members.length;
      const far = members.reduce((best, item) => {
        const distance = Math.hypot(item.x - cx, item.y - cy);
        return !best || distance > best.distance ? { item, distance } : best;
      }, null as { item: (typeof members)[number]; distance: number } | null);
      if (!far || far.distance < 1) {
        return [];
      }
      const ux = (far.item.x - cx) / far.distance;
      const uy = (far.item.y - cy) / far.distance;
      return [10, 14, 18].map((graphStep) => ({
        id: hub.id,
        x: far.item.x + ux * graphStep * zoom,
        y: far.item.y + uy * graphStep * zoom,
      }));
    })
    .find((item) => {
      const clearOfNodes = [...hubList, ...noteList].every(
        (node) => Math.hypot(node.x - item.x, node.y - item.y) > clear,
      );
      const inside =
        item.x >= 8 && item.y >= 8 && item.x <= box.width - 8 && item.y <= box.height - 8;
      const onLegend =
        legend !== null &&
        item.x >= legend.x - box.x &&
        item.x <= legend.x - box.x + legend.width &&
        item.y >= legend.y - box.y &&
        item.y <= legend.y - box.y + legend.height;
      const onOverview =
        overview !== null &&
        item.x >= overview.x - box.x &&
        item.x <= overview.x - box.x + overview.width &&
        item.y >= overview.y - box.y &&
        item.y <= overview.y - box.y + overview.height;
      return clearOfNodes && inside && !onLegend && !onOverview;
    });

  expect(spot).toBeTruthy();
  if (!spot) {
    return;
  }

  await page.mouse.dblclick(box.x + spot.x, box.y + spot.y);
  await expect(graph).toHaveAttribute('data-focused-topic', spot.id);
  await expect(page.getByRole('navigation', { name: 'Cluster' })).toBeVisible();
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the legend opens a cluster without widening the page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Legend', exact: true }).click();
    await page.getByRole('button', { name: /^Meetings,/ }).click();

    const crumb = page.getByRole('navigation', { name: 'Cluster' });
    await expect(crumb).toBeVisible();
    await expect(crumb.getByText('Meetings')).toBeVisible();
    await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', 'topic-meetings');
    await expect(page.getByRole('dialog', { name: 'Legend' })).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.keyboard.press('Escape');
    await expect(crumb).toHaveCount(0);
  });
});
