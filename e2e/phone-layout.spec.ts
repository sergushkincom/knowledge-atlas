import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('knowledge-atlas');
  });
});

async function expectNoHorizontalScroll(page: Page) {
  const box = await page.evaluate(() => ({
    root: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(box.root).toBeLessThanOrEqual(1);
  expect(box.body).toBeLessThanOrEqual(1);
}

function parseMarks(raw: string | null) {
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((item) => {
      const [id, x, y, topic] = item.split(':');
      return { id, x: Number(x), y: Number(y), topic: topic ?? '' };
    })
    .filter((item) => item.id && Number.isFinite(item.x) && Number.isFinite(item.y));
}

async function touchDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  // Headless Chrome's CDP touch path emits pointer events only. The graph drag
  // listens for touch events, which is what a finger produces, so send those.
  await page.evaluate(
    async ({ from, to }) => {
      const canvas = document.querySelector('#atlas-graph canvas');
      if (!(canvas instanceof HTMLCanvasElement)) {
        throw new Error('missing graph canvas');
      }
      const point = (name: string, x: number, y: number) => {
        canvas.dispatchEvent(
          new PointerEvent(name, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: x,
            clientY: y,
            button: 0,
            buttons: name === 'pointerup' ? 0 : 1,
            pressure: name === 'pointerup' ? 0 : 0.5,
            isPrimary: true,
          }),
        );
        const touch = new Touch({
          identifier: 1,
          target: canvas,
          clientX: x,
          clientY: y,
          pageX: x,
          pageY: y,
        });
        const touchName = name === 'pointerdown' ? 'touchstart' : name === 'pointerup' ? 'touchend' : 'touchmove';
        canvas.dispatchEvent(
          new TouchEvent(touchName, {
            bubbles: true,
            cancelable: true,
            touches: touchName === 'touchend' ? [] : [touch],
            changedTouches: [touch],
          }),
        );
      };
      point('pointerdown', from.x, from.y);
      const steps = 16;
      for (let step = 1; step <= steps; step += 1) {
        const x = from.x + ((to.x - from.x) * step) / steps;
        const y = from.y + ((to.y - from.y) * step) / steps;
        point('pointermove', x, y);
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      point('pointerup', to.x, to.y);
    },
    { from, to },
  );
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the graph is the first screen and the legend opens in a sheet', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#atlas-graph canvas')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Clusters' })).toHaveCount(0);
    await expect(page.getByText('Double-tap a cluster to open it. Tap a note, or drag it onto another topic.')).toBeVisible();
    await expect(page.getByText('Double-click a cluster to enter it.')).toBeHidden();
    await expectNoHorizontalScroll(page);

    await page.getByRole('button', { name: 'Legend', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Legend' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('list', { name: 'Clusters' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /^Meetings,/ })).toBeVisible();
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThan(120);
    expect(box!.width).toBeGreaterThan(340);
    await expectNoHorizontalScroll(page);

    await sheet.getByRole('button', { name: 'Close Legend' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Clusters' })).toHaveCount(0);
  });

  test('a low-confidence note opens in a bottom sheet, moves, and undoes', async ({ page }) => {
    await page.goto('/?note=hiring-sync');
    const peek = page.locator('aside');
    await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
    await expect(peek.getByText('A hiring meeting that is also interview-loop planning.')).toBeVisible();
    await expect(peek.getByText('46%')).toBeVisible();
    await expect(peek.getByRole('link', { name: 'Open in Notion' })).toBeVisible();

    const box = await peek.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(340);
    expect(box!.y).toBeGreaterThan(180);
    expect(box!.y + box!.height).toBeGreaterThan(700);
    await expectNoHorizontalScroll(page);

    await peek.getByRole('button', { name: 'Meetings', exact: true }).click();
    await peek.getByRole('button', { name: 'Interview prep', exact: true }).click();
    await expect(peek.getByText('Moved by you')).toBeVisible();
    await expect(peek.getByText('Locked by you')).toBeVisible();

    await page.locator('header').getByRole('button', { name: 'Undo' }).click();
    await expect(peek.getByText('A hiring meeting that is also interview-loop planning.')).toBeVisible();
    await expect(peek.getByRole('button', { name: 'Meetings', exact: true })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test('list and folder rows stay on screen', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'List' }).click();
    const row = page.getByRole('button', { name: /Hiring sync/ }).first();
    await expect(row).toBeVisible();
    const box = await row.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(391);
    await expectNoHorizontalScroll(page);

    await page.getByRole('tab', { name: 'Folder' }).click();
    await expect(page.getByRole('button', { name: /Meetings/ }).first()).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test('a finger can drag a note onto another topic and undo', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-graph-settled="true"]')).toBeVisible({ timeout: 20_000 });
    const graph = page.locator('#atlas-graph');
    const canvas = graph.locator('canvas');
    const canvasBox = await canvas.boundingBox();
    expect(canvasBox).not.toBeNull();
    if (!canvasBox) {
      return;
    }
    const notes = parseMarks(await graph.getAttribute('data-notes'));
    const hubs = parseMarks(await graph.getAttribute('data-hubs'));
    const margin = 28;
    const inside = (point: { x: number; y: number }) =>
      point.x >= margin &&
      point.y >= margin &&
      point.x <= canvasBox.width - margin &&
      point.y <= canvasBox.height - margin;
    const note = notes.find((item) => {
      if (!inside(item) || !item.topic) {
        return false;
      }
      return hubs.some((hub) => hub.id !== item.topic && inside(hub) && Math.hypot(hub.x - item.x, hub.y - item.y) > 80);
    });
    expect(note).toBeTruthy();
    if (!note) {
      return;
    }
    const hub = hubs.find(
      (item) => item.id !== note.topic && inside(item) && Math.hypot(item.x - note.x, item.y - note.y) > 80,
    );
    expect(hub).toBeTruthy();
    if (!hub) {
      return;
    }

    await touchDrag(
      page,
      { x: canvasBox.x + note.x, y: canvasBox.y + note.y },
      { x: canvasBox.x + hub.x, y: canvasBox.y + hub.y },
    );

    const peek = page.locator('aside');
    await expect(peek.getByText('Moved by you')).toBeVisible({ timeout: 8_000 });
    await page.locator('header').getByRole('button', { name: 'Undo' }).click();
    await expect(peek.getByText('Moved by you')).toHaveCount(0);
  });
});

test.describe('tablet', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test('the legend stays off the graph until opened', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#atlas-graph canvas')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Clusters' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Layers', exact: true })).toBeVisible();
    await expectNoHorizontalScroll(page);

    await page.getByRole('button', { name: 'Legend', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Legend' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Clusters' })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test('the peek is a side sheet', async ({ page }) => {
    await page.goto('/?note=hiring-sync');
    const peek = page.locator('aside');
    await expect(peek.getByRole('heading', { name: 'Hiring sync' })).toBeVisible();
    await expect(peek.getByText('A hiring meeting that is also interview-loop planning.')).toBeVisible();
    const box = await peek.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThan(280);
    expect(box!.y).toBeLessThan(80);
    expect(box!.height).toBeGreaterThan(700);
    expect(box!.width).toBeLessThanOrEqual(420);
    await expectNoHorizontalScroll(page);

    await page.getByRole('tab', { name: 'List' }).click();
    await expectNoHorizontalScroll(page);
    await page.getByRole('tab', { name: 'Folder' }).click();
    await expectNoHorizontalScroll(page);
  });
});
