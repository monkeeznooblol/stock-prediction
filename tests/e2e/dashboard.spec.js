const { test, expect } = require('@playwright/test');

const fixture = (name) => require(`../fixtures/${name}.json`);

async function mockApis(page) {
  await page.route('https://financialmodelingprep.com/**', async route => {
    const url = route.request().url();
    if (url.includes('/stable/quote')) return route.fulfill({ json: fixture('quote-aapl') });
    if (url.includes('/stable/profile')) return route.fulfill({ json: fixture('profile-aapl') });
    if (url.includes('/stable/ratios')) return route.fulfill({ json: fixture('ratios-aapl') });
    if (url.includes('/stable/historical-price-eod/full')) return route.fulfill({ json: fixture('historical-aapl') });
    return route.fulfill({ status: 404, json: {} });
  });

  await page.route('https://mock-n8n.local/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture('ai-aapl')) })
  );
}

async function authenticateForTest(page) {
  const stamp = Date.now();
  await page.locator('#gate-signup-tab').click();
  await page.locator('#gate-email').fill(`dashboard-e2e-${stamp}@example.com`);
  await page.locator('#gate-password').fill(`Test-${stamp}-A9!`);
  await page.locator('#gate-submit-button').click();
  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  await mockApis(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto('/');
  await expect(page.locator('#auth-gate')).toBeVisible({ timeout: 10_000 });
  await authenticateForTest(page);
});

test('loads empty state and filters and selects stocks', async ({ page }) => {
  await expect(page.getByText('No stocks selected')).toBeVisible();
  await expect(page.getByText('0 Stocks Selected')).toBeVisible();

  await page.locator('#stock-search-input').fill('apple');
  await expect(page.locator('#sidebar-stock-list')).toContainText('AAPL');
  await expect(page.locator('#sidebar-stock-list')).not.toContainText('TSLA');

  await page.locator('#stock-search-input').fill('not-a-stock');
  await expect(page.getByText('No matching stocks found')).toBeVisible();

  await page.locator('#stock-search-input').fill('');
  await page.locator('#sidebar-stock-list div').filter({ hasText: 'AAPL' }).first().click();
  await expect(page.getByText('1 Stocks Selected')).toBeVisible();
  await expect(page.locator('#stock-cards-container')).toContainText('$227.16');
});

test('opens stock detail, chart indicators, tabs, and AI report', async ({ page }) => {
  await page.locator('#sidebar-stock-list div').filter({ hasText: 'AAPL' }).first().click();
  await page.locator('#stock-cards-container').getByText('Apple Inc.').click();

  await expect(page.locator('#stock-detail-section')).toBeVisible();
  await expect(page.locator('#detail-ticker-icon')).toHaveText('AAPL');
  await expect(page.locator('#detail-price')).toHaveText('$227.16');
  await expect(page.locator('#ind-current-ratio')).toHaveText('1.82 (Healthy)');
  await expect(page.locator('#ind-debt-capital')).toHaveText('0.32 (Low Risk)');
  await expect(page.locator('#stockPriceChart')).toBeVisible();

  await page.getByRole('button', { name: 'n8n AI Investment Agent' }).click();
  await expect(page.locator('#tab-content-ai')).toBeVisible();

  await page.evaluate(() => {
    document.getElementById('config-fmp-key').value = 'test-key';
    document.getElementById('config-webhook-url').value = 'https://mock-n8n.local/analyze';
  });
  await page.evaluate(() => {
    // Save settings without reopening the modal in this test.
    fmpApiKey = 'test-key';
    webhookUrl = 'https://mock-n8n.local/analyze';
  });

  await page.getByRole('button', { name: 'Generate AI Report' }).click();
  await expect(page.locator('#ai-response-box')).toContainText('Investment Summary');
  await expect(page.locator('#ai-response-box')).toContainText('AAPL');
});

test('refreshes market data and handles settings modal', async ({ page }) => {
  await page.getByRole('button', { name: 'API Settings' }).click();
  await expect(page.locator('#config-modal')).toBeVisible();

  await page.locator('#config-fmp-key').fill('test-fmp-key');
  await page.locator('#config-webhook-url').fill('https://mock-n8n.local/analyze');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.locator('#config-modal')).toBeHidden();

  await page.getByRole('button', { name: 'Refresh Market Data' }).click();
  await expect(page.getByText('Market data refreshed').first()).toBeVisible();
});

test('deselecting a stock closes its detail section', async ({ page }) => {
  await page.locator('#sidebar-stock-list div').filter({ hasText: 'AAPL' }).first().click();
  await page.locator('#stock-cards-container').getByText('Apple Inc.').click();
  await expect(page.locator('#stock-detail-section')).toBeVisible();

  await page.locator('#sidebar-stock-list div').filter({ hasText: 'AAPL' }).first().click();
  await expect(page.locator('#stock-detail-section')).toBeHidden();
  await expect(page.getByText('0 Stocks Selected')).toBeVisible();
});

test('adds a custom stock and opens and closes the n8n guide', async ({ page }) => {
  await page.locator('aside button').filter({ has: page.locator('[data-lucide="plus"]') }).click();
  await expect(page.locator('#add-stock-modal')).toBeVisible();
  await page.locator('#add-stock-symbol').fill('IBM');
  await page.locator('#add-stock-name').fill('International Business Machines');
  await page.getByRole('button', { name: 'Add Stock', exact: true }).click();
  await expect(page.locator('#sidebar-stock-list')).toContainText('IBM');

  await page.getByRole('button', { name: 'n8n Workflow Guide' }).click();
  await expect(page.locator('#backend-guide-modal')).toBeVisible();
  await expect(page.locator('#backend-guide-modal')).toContainText('Webhook');
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.locator('#backend-guide-modal')).toBeHidden();
});

test('creates a real Neon Auth test user and reads the session', async ({ page }) => {
  test.setTimeout(60_000);

  await page.locator('#auth-sign-out-button').click();
  await expect(page.locator('#auth-gate')).toBeVisible({ timeout: 10_000 });

  await page.locator('#gate-signup-tab').click();
  const stamp = Date.now();
  const email = `neon-auth-test-${stamp}@example.com`;
  await page.locator('#gate-email').fill(email);
  await page.locator('#gate-password').fill(`Test-${stamp}-A9!`);
  await page.locator('#gate-submit-button').click();

  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });

  const session = await page.evaluate(async () => {
    const result = await window.neonAuthClient.getSession();
    return {
      hasSession: Boolean(result.data?.session),
      email: result.data?.user?.email ?? null,
    };
  });

  expect(session.hasSession).toBe(true);
  expect(session.email).toBe(email);

  await page.locator('aside button').filter({ has: page.locator('[data-lucide="plus"]') }).click();
  await page.locator('#add-stock-symbol').fill('IBM');
  await page.locator('#add-stock-name').fill('International Business Machines');
  await page.getByRole('button', { name: 'Add Stock', exact: true }).click();
  await page.waitForTimeout(1500);

  await page.reload();
  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sidebar-stock-list')).toContainText('IBM');

  await page.locator('#auth-sign-out-button').click();
  await expect(page.locator('#auth-gate')).toBeVisible({ timeout: 10_000 });
  await page.locator('#gate-signup-tab').click();
  const secondStamp = Date.now();
  await page.locator('#gate-email').fill(`neon-auth-second-${secondStamp}@example.com`);
  await page.locator('#gate-password').fill(`Test-${secondStamp}-A9!`);
  await page.locator('#gate-submit-button').click();
  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sidebar-stock-list')).not.toContainText('IBM');
});
