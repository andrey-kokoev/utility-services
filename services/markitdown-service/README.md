# MarkItDown Service

FastAPI service that converts uploaded files to Markdown using `markitdown`.

## Endpoints

- `GET /healthz` - health check
- `POST /convert` - multipart form upload (plain text)
- `POST /convert-json` - multipart form upload (JSON with metadata)

## Client (copyable)

`client/` contains a tiny TypeScript fetch client and types. Copy this folder into any project that needs to call the service.

## Publish (client only)

```
cd services/markitdown-service/client
npm publish --access public
```

## Auth

If `UNIFIED_SERVICE_TOKEN` is set, requests must include:

```
Authorization: Bearer <token>
```

## Run locally

```
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Docker

```
docker build -t markitdown-service .
docker run -p 8000:8000 -e UNIFIED_SERVICE_TOKEN=dev markitdown-service
```
