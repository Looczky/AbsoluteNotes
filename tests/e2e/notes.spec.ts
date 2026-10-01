import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function create(page: Page, template: 'Notatka' | 'Lista' = 'Notatka') {
  await page.getByRole('button', { name: 'Nowa', exact: true }).click();
  await page.getByRole('button', { name: template, exact: true }).click();
}
async function back(page: Page) {
  await expect(page.getByRole('status')).toHaveText('Zapisano');
  await page.getByRole('button', { name: 'Powrót do notatek' }).click();
}
async function options(page: Page, action: string) {
  await page.getByRole('button', { name: 'Więcej opcji' }).click();
  await page.getByRole('button', { name: action, exact: true }).click();
}
async function synced(page: Page) {
  await page.getByRole('button', { name: 'Więcej opcji' }).click();
  await expect(page.getByText('Wszystko zsynchronizowane', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Więcej opcji' }).press('Escape');
}
async function search(page: Page, text: string) {
  await page.getByRole('button', { name: 'Szukaj notatek', exact: true }).click();
  await page.getByRole('textbox', { name: 'Szukaj notatek' }).fill(text);
}

test('starts locally, saves without a title, and syncs after reconnect', async ({ page }) => {
  const authRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/auth/')) authRequests.push(request.url());
  });
  await page.route('**/api/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tagi', exact: true })).toHaveCount(0);
  await create(page);
  const firstLine = `Pick up bread ${Date.now()}`;
  await expect(page.getByLabel('Treść notatki')).toBeFocused();
  await page.getByLabel('Treść notatki').fill(`${firstLine}\nCome back in twenty minutes.`);
  await back(page);
  await expect(page.getByRole('button', { name: firstLine, exact: true })).toBeVisible();
  await expect(page.locator('.note-row time')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: firstLine, exact: true }).click();
  await expect(page.getByLabel('Treść notatki')).toHaveValue(
    `${firstLine}\nCome back in twenty minutes.`,
  );
  await back(page);
  await page.unroute('**/api/**');
  await page.reload();
  await synced(page);
  expect(authRequests).toEqual([]);
});

test('shopping list adds, checks, removes and reopens items offline', async ({ page, context }) => {
  await page.goto('/');
  await create(page, 'Lista');
  const title = `Shopping ${Date.now()}`;
  await expect(page.getByLabel('Element 1', { exact: true })).toBeFocused();
  await page.getByLabel('Tytuł notatki').fill(title);
  await page.getByLabel('Element 1', { exact: true }).fill('Milk');
  await page.getByLabel('Element 1', { exact: true }).press('Enter');
  await expect(page.getByLabel('Element 2', { exact: true })).toBeFocused();
  await page.getByLabel('Element 2', { exact: true }).fill('Eggs');
  await page.getByRole('button', { name: 'Dodaj element', exact: true }).click();
  await page.getByLabel('Element 3', { exact: true }).fill('Bread');
  await page.getByLabel('Oznacz jako wykonane: Milk', { exact: true }).check();
  await page.getByRole('button', { name: 'Usuń element 2', exact: true }).click();
  await expect(page.getByLabel('Element 2', { exact: true })).toHaveValue('Bread');
  await back(page);
  await synced(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByLabel('Oznacz jako wykonane: Milk', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Element 2', { exact: true })).toHaveValue('Bread');
  await page.getByLabel('Element 2', { exact: true }).fill('Żółw 🐢');
  await back(page);
  await page.reload();
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(page.getByLabel('Element 2', { exact: true })).toHaveValue('Żółw 🐢');
  await context.setOffline(false);
  await back(page);
  await options(page, 'Synchronizuj teraz');
  await synced(page);
  const second = await context.browser()!.newContext();
  const other = await second.newPage();
  await other.goto('http://127.0.0.1:4174');
  await other.getByRole('button', { name: title, exact: true }).click();
  await expect(other.getByLabel('Oznacz jako wykonane: Milk')).toBeChecked();
  await expect(other.getByLabel('Element 2', { exact: true })).toHaveValue('Żółw 🐢');
  await second.close();
});

test('extras stay in actions: preview, metadata, export, trash and restore', async ({ page }) => {
  await page.goto('/');
  await create(page);
  const title = `Ideas ${Date.now()}`;
  await page.getByLabel('Tytuł notatki').fill(title);
  await page
    .getByLabel('Treść notatki')
    .fill(
      '## Small ideas\n\n- [ ] Write a note\n\nŻółw 🐢\n\n<script>alert("bad")</script>\n![external](https://example.com/tracker.png)',
    );
  await expect(page.getByRole('button', { name: 'Podgląd', exact: true })).toHaveCount(0);
  await expect(page.getByText('Utworzono', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Opcje notatki' }).click();
  await page.getByRole('button', { name: 'Podgląd', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Small ideas' })).toBeVisible();
  await expect(page.locator('article img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edytuj', exact: true }).click();
  await page.getByRole('button', { name: 'Opcje notatki' }).click();
  await page.getByRole('button', { name: 'Szczegóły', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Szczegóły' }).getByText('Utworzono', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Zamknij: Szczegóły' }).click();
  await page.getByRole('button', { name: 'Opcje notatki' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Eksportuj Markdown' }).click();
  expect((await download).suggestedFilename()).toContain('.md');
  await page.getByRole('button', { name: 'Opcje notatki' }).click();
  await page.getByRole('button', { name: 'Przenieś do kosza' }).click();
  await expect(page.getByText('Ta notatka jest w koszu.')).toBeVisible();
  await back(page);
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0);
  await options(page, 'Kosz');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByRole('button', { name: 'Przywróć notatkę', exact: true }).click();
  await back(page);
  await page.getByRole('button', { name: 'Wszystkie notatki', exact: true }).click();
  await search(page, title);
  await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
});

test('three-second hold selects multiple notes and tags survive sync and removal', async ({
  page,
  context,
}) => {
  await page.goto('/');
  const prefix = `Batch ${Date.now()}`;
  for (const name of ['one', 'two']) {
    await create(page);
    await page.getByLabel('Treść notatki').fill(`${prefix} ${name}`);
    await back(page);
  }
  await search(page, prefix);
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2030-01-01T00:00:01Z'));
  const row = page.getByRole('button', { name: `${prefix} one`, exact: true });
  await row.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    button: 0,
    clientX: 40,
    clientY: 180,
  });
  await row.dispatchEvent('contextmenu');
  await page.clock.runFor(2999);
  await expect(page.getByRole('button', { name: 'Anuluj zaznaczanie' })).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(page.getByRole('heading', { name: 'Wybrano: 1' })).toBeVisible();
  await row.dispatchEvent('pointerup');
  await row.dispatchEvent('click');
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await page.clock.resume();
  await page.getByRole('button', { name: `${prefix} two`, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Wybrano: 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Dodaj tag', exact: true }).click();
  const tag = `Errands ${Date.now()}`;
  await page.getByLabel('Nazwa tagu', { exact: true }).fill(tag);
  await page.getByRole('dialog').getByRole('button', { name: 'Dodaj tag', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Anuluj zaznaczanie' })).toHaveCount(0);
  await synced(page);
  await page.reload();
  await expect(page.getByText(tag, { exact: true })).toHaveCount(0);
  await options(page, 'Tagi');
  await page.getByRole('button', { name: tag, exact: true }).click();
  await expect(page.locator('.note-row')).toHaveCount(2);
  const second = await context.browser()!.newContext();
  const other = await second.newPage();
  await other.goto('http://127.0.0.1:4174');
  await synced(other);
  await options(other, 'Tagi');
  await other.getByRole('button', { name: tag, exact: true }).click();
  await expect(other.locator('.note-row')).toHaveCount(2);
  await second.close();
  await options(page, 'Zaznacz notatki');
  await page.getByRole('button', { name: 'Zaznacz wszystkie', exact: true }).click();
  await page.getByRole('button', { name: 'Dodaj tag', exact: true }).click();
  await page.getByRole('button', { name: `Usuń tag ${tag}`, exact: true }).click();
  await expect(page.getByText('Dla 0 zaznaczonych notatek.')).toBeVisible();
  await page.getByRole('button', { name: 'Zamknij: Dodaj tag' }).click();
  await page.getByRole('button', { name: 'Anuluj zaznaczanie' }).click();
  await expect(page.locator('.note-row')).toHaveCount(0);
});

test('scrolling and canceled touches never trigger selection', async ({ page }) => {
  await page.goto('/');
  await create(page);
  const title = `Gesture ${Date.now()}`;
  await page.getByLabel('Tytuł notatki').fill(title);
  await back(page);
  await page.clock.install();
  const row = page.getByRole('button', { name: title, exact: true });
  for (const event of ['pointermove', 'pointercancel', 'pointerout']) {
    await row.dispatchEvent('pointerdown', {
      pointerType: 'touch',
      button: 0,
      clientX: 40,
      clientY: 180,
    });
    await row.dispatchEvent(event, { pointerType: 'touch', clientX: 40, clientY: 240 });
    await page.clock.runFor(3100);
    await expect(page.getByRole('button', { name: 'Anuluj zaznaczanie' })).toHaveCount(0);
  }
  await row.click();
  await expect(page.getByLabel('Tytuł notatki')).toHaveValue(title);
});

test('archives preserve list templates, tags, and legacy notebooks', async ({ page }) => {
  await page.goto('/');
  await options(page, 'Ustawienia i kopie zapasowe');
  const dialog = page.getByRole('dialog', { name: 'Ustawienia i kopie zapasowe' });
  const title = `Archive ${Date.now()}`;
  const now = new Date().toISOString();
  const archive = {
    format: 'absolute-notes',
    version: 1,
    exportedAt: now,
    entities: [
      {
        id: 'book',
        kind: 'notebook',
        title: 'Old notebook',
        createdAt: now,
        updatedAt: now,
        deleted: false,
      },
      {
        id: 'list',
        kind: 'note',
        title,
        body: '- [x] Milk\n- [ ] Bread',
        template: 'list',
        tags: ['Shopping'],
        notebookId: 'book',
        pinned: false,
        trashed: false,
        deleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'notes.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(archive)),
  });
  await expect(dialog.getByRole('status')).toContainText('jako nowe kopie.');
  await dialog
    .getByLabel('Zmień nazwę notatnika Old notebook', { exact: true })
    .fill(`${title} notebook`);
  await dialog.getByLabel('Zmień nazwę notatnika Old notebook', { exact: true }).press('Enter');
  await expect(dialog.getByRole('status')).toHaveText('Zaktualizowano notatnik.');
  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Eksportuj', exact: true }).click();
  const path = await (await downloading).path();
  const exported = JSON.parse(await readFile(path!, 'utf8')) as {
    entities: { title: string; template?: string; tags?: string[] }[];
  };
  expect(exported.entities.find((entity) => entity.title === title)).toMatchObject({
    template: 'list',
    tags: ['Shopping'],
  });
  await dialog.locator('input[type=file]').setInputFiles(path!);
  await expect(dialog.getByRole('status')).toContainText('jako nowe kopie.');
  await page.getByRole('button', { name: 'Zamknij ustawienia' }).click();
  await search(page, title);
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: title, exact: true }).first().click();
  await expect(page.getByLabel('Oznacz jako wykonane: Milk')).toBeChecked();
});

test('a real mobile touch can hold for three seconds without opening the note', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'Touch interaction is specific to the phone layout.');
  await page.goto('/');
  await create(page);
  const title = `Touch ${Date.now()}`;
  await page.getByLabel('Tytuł notatki').fill(title);
  await back(page);
  const row = page.getByRole('button', { name: title, exact: true });
  const box = (await row.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await expect(page.getByRole('heading', { name: 'Wybrano: 1' })).toBeVisible({ timeout: 4500 });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Edytor notatki' })).toHaveCount(0);
  await touch.detach();
});
