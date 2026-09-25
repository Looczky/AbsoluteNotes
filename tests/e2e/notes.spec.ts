import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('writes, previews, searches, exports, and restores a note', async ({ page, isMobile }) => {
  await page.goto('/');
  await page.getByLabel('Workspace password').fill('test-only-long-password');
  await page.getByRole('button', { name: 'Open my notes' }).click();
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const title = `Test note ${Date.now()}`;
  await page.getByLabel('Note title').fill(title);
  await page
    .getByLabel('Note content')
    .fill(
      '## Small ideas\n\n- [ ] Write a note\n- [x] Keep it private\n\nŻółw 🐢\n\n<script>alert("bad")</script>\n![external](https://example.com/tracker.png)',
    );
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Small ideas' })).toBeVisible();
  await expect(page.locator('article img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Note content')).toHaveValue(/Żółw/);
  await expect(page.getByText('Everything is synced', { exact: true })).toBeAttached();
  await page.reload();
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(page.getByLabel('Note content')).toHaveValue(/Żółw/);
  await page.getByRole('button', { name: 'Note actions' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Markdown' }).click();
  expect((await download).suggestedFilename()).toContain('.md');
  await page.getByRole('button', { name: 'Note actions' }).click();
  await page.getByRole('button', { name: 'Move to trash' }).click();
  await expect(page.getByText('This note is in the trash.')).toBeVisible();
  await page.getByRole('button', { name: 'Restore note', exact: true }).click();
  if (isMobile) await page.getByRole('button', { name: 'Back to notes' }).click();
  await page.getByLabel('Search notes').fill(title);
  await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible();
});

test('reopens offline and synchronizes an offline edit after reconnect', async ({
  page,
  context,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByLabel('Workspace password').fill('test-only-long-password');
  await page.getByRole('button', { name: 'Open my notes' }).click();
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const title = `Offline ${Date.now()}`;
  await page.getByLabel('Note title').fill(title);
  await page.getByLabel('Note content').fill('Before going offline');
  await expect(page.getByText('Everything is synced', { exact: true })).toBeAttached();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await page.getByLabel('Note content').fill('An idea written without a connection');
  await expect(
    page
      .getByRole('region', { name: 'Note editor' })
      .getByText('Saved on this device', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(page.getByLabel('Note content')).toHaveValue('An idea written without a connection');
  await context.setOffline(false);
  if (isMobile) await page.getByRole('button', { name: 'Back to notes' }).click();
  await page.getByTitle('Sync now', { exact: true }).click();
  await expect(page.getByText('Everything is synced', { exact: true })).toBeVisible();
  const second = await context.browser()!.newContext();
  const secondPage = await second.newPage();
  await secondPage.goto('http://127.0.0.1:4174');
  await secondPage.getByLabel('Workspace password').fill('test-only-long-password');
  await secondPage.getByRole('button', { name: 'Open my notes' }).click();
  await secondPage.getByRole('button', { name: new RegExp(title) }).click();
  await expect(secondPage.getByLabel('Note content')).toHaveValue(
    'An idea written without a connection',
  );
  await second.close();
});

test('renames notebooks and imports an exported archive as separate copies', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByLabel('Workspace password').fill('test-only-long-password');
  await page.getByRole('button', { name: 'Open my notes' }).click();
  if (isMobile) await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Add notebook', exact: true }).click();
  const book = `Notebook ${Date.now()}`;
  const renamed = `${book} renamed`;
  await page.getByLabel('Notebook name', { exact: true }).fill(book);
  await page.getByRole('button', { name: 'Create notebook', exact: true }).click();
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  const title = `Archive round trip ${Date.now()}`;
  await page.getByLabel('Note title').fill(title);
  await page.getByLabel('Note content').fill('Preserve this text and its notebook. Żółw 🐢');
  await expect(page.getByText('Everything is synced', { exact: true })).toBeAttached();
  if (isMobile) {
    await page.getByRole('button', { name: 'Back to notes' }).click();
    await page.getByRole('button', { name: 'Open navigation' }).click();
  }
  await page.getByRole('button', { name: 'Settings & backups', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings & backups' });
  const rename = dialog.getByLabel(`Rename notebook ${book}`, { exact: true });
  await rename.fill(renamed);
  await rename.press('Enter');
  await expect(dialog.getByText('Notebook updated.', { exact: true })).toBeVisible();
  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloading;
  const path = await download.path();
  expect(path).not.toBeNull();
  const archive = JSON.parse(await readFile(path!, 'utf8')) as {
    entities: { kind: string; title: string; body?: string }[];
  };
  expect(archive.entities.some((entity) => entity.title === renamed)).toBe(true);
  expect(archive.entities.find((entity) => entity.title === title)?.body).toContain('Żółw 🐢');
  await dialog.locator('input[type=file]').setInputFiles(path!);
  await expect(dialog.getByRole('status')).toContainText('as new copies.');
  await page.getByRole('button', { name: 'Close settings' }).click();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: /All notes/ })
    .click();
  await page.getByLabel('Search notes').fill(title);
  await expect(page.getByRole('button', { name: new RegExp(title) })).toHaveCount(2);
});
