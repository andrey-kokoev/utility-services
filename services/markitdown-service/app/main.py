from fastapi import FastAPI, UploadFile, File, HTTPException, Header
from fastapi.responses import PlainTextResponse, JSONResponse
import io
import os
import time
from markitdown import MarkItDown

app = FastAPI(title="MarkItDown Service")
converter = MarkItDown()
LOG_PREFIX = "[markitdown-service]"


def require_token(authorization: str | None) -> None:
  token = os.getenv("UNIFIED_SERVICE_TOKEN")
  if not token:
    return
  if not authorization:
    raise HTTPException(status_code=401, detail="Missing Authorization header")
  scheme, _, value = authorization.partition(" ")
  if scheme.lower() != "bearer" or value != token:
    raise HTTPException(status_code=403, detail="Invalid token")


@app.get("/healthz")
def healthz():
  return {"ok": True}

@app.get("/health")
def health():
  return {"ok": True}


@app.post("/convert", response_class=PlainTextResponse)
async def convert_file(file: UploadFile = File(...), authorization: str | None = Header(None)):
  require_token(authorization)
  if not file.filename:
    raise HTTPException(status_code=400, detail="Missing filename")

  content = await file.read()
  if not content:
    raise HTTPException(status_code=400, detail="Empty file")

  try:
    start = time.time()
    stream = io.BytesIO(content)
    stream.name = file.filename
    result = converter.convert_stream(stream)
    duration_ms = int((time.time() - start) * 1000)
  except Exception as exc:
    print(f"{LOG_PREFIX} convert error filename={file.filename} size={len(content)} error={exc}")
    raise HTTPException(status_code=500, detail=f"Conversion failed: {exc}")

  if not result or not result.text_content:
    print(f"{LOG_PREFIX} convert empty filename={file.filename} size={len(content)}")
    raise HTTPException(status_code=500, detail="Conversion returned empty content")

  print(
    f"{LOG_PREFIX} convert ok filename={file.filename} size={len(content)} duration_ms={duration_ms}",
  )
  return result.text_content


@app.post("/convert-json", response_class=JSONResponse)
async def convert_file_json(file: UploadFile = File(...), authorization: str | None = Header(None)):
  require_token(authorization)
  if not file.filename:
    raise HTTPException(status_code=400, detail="Missing filename")

  content = await file.read()
  if not content:
    raise HTTPException(status_code=400, detail="Empty file")

  try:
    start = time.time()
    stream = io.BytesIO(content)
    stream.name = file.filename
    result = converter.convert_stream(stream)
    duration_ms = int((time.time() - start) * 1000)
  except Exception as exc:
    print(f"{LOG_PREFIX} convert-json error filename={file.filename} size={len(content)} error={exc}")
    raise HTTPException(status_code=500, detail=f"Conversion failed: {exc}")

  if not result or not result.text_content:
    print(f"{LOG_PREFIX} convert-json empty filename={file.filename} size={len(content)}")
    raise HTTPException(status_code=500, detail="Conversion returned empty content")

  print(
    f"{LOG_PREFIX} convert-json ok filename={file.filename} size={len(content)} duration_ms={duration_ms}",
  )
  metadata = getattr(result, "metadata", None)
  return {
    "markdown": result.text_content,
    "filename": file.filename,
    "source_type": metadata.get("source_type") if metadata else None,
    "metadata": metadata or {},
  }
