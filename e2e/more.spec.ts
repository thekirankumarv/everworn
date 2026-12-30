import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { FakeGoogle } from '../src/test/google';
import { unfold } from './unfold';

// WebKit sends a page's requests through its service worker, where stand-in replies don't apply.
test.use({ serviceWorkers: 'block' });

const errors: string[] = [];
const watch = (page: Page) => page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
test.beforeEach(({ page }) => {
  errors.length = 0;
  watch(page);
});
test.afterEach(() => expect(errors).toEqual([]));

const fits = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** A separate browser signed in to the stand-in Google account. */
async function device(browser: Browser, options: BrowserContextOptions, google: FakeGoogle) {
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  const line = { off: false, known: false };
  const who = () => ({ sub: google.sub, email: google.email, name: google.name, picture: google.picture });
  await context.route('**/api/auth/status', (r) =>
    r.fulfill({ json: { available: true, ...(line.known && { known: who() }) } }),
  );
  await context.route('https://lh3.googleusercontent.com/**', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#b4233c"/></svg>',
    }),
  );
  await context.route('**/api/auth/token', (r) =>
    r.fulfill(
      google.revoked ? { status: 401, json: {} } : { json: { accessToken: 'drive-token', expiresIn: 3600, ...who() } },
    ),
  );
  await context.route('https://www.googleapis.com/**', async (r) => {
    if (line.off) return r.abort();
    const q = r.request();
    if (q.method() === 'OPTIONS')
      return r.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    const a = google.handle(q.method(), q.url(), await q.allHeaders(), q.postDataBuffer() ?? Buffer.alloc(0));
    await r.fulfill({
      status: a.status,
      body: a.body,
      contentType: a.type,
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  const page = await context.newPage();
  watch(page);
  // Requests answered by a stand-in ignore setOffline, so they are cut off here as well.
  const offline = async (off: boolean) => {
    line.off = off;
    await context.setOffline(off);
  };
  return { page, context, offline, line };
}
const synced = async (page: Page) => {
  await expect(page.locator('summary', { hasText: 'Connected as Asha' })).toBeVisible();
  await unfold(page, 'Google Drive');
  await expect(page.getByText(/^Last synced at/)).toBeVisible();
};

test('saves a look, plans it and records the wear', async ({ page }) => {
  await page.goto('/style');
  await page.getByRole('button', { name: 'Save look' }).first().click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true }).first()).toBeDisabled();
  await page.getByRole('navigation', { name: 'Looks' }).getByRole('link', { name: 'Saved' }).click();
  await page.getByLabel('Look name').fill('Friday dinner');
  await page.getByLabel('Look name').blur();
  await page.getByRole('button', { name: 'Plan a day' }).click();
  await page.getByRole('button', { name: 'Add to calendar' }).click();
  await expect(page.getByText('Added to your calendar.')).toBeVisible();
  await fits(page);
  await page.getByRole('navigation', { name: 'Looks' }).getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByText(/^Planned:/)).toBeVisible();
  await page.getByRole('button', { name: 'I wore this' }).click();
  await expect(page.getByText(/^You wore/)).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: 'Friday dinner' }).click();
  await expect(page.getByText(/^Planned:/)).toBeVisible();
  await fits(page);
  await page.reload();
  await page.getByRole('navigation', { name: 'Looks' }).getByRole('link', { name: 'Saved' }).click();
  await expect(page.getByLabel('Look name')).toHaveValue('Friday dinner');
});

test('uses a reply pasted from an AI app for looks and packing', async ({ page }) => {
  await page.goto('/style');
  await page.getByText('Style me with AI').click();
  const reply = page.getByLabel('Paste the reply');
  await reply.fill('no idea');
  await expect(page.getByText('That reply has no complete look')).toBeVisible();
  await reply.fill('{"looks":[{"pieces":[2,3],"why":"Relaxed and warm."}]}');
  await expect(page.getByText('Relaxed and warm.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await fits(page);
  await page.goto('/trips');
  await page.getByPlaceholder('Where to?').fill('Coorg');
  await page.getByText('Plan it with AI').click();
  await page
    .getByLabel('Paste the reply')
    .fill('{"days":[{"day":1,"occasion":"travel","pieces":[2,3]}],"extras":["Umbrella"]}');
  await expect(page.getByRole('heading', { name: 'Coorg' })).toBeVisible();
  await page.getByRole('button', { name: 'Umbrella' }).click();
  await expect(page.getByText('1 of 3 packed')).toBeVisible();
});

test('keeps two devices the same, even after working offline', async ({ browser }, info) => {
  test.setTimeout(90_000);
  const google = new FakeGoogle();
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = info.project.use;
  const options = { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL: info.project.use.baseURL };
  const a = await device(browser, options, google);
  await a.page.goto('/add');
  await a.page.setInputFiles('input[type=file]', 'e2e/fixtures/jeans-on-carpet.jpg');
  await a.page.getByRole('button', { name: 'Looks good' }).click({ timeout: 30_000 });
  await a.page.getByRole('button', { name: 'Save it now, name it later' }).click();
  await expect(a.page.getByText('Needs a name and tags')).toBeVisible();
  await a.page.goto('/settings?drive=ok');
  await synced(a.page);
  await expect(a.page).toHaveURL('/settings');
  await fits(a.page);
  expect(google.wardrobe().items).toHaveLength(1);
  expect(google.find('photo')).toHaveLength(2);

  const b = await device(browser, options, google);
  await b.page.goto('/settings?drive=ok');
  await synced(b.page);
  await b.page.goto('/');
  const cards = b.page.getByRole('button', { name: /^Favourite / });
  await expect(cards).toHaveCount(1);
  await b.page.locator('a[href^="/piece"]').filter({ hasText: 'New piece' }).click();
  await b.page.getByRole('button', { name: 'Name it and tag it' }).click();
  await b.page.getByRole('button', { name: 'Bottoms' }).click();
  await b.page.getByLabel('Name', { exact: true }).fill('Washed jeans');
  await b.page.getByRole('button', { name: 'Save changes' }).click();
  await expect(b.page.getByRole('heading', { name: 'Washed jeans', level: 1 })).toBeVisible();
  await expect.poll(() => google.wardrobe().items[0].name, { timeout: 8000 }).toBe('Washed jeans');

  await a.page.goto('/');
  await expect(a.page.getByRole('button', { name: 'Favourite Washed jeans' })).toBeVisible();
  await a.offline(true);
  await a.page.getByRole('button', { name: 'Favourite Washed jeans' }).click();
  await a.page.waitForTimeout(2800);
  expect(google.wardrobe().items[0].favourite).toBe(false);
  await a.offline(false);
  await expect.poll(() => google.wardrobe().items[0].favourite, { timeout: 8000 }).toBe(true);
  await a.context.close();
  await b.context.close();
});

test('never copies one person’s wardrobe to another account by itself', async ({ browser }, info) => {
  const google = new FakeGoogle();
  const { page, context } = await device(browser, { baseURL: info.project.use.baseURL }, google);
  await page.goto('/settings?drive=ok');
  await synced(page);
  const files = google.files.length;
  Object.assign(google, { sub: 'person-2', email: 'other@example.com' });
  await page.goto('/settings?drive=ok');
  await expect(page.getByText('Nothing has been copied.')).toBeVisible();
  expect(google.files).toHaveLength(files);
  google.sub = 'person-1';
  google.revoked = true;
  await page.goto('/settings');
  await expect(page.getByText('Google ended your sign-in.')).toBeVisible();
  const again = page.getByRole('link', { name: 'Continue as Asha' });
  await expect(again).toHaveAttribute('href', '/api/auth/start?return=%2Fsettings');
  await page.goto('/style');
  await expect(page.getByRole('complementary', { name: 'Google sign-in' })).toBeVisible();
  await fits(page);
  await expect(again).toHaveAttribute('href', '/api/auth/start?return=%2Fstyle');
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(again).toBeHidden();
  await context.close();
});

test('irons a photo only after a choice, and keeps the original', async ({ page }) => {
  await page.goto('/settings');
  await page.evaluate(() => {
    localStorage.setItem('everworn.geminiKey', 'k'.repeat(30));
  });
  let paid = 0;
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    if (!r.request().url().endsWith('/interactions')) return r.fulfill({ status: 500, json: {} });
    paid++;
    const { readFile } = await import('node:fs/promises');
    await r.fulfill({
      json: {
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'image',
                mime_type: 'image/jpeg',
                data: (await readFile('e2e/fixtures/jeans-on-carpet.jpg')).toString('base64'),
              },
            ],
          },
        ],
      },
    });
  });
  await page.reload();
  await unfold(page, 'AI assistant');
  await unfold(page, 'key ends in kkkk');
  await page.getByRole('checkbox', { name: /Ironed photos/ }).check();
  await page.goto('/add');
  await page.setInputFiles('input[type=file]', 'e2e/fixtures/jeans-on-carpet.jpg');
  await page.getByRole('button', { name: 'Looks good' }).click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Iron it with AI (beta)' })).toBeVisible();
  expect(paid).toBe(0);
  await page.getByRole('button', { name: 'Iron it with AI (beta)' }).click();
  await page.getByRole('button', { name: 'Use the ironed one' }).click();
  await page.getByRole('button', { name: 'Looks good' }).click({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Name it and tag it' })).toBeVisible();
  expect(paid).toBe(1);
  await fits(page);
});

test('removes the samples and deletes everything', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Favourite / })).toHaveCount(13);
  await page.goto('/settings');
  await unfold(page, 'Sample pieces');
  await page.getByRole('button', { name: 'Remove the samples' }).click();
  await expect(page.getByRole('heading', { name: 'Sample pieces' })).toBeHidden();
  await unfold(page, 'Delete everything');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByRole('button', { name: 'Yes, delete everything' }).click();
  await expect(page.getByText('Everything is deleted.')).toBeVisible();
  await page.goto('/');
  await page.waitForTimeout(600);
  await expect(page.getByRole('button', { name: /^Favourite / })).toHaveCount(0);
  await page.screenshot({ path: `test-results/empty-${test.info().project.name}.png` });
});

test('still shows the pieces when the 3D view cannot load', async ({ page }) => {
  await page.route('**/_next/static/chunks/*.js', async (r) => {
    const res = await r.fetch();
    return (await res.body()).length > 600_000 ? r.abort() : r.fulfill({ response: res });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Favourite / })).toHaveCount(13);
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.goto('/piece?id=sample-jacket');
  await expect(page.getByRole('img', { name: 'Rust bomber jacket' })).toBeVisible();
});

test('shows who is signed in, and finds the sign-in again after site data is cleared', async ({ browser }, info) => {
  const { page, context, line } = await device(browser, { baseURL: info.project.use.baseURL }, new FakeGoogle());
  await page.goto('/settings?drive=ok');
  await synced(page);
  await expect(page.getByText('Asha Rao')).toBeVisible();
  const picture = page.getByRole('link', { name: 'Settings' }).locator('img');
  await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  line.known = true;
  await page.evaluate(() => localStorage.clear());
  await page.goto('/settings');
  await synced(page);
  await page.getByRole('button', { name: 'Disconnect Drive' }).click();
  await page.goto('/settings');
  await unfold(page, 'Google Drive');
  await expect(page.getByRole('link', { name: 'Connect Google Drive' })).toBeVisible();
  await context.close();
});

test('connects an AI, shows it while folded, and uses it', async ({ page }) => {
  const asked: { key?: string; model: string }[] = [];
  await page.route('https://openrouter.ai/**', async (r) => {
    const q = r.request();
    if (q.method() === 'OPTIONS')
      return r.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      });
    const key = (await q.allHeaders()).authorization;
    asked.push({ key, model: q.postDataJSON().model });
    const good = key === `Bearer good-${'k'.repeat(20)}`;
    await r.fulfill({
      status: good ? 200 : 401,
      headers: { 'access-control-allow-origin': '*' },
      json: good ? { choices: [{ message: { content: '{"looks":[]}' } }] } : { error: {} },
    });
  });
  await page.goto('/settings');
  const section = page.locator('summary', { hasText: 'AI assistant' });
  await expect(section).toContainText('Not connected');
  await expect(page.getByLabel('OpenRouter key')).toBeHidden();
  await unfold(page, 'AI assistant');
  await unfold(page, 'One key for hundreds');
  await page.getByLabel('OpenRouter key').fill(`bad-${'k'.repeat(20)}`);
  await page.getByRole('button', { name: 'Connect OpenRouter' }).click();
  await expect(page.getByText('OpenRouter didn’t accept your key.')).toBeVisible();
  await page.getByLabel('OpenRouter key').fill(`good-${'k'.repeat(20)}`);
  await page.getByRole('button', { name: 'Connect OpenRouter' }).click();
  await expect(section).toContainText('OpenRouter connected');
  await expect(page.locator('details[name=assistant]').first()).toContainText('In use');
  await fits(page);
  await unfold(page, 'key ends in kkkk');
  await page.getByRole('combobox').selectOption('google/gemma-4-31b-it:free');

  await page.goto('/settings');
  await expect(section).toContainText('OpenRouter connected');
  await page.goto('/style');
  await page.getByRole('button', { name: /AI/ }).first().click();
  await expect.poll(() => asked.at(-1)?.model).toBe('google/gemma-4-31b-it:free');
  await page.goto('/settings');
  await unfold(page, 'AI assistant');
  await unfold(page, 'key ends in kkkk');
  await page.getByRole('button', { name: 'Disconnect OpenRouter' }).click();
  await expect(section).toContainText('Not connected');
});

test('names a new photo with the connected AI', async ({ page }) => {
  await page.goto('/settings');
  await page.evaluate(() => localStorage.setItem('everworn.geminiKey', 'k'.repeat(30)));
  const sent: { mimeType: string; data: string }[] = [];
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const q = r.request();
    if (q.method() === 'OPTIONS')
      return r.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      });
    sent.push(q.postDataJSON().contents[0].parts[1].inlineData);
    await r.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        candidates: [
          { content: { parts: [{ text: '{"name":"Faded blue jeans","category":"bottom","kind":"jeans"}' }] } },
        ],
      },
    });
  });
  await page.goto('/add');
  await page.setInputFiles('input[type=file]', 'e2e/fixtures/jeans-on-carpet.jpg');
  await page.getByRole('button', { name: 'Looks good' }).click({ timeout: 30_000 });
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Faded blue jeans');
  expect(sent).toHaveLength(1);
  expect(sent[0].mimeType).toBe('image/jpeg');
  const picture = Buffer.from(sent[0].data, 'base64');
  expect(picture.subarray(0, 2).toString('hex')).toBe('ffd8');
  // A cut-out has clear corners, which must arrive white rather than black.
  const corner = await page.evaluate(async (url) => {
    const image = await createImageBitmap(await (await fetch(url)).blob());
    const g = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext(
      '2d',
    )!;
    g.drawImage(image, 0, 0);
    return [...g.getImageData(1, 1, 1, 1).data];
  }, `data:image/jpeg;base64,${sent[0].data}`);
  expect(Math.min(...corner)).toBeGreaterThan(245);
});
