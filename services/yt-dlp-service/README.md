# YT-DLP Service

FastAPI service that extracts normalized media metadata from supported URLs using `yt-dlp`.

## Endpoints

- `GET /healthz` - health check
- `POST /extract` - JSON text response
- `POST /extract-json` - JSON response

Request body:

```json
{
  "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "include_formats": false,
  "include_subtitles": true
}
```

## Client (copyable)

`client/` contains a tiny TypeScript fetch client and types. Copy this folder into any project that needs to call the service.

## Publish (client only)

```
cd services/yt-dlp-service/client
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
docker build -t yt-dlp-service .
docker run -p 8000:8000 -e UNIFIED_SERVICE_TOKEN=dev yt-dlp-service
```
