"""
TTS Fingerprint Bridge — local service for the external USB scanner option.

Runs on the same PC as the USB fingerprint scanner (e.g. ZKTeco ZK4500) and
talks to it via the pyzkfp SDK wrapper. Exposes a small local HTTP API that
the Next.js kiosk/admin pages call from the browser at http://localhost:8001.

This is the "external scanner" half of the two biometric options described
in the design — the built-in-device half is handled entirely by WebAuthn in
the Next.js app and does NOT need this service.

Endpoints:
  POST /enroll     { fingerId: <trainee id> } -> { templateBase64 }
  POST /identify    (no body)                 -> { traineeId, score }
  GET  /health

Run:
  pip install -r requirements.txt
  uvicorn main:app --host 0.0.0.0 --port 8001
"""

import base64
import logging
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("tts-fingerprint-bridge")

app = FastAPI(title="TTS Fingerprint Bridge")

# The kiosk/admin pages run in the browser on a different origin/port
# (Next.js dev server, e.g. http://localhost:3000) and call this service
# directly, so CORS must be open to that origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten to your kiosk's origin in production
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Scanner setup — pyzkfp wraps the ZKFinger SDK (libzkfp / libzkfpcsharp).
# See: https://pypi.org/project/pyzkfp/
# ---------------------------------------------------------------------------
try:
    from pyzkfp import ZKFP2

    zkfp2 = ZKFP2()
    zkfp2.Init()
    device_count = zkfp2.GetDeviceCount()
    if device_count == 0:
        raise RuntimeError("No fingerprint scanner detected. Is the ZK4500 plugged in?")
    zkfp2.OpenDevice(0)
    SCANNER_READY = True
    logger.info("Fingerprint scanner initialised (%d device(s) found).", device_count)
except Exception as exc:  # pragma: no cover - hardware-dependent
    zkfp2 = None
    SCANNER_READY = False
    logger.warning(
        "Fingerprint scanner not available (%s). The bridge will start, but "
        "/enroll and /identify will return an error until a scanner is "
        "connected and pyzkfp is installed correctly.",
        exc,
    )


class EnrollRequest(BaseModel):
    fingerId: int


class EnrollResponse(BaseModel):
    templateBase64: str


class IdentifyResponse(BaseModel):
    traineeId: Optional[int] = None
    score: Optional[int] = None
    error: Optional[str] = None


def require_scanner():
    if not SCANNER_READY or zkfp2 is None:
        raise HTTPException(
            status_code=503,
            detail="Fingerprint scanner not connected or SDK not initialised.",
        )


@app.get("/health")
def health():
    return {"ok": True, "scannerReady": SCANNER_READY}


@app.post("/enroll", response_model=EnrollResponse)
def enroll(req: EnrollRequest):
    """
    Captures three scans of the same finger (as the ZKFinger SDK requires
    for a reliable enrolment template), merges them, registers the merged
    template in the scanner's local match database under `fingerId`
    (we use the trainee's numeric ID as the finger ID), and returns the
    template so the caller can also store a backup copy in Supabase.
    """
    require_scanner()

    captures = []
    try:
        for i in range(3):
            logger.info("Enrollment scan %d/3 for finger_id=%s — waiting for finger…", i + 1, req.fingerId)
            capture = None
            while capture is None:
                capture = zkfp2.AcquireFingerprint()
            template, _img = capture
            captures.append(template)

        merged_template, _merge_result = zkfp2.DBMerge(*captures)
        zkfp2.DBAdd(req.fingerId, merged_template)

        return EnrollResponse(templateBase64=base64.b64encode(merged_template).decode("ascii"))
    except Exception as exc:
        logger.exception("Enrollment failed")
        raise HTTPException(status_code=500, detail=f"Enrollment failed: {exc}")


@app.post("/identify", response_model=IdentifyResponse)
def identify():
    """
    Waits for a single scan and matches it against every template
    previously registered via /enroll (1:N identify), returning the
    matched finger ID (= trainee ID) and match score.
    """
    require_scanner()

    try:
        capture = None
        attempts = 0
        while capture is None and attempts < 100:  # ~10s timeout at 100ms polling
            capture = zkfp2.AcquireFingerprint()
            attempts += 1
        if capture is None:
            return IdentifyResponse(error="No finger detected, please try again.")

        template, _img = capture
        finger_id, score = zkfp2.DBIdentify(template)

        if finger_id is None or finger_id == 0:
            return IdentifyResponse(error="Fingerprint not recognised.")

        return IdentifyResponse(traineeId=int(finger_id), score=int(score))
    except Exception as exc:
        logger.exception("Identify failed")
        raise HTTPException(status_code=500, detail=f"Identify failed: {exc}")


@app.on_event("shutdown")
def shutdown():
    if zkfp2 is not None:
        try:
            zkfp2.CloseDevice()
            zkfp2.Terminate()
        except Exception:
            pass
