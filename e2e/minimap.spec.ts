import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

function zoomOf(page: Page) {
  return page.locator('#atlas-graph').getAttribute('data-zoom').then((value) => Number(value));
}

function centerOf(page: Page) {
  return page.locator('#atlas-graph').getAttribute('data-center').then((value) => {
    const [x, y] = (value ?? '').split(',').map(Number);
    return { x, y };
  });
}

function frameOf(page: Page) {
  return page.getByTestId('atlas-minimap').getAttribute('data-frame').then((value) => {
    const [x, y, width, height] = (value ?? '').split(',').map(Number);
    return { x, y, width, height };
  });
}

async function openAtlas(page: Page) {
  await page.goto('/');
  await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(0);
  await expect.poll(() => frameOf(page).then((frame) => frame.width)).toBeGreaterThan(8);
}

test('the frame follows zoom and a drag, and a cluster click focuses it', async ({ page }) => {
  await openAtlas(page);
  const overview = page.getByTestId('atlas-minimap');
  await expect(overview).toBeVisible();
  const before = await frameOf(page);
  const beforeZoom = await zoomOf(page);

  await page.getByRole('button', { name: /^Meetings,/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', 'topic-meetings');
  await expect.poll(() => frameOf(page).then((frame) => frame.width)).toBeLessThan(before.width - 4);

  await page.keyboard.press('Escape');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', '');
  await expect.poll(() => frameOf(page).then((frame) => frame.width)).toBeGreaterThan(before.width - 8);
  await expect.poll(() => zoomOf(page)).toBeLessThan(beforeZoom + 0.35);

  const fitted = await frameOf(page);
  const origin = await centerOf(page);
  const canvas = overview.locator('canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (!box) {
    return;
  }
  const left = Math.max(fitted.x, 12);
  const top = Math.max(fitted.y, 12);
  const right = Math.min(fitted.x + fitted.width, box.width - 12);
  const bottom = Math.min(fitted.y + fitted.height, box.height - 12);
  const from = {
    x: box.x + (left + right) / 2,
    y: box.y + (top + bottom) / 2,
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 48, from.y + 28, { steps: 12 });
  await page.mouse.up();

  await expect.poll(() => centerOf(page).then((center) => Math.hypot(center.x - origin.x, center.y - origin.y))).toBeGreaterThan(8);
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', '');
  const panned = await frameOf(page);
  expect(Math.hypot(panned.x - fitted.x, panned.y - fitted.y)).toBeGreaterThan(4);

  const clusters = ((await overview.getAttribute('data-clusters')) ?? '')
    .split(',')
    .map((item) => {
      const [id, x, y] = item.split(':');
      return { id, x: Number(x), y: Number(y) };
    })
    .filter((item) => item.id && Number.isFinite(item.x) && Number.isFinite(item.y));
  const target = clusters.find((item) => item.id !== '');
  expect(target).toBeTruthy();
  if (!target) {
    return;
  }
  await page.mouse.click(box.x + target.x, box.y + target.y);
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', target.id);
  await expect(page.getByRole('navigation', { name: 'Cluster' })).toBeVisible();
});

test('a drag on the overview wins over a camera move that is still running', async ({ page }) => {
  await openAtlas(page);
  await page.getByRole('button', { name: /^Meetings,/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', 'topic-meetings');
  await page.waitForTimeout(900);

  const box = await page.getByTestId('atlas-minimap').locator('canvas').boundingBox();
  expect(box).not.toBeNull();
  if (!box) {
    return;
  }
  // The return to the full map starts here and takes about half a second.
  await page.keyboard.press('Escape');
  await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', '');
  const frame = await frameOf(page);
  const from = { x: box.x + frame.x + frame.width / 2, y: box.y + frame.y + frame.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 24, { steps: 3 });
  await page.mouse.up();

  await page.waitForTimeout(100);
  const dropped = await centerOf(page);
  await page.waitForTimeout(900);
  const rested = await centerOf(page);
  expect(Math.hypot(rested.x - dropped.x, rested.y - dropped.y)).toBeLessThan(1);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a cluster click still moves the frame', async ({ page }) => {
    await openAtlas(page);
    const before = await frameOf(page);
    const overview = page.getByTestId('atlas-minimap');
    const canvas = overview.locator('canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) {
      return;
    }
    const clusters = ((await overview.getAttribute('data-clusters')) ?? '')
      .split(',')
      .map((item) => {
        const [id, x, y] = item.split(':');
        return { id, x: Number(x), y: Number(y) };
      })
      .filter((item) => item.id && Number.isFinite(item.x));
    const target = clusters[0];
    expect(target).toBeTruthy();
    if (!target) {
      return;
    }
    await page.mouse.click(box.x + target.x, box.y + target.y);
    await expect(page.locator('#atlas-graph')).toHaveAttribute('data-focused-topic', target.id);
    await expect.poll(() => frameOf(page).then((frame) => frame.width), { timeout: 800 }).toBeLessThan(before.width - 4);
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the overview is not on the graph', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('atlas-minimap')).toBeHidden();
  });
});

test.describe('tablet', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('the overview stays available', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('atlas-minimap')).toBeVisible();
  });
});
