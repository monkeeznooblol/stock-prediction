# Requirements — Serverless Stock Analysis

## Purpose
Replace the n8n workflows in `n8n-workflow/` with a Python application deployable as Cloudflare Workers/Python serverless functions.

This file is the source of truth for implementation decisions and acceptance. Every code, contract, test, and deployment change must remain consistent with it.

## Scope
- Preserve the existing dashboard experience.
- Replace direct browser calls to Financial Modeling Prep (FMP) with same-origin or configured serverless API calls.
- Replace the n8n stock-analysis webhook with `/api/analyze`.
- Migrate the behavior of:
  - `n8n-workflow/main (1).json`: POST analysis orchestration.
  - `n8n-workflow/research analyst (1).json`: income-statement retrieval.
  - `n8n-workflow/technical analyst (1).json`: income, balance-sheet, and cash-flow aggregation.
- Do not expose FMP or AI provider credentials in browser code, Git, or logs.

## API Requirements

### `GET /api/health`
- Return `200` JSON with `status: "ok"`, service name, and API version.

### `GET /api/market/{ticker}`
- Accept a ticker matching `[A-Z][A-Z0-9.-]{0,9}`.
- Return quote, profile, ratios, and 30 most recent historical EOD prices.
- Cache provider responses for at most 300 seconds where KV is available.
- Return `400` for invalid tickers and `502` for provider failures.

### `GET /api/historical/{ticker}?days=30`
- Accept `days` from 1 through 365, default 30.
- Return descending or ascending historical records consistently; the API contract defines latest-first ordering.
- Return `400` for invalid parameters.

### `GET /api/financials/{ticker}?limit=5`
- Accept `limit` from 1 through 20, default 5.
- Return `income_statement`, `balance_sheet`, and `cash_flow_statement` arrays.

### `POST /api/analyze`
- Request: `{ "stock_ticker": "AAPL", "chatInput": "Please analyze AAPL" }`.
- Both fields are optional; missing `chatInput` defaults to `Please analyze {ticker}`.
- Return `{ "ticker", "recommendation", "summary", "rationale", "technical", "fundamental", "provider" }`.
- Normalize recommendation to `buy`, `sell`, or `neutral`.
- Return `400` for invalid or missing ticker.
- Timeout upstream providers at 20 seconds and return `502` on failure.

## Analysis Requirements
- Technical analysis must calculate a 30-day moving average, latest price, and price trend from historical data.
- Fundamental analysis must calculate current ratio and debt-to-capital ratio from the latest financial statements.
- Debt-to-capital denominator is total debt plus stockholders' equity; if unavailable, return `null` rather than guessing.
- Cash-flow analysis must use operating cash flow and free cash flow when available.
- The final report must begin with `buy`, `sell`, or `neutral` in its summary-compatible text.
- AI output must never be interpreted as HTML.
- AI provider failure must not leak credentials or raw upstream payloads.

## Security and Reliability
- CORS must be allowlisted to configured dashboard origins; wildcard CORS is prohibited in production.
- FMP or Gemini credentials are Cloudflare secrets, never environment fallbacks committed to Git.
- Validate and normalize all user-controlled ticker and limit values.
- Enforce upstream request timeouts and provider response size/time limits where supported.
- Add cache-control and JSON content type headers to API responses.
- Return a stable error shape: `{ "error": { "code": "...", "message": "..." } }`.
- The service must not log API keys, authorization headers, request bodies containing secrets, or complete upstream bodies.

## Deployment
- The primary runtime is Cloudflare Workers with the Python compatibility runtime.
- Deploy with Wrangler using `wrangler.toml`.
- Required secret: `FMP_API_KEY`.
- Optional secrets: `GEMINI_API_KEY`, `GEMINI_MODEL` (defaults to `gemini-flash-latest`).
- Optional binding: `MARKET_CACHE` KV namespace.
- GitHub Actions must validate tests and deployment configuration before production deployment.
- Production deployment must require an explicit GitHub environment approval.

## Testing and Acceptance
- Unit tests cover ticker validation, historical limits, technical/fundamental calculations, CORS, and JSON error shapes.
- Integration tests cover FMP routes and `/api/analyze` with mocked provider responses.
- Existing Playwright and Vitest tests remain passing during and after frontend migration.
- No secret values may appear in source files or test fixtures.
- A successful local and deployed `/api/health` check is required.

## Source-of-Truth Policy
- If implementation behavior differs from this file, update requirements first through a reviewed GitHub change.
- n8n JSON files remain reference exports only and must not contain live credential values.
