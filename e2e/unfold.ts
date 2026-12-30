import type { Page } from '@playwright/test';

/** Opens a folded section in Settings, unless it is open already. */
export async function unfold(page: Page, title: string) {
  const part = page.locator('details').filter({ has: page.locator('summary', { hasText: title }) }).last();
  if (!(await part.evaluate((d: HTMLDetailsElement) => d.open))) await part.locator('summary').first().click();
  return part;
}
