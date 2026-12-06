# Feature Spec: Cloudflare Python Stock API

## Goal
Implement a serverless API that replaces the n8n workflows while retaining the dashboard contract.

## N8n Behavior Mapping
- Main workflow: `/api/analyze` combines technical and fundamental inputs and creates an equity recommendation.
- Research analyst workflow: `/api/financials/{ticker}` income statements.
- Technical analyst workflow: `/api/financials/{ticker}` aggregated income, balance sheet, and cash-flow statements.
- n8n sub-workflow references are reference-only; the serverless implementation must not depend on n8n IDs.

## Response Contracts
All successful payloads use HTTP 200. Provider data is normalized only at field boundaries required by the dashboard.

## Architecture
- `src/worker.py`: Cloudflare request routing and HTTP response adapter.
- `src/config.py`: environment, allowed origins, limits, and secret access.
- `src/services.py`: FMP access and AI/report generation.
- `src/analysis.py`: deterministic technical and fundamental calculations.
- `tests/python/`: pure-Python unit and integration tests.
