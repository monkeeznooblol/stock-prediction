import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

function fixture(name) {
  return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures', name), 'utf8'));
}

function jsonResponse(data, ok = true) {
  return { ok, json: vi.fn().mockResolvedValue(data) };
}

function setupDom({ selected = [], apiBaseUrl = '' } = {}) {
  const dom = new JSDOM(html, {
    url: 'http://127.0.0.1:4173/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.localStorage.setItem('ai_agent_selected', JSON.stringify(selected));
      window.localStorage.setItem('ai_agent_api_base_url', apiBaseUrl);
      window.fetch = vi.fn().mockResolvedValue(jsonResponse([], false));
      window.lucide = { createIcons: vi.fn() };
      window.HTMLCanvasElement.prototype.getContext = vi.fn(() => ({}));
      window.Chart = class Chart {
        constructor(ctx, config) { this.ctx = ctx; this.config = config; window.lastChart = this; }
        destroy() {}
      };
    }
  });
  const { window } = dom;
  return dom;
}

describe('dashboard data helpers', () => {
  let dom;

  beforeEach(() => {
    dom = setupDom();
  });

  it('normalizes valid and invalid numeric values', () => {
    expect(dom.window.normalizeNumber('12.5')).toBe(12.5);
    expect(dom.window.normalizeNumber('')).toBeNull();
    expect(dom.window.normalizeNumber(null)).toBeNull();
    expect(dom.window.normalizeNumber('not-a-number')).toBeNull();
  });

  it('resolves market cap from quote or profile candidates', () => {
    expect(dom.window.resolveMarketCapValue({ mktCap: 1200000000 }, {})).toBe(1200000000);
    expect(dom.window.resolveMarketCapValue({}, { marketCap: 250000000000 })).toBe(250000000000);
    expect(dom.window.resolveMarketCapValue({}, {})).toBeNull();
  });

  it('formats market capitalization in human-readable units', () => {
    expect(dom.window.formatMarketCap(3420000000000)).toBe('$3.42T');
    expect(dom.window.formatMarketCap(250000000000)).toBe('$250.00B');
    expect(dom.window.formatMarketCap(1200000)).toBe('$1.20M');
    expect(dom.window.formatMarketCap(null)).toBe('N/A');
  });

  it('filters available stocks by ticker or company name', () => {
    dom.window.document.getElementById('stock-search-input').value = 'apple';
    dom.window.filterStockList();
    expect(dom.window.document.getElementById('sidebar-stock-list').textContent).toContain('AAPL');

    dom.window.document.getElementById('stock-search-input').value = 'zzzz';
    dom.window.filterStockList();
    expect(dom.window.document.getElementById('sidebar-stock-list').textContent).toContain('No matching stocks found');
  });

  it('adds and removes selections and persists them', () => {
    dom.window.eval("selectedStocks=[]");
    dom.window.toggleStockSelection('AAPL');
    dom.window.renderStockCardsUI();
    expect(JSON.parse(dom.window.localStorage.getItem('ai_agent_selected'))).toContain('AAPL');

    dom.window.toggleStockSelection('AAPL');
    dom.window.renderStockCardsUI();
    expect(JSON.parse(dom.window.localStorage.getItem('ai_agent_selected'))).not.toContain('AAPL');
  });
});

describe('mocked Cloudflare API flows', () => {
  it('loads market data without real provider calls', async () => {
    const dom = setupDom({ selected: ['AAPL'] });
    dom.window.eval("selectedStocks=['AAPL']; stockCache={}");

    dom.window.fetch = vi.fn(async (url) => {
      if (url.includes('/api/market/AAPL')) {
        return jsonResponse({
          ticker: 'AAPL',
          quote: fixture('quote-aapl.json'),
          profile: fixture('profile-aapl.json'),
          ratios: fixture('ratios-aapl.json'),
          historical: fixture('historical-aapl.json')
        });
      }
      throw new Error(`Unexpected mock URL: ${url}`);
    });

    await dom.window.loadStockData(true);

    const cardText = dom.window.document.getElementById('stock-cards-container').textContent;
    expect(cardText).toContain('$227.16');
    expect(cardText).toContain('1.03%');

    dom.window.updateDetailSectionContent('AAPL');
  });
});
