# TTS Fingerprint Bridge

Local service that talks to the external USB fingerprint scanner
(ZKTeco ZK4500 or similar ZKFinger-SDK-compatible device) and exposes a
small HTTP API that the TTS kiosk/admin pages call directly from the
browser at `http://localhost:8001`.

This is the **external scanner** half of the two biometric options in the
system. The **built-in device sensor** half (Windows Hello, Touch ID,
Android fingerprint) is handled entirely inside the Next.js app via
WebAuthn and does not need this service at all — only run this if you're
using an external USB scanner as well.

## Requirements

- Windows PC (the ZKFinger SDK this wraps is Windows-only)
- Python 3.9+
- A ZK4500-class USB fingerprint scanner plugged in
- The ZKFinger SDK / driver installed (comes with the scanner, or
  downloadable from ZKTeco) — `pyzkfp` wraps this SDK's DLL.

## Setup

```bash
cd fingerprint-bridge
python -m venv venv
venv\Scripts\activate        # Windows
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8001
```

Leave this running on the kiosk/registration PC whenever the external
scanner option is in use. Visit `http://localhost:8001/health` to confirm
the scanner was detected (`"scannerReady": true`).

## How it's used

- **Enrollment** (Duty Officer Console → Register Trainee → "External USB
  Scanner"): the browser calls `POST /enroll` with `{ fingerId: <trainee
  id> }`. The bridge captures three scans, merges them into one template,
  registers it in the scanner's local match database under that finger ID,
  and returns the template so the main app can also store a backup copy in
  Supabase.
- **Scan-in** (Trainee Kiosk → "External Scanner"): the browser calls
  `POST /identify` with no body. The bridge waits for a scan, matches it
  1:N against every enrolled template, and returns the matched trainee ID
  and match score. The kiosk page then reports that result to the main app
  at `/api/external/scan`, which runs it through the same
  `BedCheckService` used by the built-in-device path.

## Notes

- The scanner's local match database (inside the SDK) is the
  authoritative copy used for actual 1:N matching — fast and works
  offline. Supabase holds a backup copy of each template so the bridge's
  local database can be rebuilt if the kiosk PC is ever replaced.
- Because matching happens locally on the kiosk PC, this bridge must run
  on the same machine the scanner is plugged into. Multiple scanning
  stations need one bridge instance each.
- If `pyzkfp` fails to import or no scanner is detected, the service still
  starts (so you can develop the rest of the app), but `/enroll` and
  `/identify` will return a 503 until a scanner is connected correctly.
