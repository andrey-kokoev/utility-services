from fastapi import FastAPI, HTTPException, Header
from fastapi.responses import PlainTextResponse, JSONResponse
from pydantic import BaseModel, field_validator
import json
import os
import time
import yt_dlp

app = FastAPI(title="YT-DLP Service")
LOG_PREFIX = "[yt-dlp-service]"


class ExtractRequest(BaseModel):
  url: str
  include_formats: bool = False
  include_subtitles: bool = True

  @field_validator("url")
  @classmethod
  def validate_url(cls, value: str) -> str:
    if not value or not value.startswith(("http://", "https://")):
      raise ValueError("url must be an absolute http(s) URL")
    return value


class ExtractError(BaseModel):
  detail: str


def require_token(authorization: str | None) -> None:
  token = os.getenv("UNIFIED_SERVICE_TOKEN")
  if not token:
    return
  if not authorization:
    raise HTTPException(status_code=401, detail="Missing Authorization header")
  scheme, _, value = authorization.partition(" ")
  if scheme.lower() != "bearer" or value != token:
    raise HTTPException(status_code=403, detail="Invalid token")


def run_extract(url: str) -> dict:
  ydl_opts = {
    "quiet": True,
    "no_warnings": True,
    "skip_download": True,
    "socket_timeout": 20,
  }

  with yt_dlp.YoutubeDL(ydl_opts) as ydl:
    info = ydl.extract_info(url, download=False)

  if info is None:
    raise ValueError("Extractor returned no data")

  # Playlist URLs can return a container object; normalize to the first entry.
  if isinstance(info, dict) and info.get("_type") == "playlist":
    entries = info.get("entries") or []
    first = next((entry for entry in entries if entry), None)
    if not first:
      raise ValueError("Playlist contains no extractable entries")
    return first

  return info


def normalize_info(info: dict, include_formats: bool, include_subtitles: bool) -> dict:
  normalized = {
    "id": info.get("id"),
    "title": info.get("title"),
    "webpage_url": info.get("webpage_url") or info.get("original_url"),
    "duration": info.get("duration"),
    "uploader": info.get("uploader"),
    "channel": info.get("channel"),
    "upload_date": info.get("upload_date"),
    "description": info.get("description"),
    "thumbnail": info.get("thumbnail"),
    "tags": info.get("tags") or [],
    "categories": info.get("categories") or [],
    "view_count": info.get("view_count"),
    "like_count": info.get("like_count"),
    "live_status": info.get("live_status"),
    "availability": info.get("availability"),
    "extractor": info.get("extractor"),
    "extractor_key": info.get("extractor_key"),
  }

  if include_subtitles:
    subtitles = info.get("subtitles") or {}
    auto = info.get("automatic_captions") or {}
    normalized["subtitle_languages"] = sorted(subtitles.keys())
    normalized["auto_caption_languages"] = sorted(auto.keys())

  if include_formats:
    formats = info.get("formats") or []
    normalized["formats"] = [
      {
        "format_id": fmt.get("format_id"),
        "ext": fmt.get("ext"),
        "vcodec": fmt.get("vcodec"),
        "acodec": fmt.get("acodec"),
        "width": fmt.get("width"),
        "height": fmt.get("height"),
        "fps": fmt.get("fps"),
        "tbr": fmt.get("tbr"),
        "filesize": fmt.get("filesize"),
        "filesize_approx": fmt.get("filesize_approx"),
      }
      for fmt in formats
    ]

  return normalized


@app.get("/healthz")
def healthz():
  return {"ok": True}


@app.get("/health")
def health():
  return {"ok": True}


@app.post("/extract", response_class=PlainTextResponse, responses={400: {"model": ExtractError}, 500: {"model": ExtractError}})
async def extract_text(payload: ExtractRequest, authorization: str | None = Header(None)):
  require_token(authorization)

  try:
    start = time.time()
    info = run_extract(payload.url)
    normalized = normalize_info(info, payload.include_formats, payload.include_subtitles)
    duration_ms = int((time.time() - start) * 1000)
  except Exception as exc:
    print(f"{LOG_PREFIX} extract error url={payload.url} error={exc}")
    raise HTTPException(status_code=500, detail=f"Extraction failed: {exc}")

  print(f"{LOG_PREFIX} extract ok url={payload.url} duration_ms={duration_ms}")
  return json.dumps(normalized, ensure_ascii=False, indent=2)


@app.post("/extract-json", response_class=JSONResponse, responses={400: {"model": ExtractError}, 500: {"model": ExtractError}})
async def extract_json(payload: ExtractRequest, authorization: str | None = Header(None)):
  require_token(authorization)

  try:
    start = time.time()
    info = run_extract(payload.url)
    normalized = normalize_info(info, payload.include_formats, payload.include_subtitles)
    duration_ms = int((time.time() - start) * 1000)
  except Exception as exc:
    print(f"{LOG_PREFIX} extract-json error url={payload.url} error={exc}")
    raise HTTPException(status_code=500, detail=f"Extraction failed: {exc}")

  print(f"{LOG_PREFIX} extract-json ok url={payload.url} duration_ms={duration_ms}")
  return normalized
