# Stock Prediction Serverless Migration

This repository contains the original dashboard and a Python implementation for migrating the n8n workflows to Cloudflare Workers.

## Source of truth

`requirements.md` defines the requirements and acceptance criteria. API contracts are in `openapi.yaml`; implementation specifications are in `specs/001-cloudflare-migration/`.

## Local validation

```sh
python3 -m pytest
npm test
```

## Cloudflare deployment

```sh
npx wrangler login
npx wrangler secret put FMP_API_KEY
npx wrangler secret put OPENAI_API_KEY
npx wrangler deploy
```

Set `ALLOWED_ORIGINS` to the deployed dashboard origins. Do not commit provider credentials.
