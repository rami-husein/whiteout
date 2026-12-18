import { expect, test } from '@playwright/test';

test('loads, renders the heading, and makes no console errors or cross-origin requests', async ({ page, baseURL }) => {
  const consoleErrors: string[] = [];
  const crossOriginRequests: string[] = [];
  const pageOrigin = new URL(baseURL ?? 'http://localhost:4173').origin;

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) {
      return;
    }
    const requestOrigin = new URL(url).origin;
    if (requestOrigin !== pageOrigin) {
      crossOriginRequests.push(url);
    }
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  expect(consoleErrors).toEqual([]);
  expect(crossOriginRequests).toEqual([]);
});
