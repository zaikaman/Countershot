import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { DEFAULT_MEDIA_LIMITS } from '../../server/media/limits.js';
import { digest, readFixtures } from '../../server/store/fixtures.js';

type Display = Pick<BrowserContextOptions, 'viewport' | 'hasTouch' | 'isMobile' | 'userAgent' | 'reducedMotion'>;

export async function skipFirstTour(page: Page) {
  await page.getByRole('button', { name: 'Skip tour', exact: true }).click();
  await page.locator('.cs-tour').waitFor({ state: 'detached' });
}

// Call once per person. A second page in an existing context shares that person's session.
export async function freshVisitor(browser: Browser, origin: string, display: Display = {}) {
  const context = await browser.newContext({ ...display, storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/', origin).href);
    return { page, close: () => context.close() };
  } catch (error) {
    await context.close();
    throw error;
  }
}

export async function signIn(page: Page, username: string, password: string) {
  await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor({ state: 'detached' });
}

export async function switchRole(page: Page, role: 'Alex' | 'Jo') {
  await page.getByRole('button', { name: 'Switch to ' + role, exact: true }).first().click();
  await page.getByText(new RegExp('^(Simulating|Sample|Local test) ' + role + '$')).first().waitFor();
}

export type ClearedAlias = 'room-01' | 'room-02' | 'room-03' | 'seat-01' | 'seat-02';

// Return the verified bytes directly for setInputFiles. Never resolve a caller-supplied path.
export async function clearedUpload(alias: ClearedAlias) {
  const name = alias + '.mp4';
  // Account tests depend on AMI timing and must never upload the public visitor catalog.
  if (digest(readFileSync('fixtures/cleared/manifest.json')) !==
      'ebc1bbc091329495cc60b302d48a5a25bafbf208a46550bbab01a41185b5ba94')
    throw Error('Account fixture clearance changed');
  const meeting = await readFixtures('fixtures/cleared', DEFAULT_MEDIA_LIMITS);
  const file = meeting.files.find((item) => basename(item.privatePath) === name);
  if (!file) throw Error('Unknown cleared recording');
  const buffer = readFileSync(file.privatePath);
  if (digest(buffer) !== file.sha256) throw Error('Cleared recording changed');
  return { name, mimeType: 'video/mp4', buffer };
}
