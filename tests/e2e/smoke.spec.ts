import { expect, test } from '@playwright/test';

test('log a drink offline-first and see it everywhere', async ({ page }) => {
  await page.goto('/Coffee/');
  await page.getByRole('link', { name: 'Log a drink' }).click();

  await page.getByRole('button', { name: 'Latte', exact: true }).click();

  // A new bean: Onyx "Geometry".
  await page.getByRole('button', { name: 'Change bean' }).click();
  await page.getByRole('option', { name: '+ New bean' }).click();
  await page.getByRole('combobox', { name: 'Roaster' }).fill('Onyx');
  await page.getByRole('textbox', { name: 'Bean name' }).fill('Geometry');

  await page.getByRole('slider', { name: 'Acidity' }).fill('7');

  await page.getByRole('button', { name: 'fruity' }).click();
  await page.getByRole('button', { name: 'berry', exact: true }).click();

  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('jammy');
  await page.getByRole('radio', { name: '4.5 stars' }).click();
  await page.getByRole('button', { name: 'Save to journal' }).click();

  // Journal shows the latte with the note.
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  await expect(page.getByText('Latte').first()).toBeVisible();
  await expect(page.getByText('jammy')).toBeVisible();

  // Cupboard shows Geometry with "Best as latte"; toggle Rebuy.
  await page.getByRole('navigation', { name: 'App' }).getByRole('link', { name: 'Cupboard' }).click();
  const bag = page.locator('.shelfcard', { hasText: 'Geometry' });
  await expect(bag).toBeVisible();
  await expect(bag.getByText('Best as')).toBeVisible();
  await expect(bag.getByText('Latte', { exact: true })).toBeVisible();
  const rebuy = page.getByRole('switch', { name: 'Would rebuy Geometry' });
  await rebuy.click();
  await expect(rebuy).toHaveAttribute('aria-checked', 'true');

  // Hall of Fame: Best beans lists Geometry; add the pair to My ranking.
  await page.getByRole('navigation', { name: 'App' }).getByRole('link', { name: 'Hall of Fame' }).click();
  await expect(page.locator('section.best').getByText('Geometry').first()).toBeVisible();
  await page.getByRole('button', { name: 'Add a favourite' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Latte with Geometry/ }).click();
  await expect(page.getByRole('list', { name: 'My ranking' }).getByText('with Geometry')).toBeVisible();

  // Profile: one drink is not enough for a profile yet.
  await page.getByRole('navigation', { name: 'App' }).getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByText(/\(1 so far\)/)).toBeVisible();
});

test('manifest and service worker are served', async ({ page, request }) => {
  const res = await request.get('/Coffee/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const manifest = await res.json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.name).toBe('Espresso Journal');
  expect(manifest.start_url).toBe('/Coffee/');

  await page.goto('/Coffee/');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toContain('/Coffee/');
});
