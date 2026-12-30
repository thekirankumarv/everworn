import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

const fits = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const worn = (page: Page, strip: string) =>
  page.getByRole('group', { name: strip }).locator('li[data-on=true] button').getAttribute('aria-label');

async function weather(page: Page, high: number, code = 0) {
  const cors = { 'access-control-allow-origin': '*' };
  const from = await page.evaluate(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10),
  );
  const time = Array.from({ length: 7 }, (_, n) =>
    new Date(Date.parse(from) + n * 86_400_000).toISOString().slice(0, 10),
  );
  const all = (v: number) => time.map(() => v);
  await page.route('https://geocoding-api.open-meteo.com/**', (r) =>
    r.fulfill({
      headers: cors,
      json: r.request().url().includes('Nowhere')
        ? {}
        : { results: [{ name: 'Bengaluru', latitude: 12.97, longitude: 77.59 }] },
    }),
  );
  await page.route('https://api.open-meteo.com/**', (r) =>
    r.fulfill({
      headers: cors,
      json: {
        daily: {
          time,
          weather_code: all(code),
          temperature_2m_max: all(high),
          temperature_2m_min: all(high - 8),
          precipitation_probability_max: all(0),
        },
      },
    }),
  );
}

test('mixes an outfit by swiping, locking and shuffling, then saves it', async ({ page }) => {
  await page.goto('/mix');
  const tops = page.getByRole('group', { name: 'Tops' });
  await expect(tops.locator('li')).toHaveCount(3);
  const first = await worn(page, 'Tops');
  await tops.locator('ul').evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
  await expect.poll(() => worn(page, 'Tops')).not.toBe(first);
  const kept = await worn(page, 'Tops');
  const trousers = await worn(page, 'Bottoms');
  await page.getByRole('button', { name: 'Keep these tops' }).click();
  await page.getByRole('button', { name: 'Add bag' }).click();
  await expect(page.getByRole('button', { name: /^Bags: Red structured handbag/ })).toBeVisible();
  await page.getByRole('button', { name: 'Shuffle' }).click();
  await expect.poll(() => worn(page, 'Bottoms')).not.toBe(trousers);
  await page.waitForTimeout(900);
  expect(await worn(page, 'Tops')).toBe(kept);
  await fits(page);
  await page.getByRole('button', { name: 'Save look' }).click();
  await expect(page.getByText('Saved to your looks.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Looks' }).getByRole('link', { name: 'Saved' }).click();
  await expect(page.getByLabel('Look name')).toHaveValue(`${kept} look`);
});

test('dresses in a single piece once there is a dress', async ({ page }) => {
  await page.goto('/piece?id=sample-cardigan');
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByRole('button', { name: 'Dresses' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Edit details' })).toBeVisible();
  await page.goto('/mix');
  await page.getByRole('button', { name: 'Dresses', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Dresses' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Tops' })).toHaveCount(0);
  await fits(page);
});

test('dresses for the forecast instead of the month', async ({ page }) => {
  await page.goto('/style');
  await weather(page, 33);
  await page.getByLabel('Your city').fill('Nowhere');
  await page.getByRole('button', { name: 'Use it' }).click();
  await expect(page.getByText('There’s no city called “Nowhere”')).toBeVisible();
  await page.getByLabel('Your city').fill('Bengaluru');
  await page.getByRole('button', { name: 'Use it' }).click();
  await expect(page.getByRole('button', { name: 'Today, 33°, clear' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'summer' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Swap .*(jacket|poncho)/ })).toHaveCount(0);
  await fits(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Today, 33°, clear' })).toBeVisible();
  await page.getByRole('button', { name: 'Change' }).click();
  await expect(page.getByLabel('Your city')).toBeVisible();
});

test('plans one day, fills the rest of the week and undoes it', async ({ page }) => {
  await page.goto('/style');
  const days = page.getByRole('group', { name: 'Day', exact: true }).getByRole('button');
  await expect(days).toHaveCount(7);
  await days.nth(2).click();
  await page
    .getByRole('button', { name: /^Plan for / })
    .first()
    .click();
  await expect(days.nth(2)).toHaveAccessibleName(/planned/);
  await page.getByRole('button', { name: /^Fill my week/ }).click();
  await expect(page.getByText('Planned 6 days.')).toBeVisible();
  await expect(days.nth(6)).toHaveAccessibleName(/planned/);
  await fits(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(days.nth(6)).not.toHaveAccessibleName(/planned/);
  await expect(days.nth(2)).toHaveAccessibleName(/planned/);
});

test('builds looks around one piece', async ({ page }) => {
  await page.goto('/piece?id=sample-heels');
  await page.getByRole('link', { name: 'Style it' }).click();
  await expect(page.getByRole('heading', { name: 'Looks with your Blue floral heels' })).toBeVisible();
  const looks = page.getByRole('main').getByRole('listitem');
  await expect(looks.first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Swap Blue floral heels' })).toHaveCount(await looks.count());
  await page.getByRole('button', { name: 'Use everything' }).click();
  await expect(page.getByRole('heading', { name: 'Where are you going?' })).toBeVisible();
});

test('goes back to the forecast after a season is picked by hand', async ({ page }) => {
  await page.goto('/style');
  await weather(page, 33);
  await page.getByLabel('Your city').fill('Bengaluru');
  await page.getByRole('button', { name: 'Use it' }).click();
  const summer = page.getByRole('button', { name: 'summer' });
  const winter = page.getByRole('button', { name: 'winter' });
  await expect(summer).toHaveAttribute('aria-pressed', 'true');
  await winter.click();
  await expect(winter).toHaveAttribute('aria-pressed', 'true');
  const days = page.getByRole('group', { name: 'Day', exact: true }).getByRole('button');
  await days.nth(3).click();
  await expect(summer).toHaveAttribute('aria-pressed', 'true');
  await days.nth(0).click();
  await expect(winter).toHaveAttribute('aria-pressed', 'true');
  await winter.click();
  await expect(summer).toHaveAttribute('aria-pressed', 'true');
});

test('plays the year back even when a piece has no picture', async ({ page }) => {
  await page.goto('/insights');
  await expect(page.getByRole('link', { name: /Your year in clothes/ })).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open('everworn');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const change = open.result.transaction('items', 'readwrite');
          const items = change.objectStore('items');
          const all = items.getAll();
          all.onsuccess = () => {
            const piece = { ...all.result[0] };
            delete piece.sample;
            items.put(piece);
          };
          change.oncomplete = () => done();
          change.onerror = () => fail(change.error);
        };
      }),
  );
  await page.goto('/year');
  await expect(page.getByText(/^You got dressed on/)).toBeVisible();
  const next = page.getByRole('button', { name: 'Next' });
  while (await next.isEnabled()) {
    await next.click();
    await page.waitForTimeout(120);
  }
  await expect(page.getByRole('img', { name: /^Summary card/ })).toBeVisible();
});

test('plays the year back and makes a picture to share', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await page.goto('/insights');
  await page.getByRole('link', { name: /Your year in clothes/ }).click();
  await expect(page.getByText(/^You got dressed on/)).toBeVisible();
  const next = page.getByRole('button', { name: 'Next' });
  while (await next.isEnabled()) {
    await next.click();
    await page.waitForTimeout(120);
  }
  await expect(page.getByRole('img', { name: /^Summary card/ })).toBeVisible();
  await fits(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share the picture' }).click();
  expect((await download).suggestedFilename()).toMatch(/^my-year-in-clothes-\d{4}\.png$/);
  await page.getByRole('link', { name: 'Close' }).click();
  await expect(page).toHaveURL('/insights');
});

test('keeps every fitting room control in reach on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/mix');
  await page.getByRole('button', { name: 'Casual' }).click();
  await expect(page.getByRole('button', { name: 'Casual' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Add extra' }).click();
  await page.getByRole('button', { name: 'Keep these shoes' }).click();
  await page.getByRole('button', { name: 'Shuffle' }).click();
  await expect(page.getByRole('button', { name: 'Wear today' })).toBeInViewport({ ratio: 1 });
  await fits(page);
});
