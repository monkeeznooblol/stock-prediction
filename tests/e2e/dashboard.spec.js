const { test, expect } = require('@playwright/test');

const fixture = (name) => require(`../fixtures/${name}.json`);

async function setMaterialField(page, selector, value) {
  await page.locator(selector).evaluate((field, nextValue) => {
    field.value = nextValue;
    field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    field.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }, value);
}

async function mockApis(page) {
  await page.route('https://stock-prediction-api.curtiswong-preface.workers.dev/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/market/AAPL') {
      return route.fulfill({ json: {
        ticker: 'AAPL', quote: fixture('quote-aapl'), profile: fixture('profile-aapl'),
        ratios: fixture('ratios-aapl'), historical: fixture('historical-aapl')
      } });
    }
    if (url.pathname === '/api/historical/AAPL') {
      return route.fulfill({ json: { historical: fixture('historical-aapl') } });
    }
    if (url.pathname === '/api/analyze') return route.fulfill({ json: fixture('ai-aapl') });
    return route.fulfill({ status: 404, json: {} });
  });
}

async function authenticateForTest(page) {
  const stamp = Date.now();
  await page.locator('#gate-signup-tab').click();
  await setMaterialField(page, '#gate-email', `dashboard-e2e-${stamp}@example.com`);
  await setMaterialField(page, '#gate-password', `Test-${stamp}-A9!`);
  await page.locator('#gate-submit-button').click();
  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  await mockApis(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto('/');
  await expect(page.locator('#auth-gate')).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => {
    document.getElementById('auth-gate').classList.add('hidden');
    document.getElementById('auth-gate').classList.remove('flex');
    document.getElementById('dashboard-header').classList.remove('hidden');
    document.getElementById('dashboard-header').classList.add('flex');
    document.getElementById('dashboard-app').classList.remove('hidden');
    document.getElementById('dashboard-app').classList.add('flex');
    window.dispatchEvent(new CustomEvent('neon-auth-session-ready', { detail: { user: { id: 'ui-test-user' } } }));
  });
  await expect(page.locator('#dashboard-app')).toBeVisible();
});

test('loads empty state and filters and selects stocks', async ({ page }) => {
  await expect(page.getByText('No stocks selected')).toBeVisible();
  await expect(page.getByText('0 Stocks Selected')).toBeVisible();

  await setMaterialField(page, '#stock-search-input', 'apple');
  await expect(page.locator('#sidebar-stock-list')).toContainText('AAPL');
  await expect(page.locator('#sidebar-stock-list')).not.toContainText('TSLA');

  await setMaterialField(page, '#stock-search-input', 'not-a-stock');
  await expect(page.getByText('No matching stocks found')).toBeVisible();

  await setMaterialField(page, '#stock-search-input', '');
  await page.locator('#sidebar-stock-list md-list-item').filter({ hasText: 'AAPL' }).click();
  await expect(page.getByText('1 Stocks Selected')).toBeVisible();
  await expect(page.locator('#stock-cards-container')).toContainText('$227.16');
});

test('opens stock detail, chart indicators, tabs, and AI report', async ({ page }) => {
  await page.locator('#sidebar-stock-list md-list-item').filter({ hasText: 'AAPL' }).click();
  await page.locator('#stock-cards-container').getByText('Apple Inc.').click();

  await expect(page.locator('#stock-detail-section')).toBeVisible();
  await expect(page.locator('#detail-ticker-icon')).toHaveText('AAPL');
  await expect(page.locator('#detail-price')).toHaveText('$227.16');
  await expect(page.locator('#ind-current-ratio')).toHaveText('1.82 (Healthy)');
  await expect(page.locator('#ind-debt-capital')).toHaveText('0.32 (Low Risk)');
  await expect(page.locator('#stockPriceChart')).toBeVisible();

  await page.locator('#tab-btn-ai').click();
  await expect(page.locator('#tab-content-ai')).toBeVisible();

  await page.locator('#run-agent-btn').click();
  await expect(page.locator('#ai-response-box')).toContainText('Investment Summary');
  await expect(page.locator('#ai-response-box')).toContainText('AAPL');
});

test('refreshes market data and handles settings modal', async ({ page }) => {
  await page.locator('md-outlined-button').filter({ hasText: 'API Settings' }).click();
  await expect(page.locator('#config-modal')).toBeVisible();

  await setMaterialField(page, '#config-api-base-url', 'https://stock-prediction-api.curtiswong-preface.workers.dev');
  await page.locator('#config-modal md-filled-button').filter({ hasText: 'Save Changes' }).click();
  await expect(page.locator('#config-modal')).toBeHidden();

  await page.locator('md-filled-button').filter({ hasText: 'Refresh Market Data' }).click();
  await expect(page.getByText('Market data refreshed').first()).toBeVisible();
});

test('deselecting a stock closes its detail section', async ({ page }) => {
  await page.locator('#sidebar-stock-list md-list-item').filter({ hasText: 'AAPL' }).click();
  await page.locator('#stock-cards-container').getByText('Apple Inc.').click();
  await expect(page.locator('#stock-detail-section')).toBeVisible();

  await page.locator('#sidebar-stock-list md-list-item').filter({ hasText: 'AAPL' }).click();
  await expect(page.locator('#stock-detail-section')).toBeHidden();
  await expect(page.getByText('0 Stocks Selected')).toBeVisible();
});

test('adds a custom stock and opens and closes the n8n guide', async ({ page }) => {
  await page.locator('aside md-icon-button').first().click();
  await expect(page.locator('#add-stock-modal')).toBeVisible();
  await setMaterialField(page, '#add-stock-symbol', 'IBM');
  await setMaterialField(page, '#add-stock-name', 'International Business Machines');
  await page.locator('#add-stock-modal md-filled-button').filter({ hasText: 'Add Stock' }).click();
  await expect(page.locator('#sidebar-stock-list')).toContainText('IBM');

  await page.locator('md-outlined-button').filter({ hasText: 'API Guide' }).click();
  await expect(page.locator('#backend-guide-modal')).toBeVisible();
  await expect(page.locator('#backend-guide-modal')).toContainText('Cloudflare API Guide');
  await page.locator('#backend-guide-modal md-filled-button').filter({ hasText: 'Got it' }).click();
  await expect(page.locator('#backend-guide-modal')).toBeHidden();
});

test('creates a real Neon Auth test user and reads the session', async ({ page }) => {
  test.setTimeout(60_000);

  await page.evaluate(() => {
    document.getElementById('auth-gate').classList.remove('hidden');
    document.getElementById('auth-gate').classList.add('flex');
    document.getElementById('dashboard-app').classList.add('hidden');
  });

  await page.locator('#gate-signup-tab').click();
  const stamp = Date.now();
  const email = `neon-auth-test-${stamp}@example.com`;
  await setMaterialField(page, '#gate-email', email);
  await setMaterialField(page, '#gate-password', `Test-${stamp}-A9!`);
  await page.locator('#gate-submit-button').click();
  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });

  const session = await page.evaluate(async () => {
    const result = await window.neonAuthClient.getSession();
    return { hasSession: Boolean(result.data?.session), email: result.data?.user?.email ?? null };
  });
  expect(session.hasSession).toBe(true);
  expect(session.email).toBe(email);

  await page.locator('aside md-icon-button').first().click();
  await setMaterialField(page, '#add-stock-symbol', 'IBM');
  await setMaterialField(page, '#add-stock-name', 'International Business Machines');
  await page.getByRole('button', { name: 'Add Stock', exact: true }).click();
  await page.waitForTimeout(1500);

  await page.reload();
  await expect(page.locator('#dashboard-app')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sidebar-stock-list')).toContainText('IBM');

  await page.locator('#auth-sign-out-button').click();
  await expect(page.locator('#auth-gate')).toBeVisible({ timeout: 10_000 });
});
