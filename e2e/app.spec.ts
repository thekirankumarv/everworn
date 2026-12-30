import { expect, test, type Page } from '@playwright/test';
import { unfold } from './unfold';

const errors: string[] = [];

test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

const fits = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

async function favourite(page: Page, name: string) {
  const heart = page.getByRole('button', { name: `Favourite ${name}` });
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
}

test('browses the rail and opens a piece', async ({ page }) => {
  await page.goto('/');
  const rail = page.getByLabel(/Clothes rail/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rust canvas trousers', { timeout: 10_000 });
  await rail.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dotted chambray shirt');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/piece\?id=sample-shirt1/);
  await expect(page.getByRole('heading', { name: 'Dotted chambray shirt', level: 1 })).toBeVisible();
  await fits(page);
});

test('flicks the rail with a drag', async ({ page }) => {
  await page.goto('/');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Rust canvas trousers', { timeout: 10_000 });
  await page.waitForTimeout(600);
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.7, height * 0.5);
  await page.mouse.down();
  await page.mouse.move(width * 0.2, height * 0.5, { steps: 8 });
  await page.mouse.up();
  await expect(title).not.toHaveText('Rust canvas trousers');
  await expect(page).toHaveURL('/');
});

test('searches, filters and remembers favourites', async ({ page }) => {
  await page.goto('/');
  const cards = page.getByRole('button', { name: /^Favourite / });
  await expect(cards).toHaveCount(13);
  await page.getByPlaceholder(/Search by name/).fill('blue wedding');
  await expect(cards).toHaveCount(2);
  await favourite(page, 'Blue floral heels');
  await page.reload();
  await page.getByRole('button', { name: 'Favourites', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Favourite Blue floral heels' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await fits(page);
});

test('cuts out a real photo and hangs it in the wardrobe', async ({ page }) => {
  await page.goto('/add');
  await page.setInputFiles('input[type=file]', 'e2e/fixtures/jeans-on-carpet.jpg');
  await expect(page.getByRole('heading', { name: 'Tidy it up' })).toBeVisible({
    timeout: process.env.LIVE ? 100_000 : 30_000,
  });
  await page.getByRole('button', { name: 'Looks good' }).click();
  const save = page.getByRole('button', { name: 'Hang it in my wardrobe' });
  await expect(save).toBeDisabled();
  await page.getByText('Fill this in with your own AI app').click();
  await page
    .getByLabel('Paste the reply')
    .fill(
      'Here you go {"name":"Washed jeans","category":"bottom","kind":"jeans","fabric":"denim","occasions":["casual"],"seasons":["summer"]}',
    );
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Washed jeans');
  await fits(page);
  await save.click();
  await expect(page.getByRole('heading', { name: 'Washed jeans', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Washed jeans', level: 1 })).toBeVisible();
});

test('explains a file that is not a picture', async ({ page }) => {
  await page.goto('/add');
  await page.setInputFiles('input[type=file]', {
    name: 'broken.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('nope'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'can’t open that photo' })).toBeVisible();
});

test('styles an occasion, swaps a piece and logs the wear', async ({ page }) => {
  await page.goto('/style');
  await page.getByLabel('Describe the occasion').fill('rainy dinner');
  await expect(page.getByRole('button', { name: 'monsoon' })).toHaveAttribute('aria-pressed', 'true');
  const first = page.getByRole('listitem').first();
  await first.getByRole('button', { name: /^Swap .*(trousers|jeans)/ }).click();
  await first.locator('button:has(img)[aria-label]:not([aria-label^="Swap"])').first().click();
  await first.getByRole('button', { name: 'Wear this today' }).click();
  await expect(first.getByRole('button', { name: 'Marked as worn today' })).toBeVisible();
  await page.getByRole('button', { name: 'wedding' }).click();
  await expect(page.getByRole('heading', { name: 'No full look for this yet' })).toBeVisible();
  await fits(page);
});

test('plans a trip and keeps the packing ticks', async ({ page }) => {
  await page.goto('/trips');
  await page.getByPlaceholder('Where to?').fill('Coorg');
  await page.getByRole('button', { name: 'Plan my packing' }).click();
  await expect(page.getByRole('heading', { name: 'Coorg' })).toBeVisible();
  await page.getByLabel('Packing list').getByRole('button').first().click();
  await expect(page.getByText(/^1 of \d+ packed$/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^1 of \d+ packed$/)).toBeVisible();
  await fits(page);
});

test('moves a piece to the bin and puts it back', async ({ page }) => {
  await page.goto('/piece?id=sample-boots');
  await page.getByRole('button', { name: 'Move to bin' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button', { name: /^Favourite / })).toHaveCount(12);
  await page.goto('/settings');
  await unfold(page, 'Bin');
  await page.getByRole('button', { name: 'Put back' }).click();
  await expect(page.getByText('The bin is empty')).toBeVisible();
});

test('restores a saved backup in a fresh browser', async ({ page, browser }) => {
  await page.goto('/');
  await favourite(page, 'Black T-shirt');
  await page.goto('/settings');
  await unfold(page, 'Backup');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const path = await (await download).path();
  const other = await (await browser.newContext()).newPage();
  await other.goto('/settings');
  await unfold(other, 'Backup');
  await other.setInputFiles('input[type=file]', path);
  await expect(other.getByText('13 pieces restored.')).toBeVisible();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Favourite Black T-shirt' })).toHaveAttribute('aria-pressed', 'true');
});

test('works offline once opened', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto('/piece?id=sample-jacket');
  await expect(page.getByRole('heading', { name: 'Rust bomber jacket', level: 1 })).toBeVisible();
  await page.goto('/style');
  await expect(page.getByRole('button', { name: 'Wear this today' }).first()).toBeVisible();
});

test('morphs the card picture into the product page', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { morphed: string[] };
    w.morphed = [];
    const start = Document.prototype.startViewTransition;
    Document.prototype.startViewTransition = function (...args) {
      const transition = start.apply(this, args);
      void transition.ready.then(
        () =>
          document.getAnimations().forEach((a) => {
            const name = (a.effect as KeyframeEffect).pseudoElement;
            if (name) w.morphed.push(name);
          }),
        () => {},
      );
      return transition;
    };
  });
  await page.goto('/');
  const card = page.locator('a[href="/piece?id=sample-shirt1"]');
  await card.scrollIntoViewIfNeeded();
  await expect
    .poll(() => card.locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0))
    .toBe(true);
  await card.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { morphed: string[] }).morphed))
    .toContain('::view-transition-group(piece-sample-shirt1)');
  const pieces = await page.evaluate(() =>
    (window as unknown as { morphed: string[] }).morphed.filter((n) => n.includes('piece-')),
  );
  expect(pieces.filter((n) => !n.includes('sample-shirt1'))).toEqual([]);
});

test('offers a coffee link in Settings', async ({ page }) => {
  await page.goto('/settings');
  await unfold(page, 'Support Everworn');
  const coffee = page.getByRole('link', { name: 'Buy me a coffee' });
  await expect(coffee).toHaveAttribute('href', 'https://buymeacoffee.com/thekirankumarv');
  await expect(coffee).toHaveAttribute('target', '_blank');
});

test('replaces a changed sample picture after one refresh', async ({ page }) => {
  await page.goto('/piece?id=sample-cardigan');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const old = await caches.open('everworn-old');
    await old.put('/samples/cardigan.webp', new Response('old picture'));
  });
  const served = page.waitForResponse((r) => r.url().includes('/samples/cardigan.webp'));
  await page.reload();
  expect((await (await served).body()).length).toBeGreaterThan(100_000);
});

test('shows the logo and serves every icon', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Everworn', exact: true }).locator('svg')).toBeVisible();
  const { icons } = await (await request.get('/manifest.webmanifest')).json();
  const linked = await page.locator('link[rel*="icon"]').evaluateAll((all) => all.map((l) => l.getAttribute('href')!));
  for (const url of ['/favicon.ico', ...linked, ...icons.map((i: { src: string }) => i.src)]) {
    const res = await request.get(url);
    expect(res.status(), url).toBe(200);
    expect(res.headers()['content-type'], url).toContain('image/');
  }
});
