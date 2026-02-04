# Utility Services

Small, single-purpose services that complement Cloudflare Workers.

## Services

- `services/markitdown-service` - DOCX/PDF/etc to Markdown conversion via MarkItDown.

## Conventions

- Each service is deployable independently.
- `SERVICE_TOKEN` (optional) protects endpoints via `Authorization: Bearer <token>`.
- Health endpoint: `/healthz`.
