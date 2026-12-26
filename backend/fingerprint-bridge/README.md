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

## Supported scanners

Detected automatically (force one with `SCANNER=digitalpersona`, `hidclient` or `zk`):

1. **HID DigitalPersona U.are.U 4500**, using either:
   - the free [HID Authentication Device Client](https://digitalpersona.hidglobal.com/lite-client/)
     (`DPFPApi.dll` + `dpfj.dll`), or
   - HID's U.are.U SDK runtime (`dpfpdd.dll` + `dpfj.dll`), preferred if present.
     Set `DP_SDK_DIR` if it is in a non-standard folder.

   **Windows driver:** client 5.2.0 bundles a driver that Windows can reject
   (`0xE000024B` in `C:\Windows\DPINST.LOG`: `dpDevCtl.dll` does not match its
   signed catalog). If so, install HID's separate "DigitalPersona 4500 Non-WBF
   Driver". Do not turn off driver signature checks, and do not install the WBF
   (Windows Hello) driver.
2. **ZKTeco ZK4500-class** readers: install the ZKFinger SDK and `pip install pyzkfp`.

## Setup (Windows, Python 3.12)

Double-click `start-bedcheck.bat` in the project's top folder. It creates the
shared secret, installs anything missing and starts the backend and website.

**The backend runs this bridge itself.** When the backend starts it launches the
bridge (creating `venv` and installing `requirements.txt` on the first run),
restarts it if it stops, and stops it when the backend closes. Its output
appears in the backend's window prefixed `[bridge]`, and is kept in
`bridge.log`. When the backend reloads during development the bridge restarts
with it (a few seconds). If a bridge it started is somehow left running, the
next backend start reuses it instead of starting a second one.

Backend settings for this, in `backend/.env`:

| Name | Default | Purpose |
|---|---|---|
| `FINGERPRINT_BRIDGE_AUTOSTART` | `true` | `false` to start the bridge by hand with `start-bridge.bat` |
| `FINGERPRINT_BRIDGE_DIR` | `backend/fingerprint-bridge` | Where the bridge is |
| `FINGERPRINT_BRIDGE_PORT` | `8001` | Port the bridge listens on |

If a bridge started some other way is already on the port, the backend leaves
it alone. After changing `main.py`, restart the backend (close its window and
run `start-bedcheck.bat`) so the new code is loaded.

Visit `http://localhost:8001/health`: `"scannerReady": true` means the reader
was found; otherwise `detail` explains why. The bridge looks for a reader every
5 seconds, so it can be plugged in, or unplugged and replugged, at any time.

Settings, in `backend/fingerprint-bridge/.env` (git-ignored):

| Name | Default | Purpose |
|---|---|---|
| `FINGERPRINT_BRIDGE_SECRET` | generated | Must equal the value in `backend/.env` |
| `BACKEND_URL` | `http://localhost:4000` | Where to download fingerprints from |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Sites allowed to use the reader (comma-separated) |

The secret and fingerprints travel over `BACKEND_URL`, so use HTTPS if the
backend is on another machine.

## How it's used

- **Enrollment** (Duty Officer Console → Register Trainee): the browser calls
  `POST /enroll` with the trainee's ID. The bridge takes 5 presses of the same
  finger (lift, wait 1 second, place again), checks every press against the
  first, then checks the finished print against every enrolled trainee and
  refuses it (409) if it belongs to someone else. It returns the template
  signed for that trainee; the backend stores it only with a valid signature
  and a Duty Officer login. The browser then calls `POST /sync`.
- **Scan-in** (Trainee Kiosk): the browser gets a one-time
  challenge from the backend and passes it to `POST /identify`. The bridge
  matches the finger and signs the challenge, trainee ID and score. The backend
  records attendance only if the signature is valid and the challenge is unused.

## Notes

- The backend database is the master copy of all fingerprints. Bridges sync
  every minute and cache them in `templates.json` (git-ignored: biometric
  data), so a replacement kiosk PC or a second kiosk needs no re-enrollment.
- Each scanning station needs its own bridge, on the PC the reader is plugged into.
- Tests: `venv\Scripts\python -m unittest test_bridge` (no reader needed).
