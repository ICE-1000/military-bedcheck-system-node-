
from __future__ import annotations

import asyncio
import base64
import ctypes
import ctypes.wintypes as wintypes
import hashlib
import hmac
import json
import logging
import os
import threading
import time
import urllib.request
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("tts-fingerprint-bridge")

HERE = Path(__file__).resolve().parent
load_dotenv(HERE / ".env")
TEMPLATE_FILE = Path(os.environ.get("TEMPLATE_FILE", HERE / "templates.json"))
SCAN_TIMEOUT_MS = int(os.environ.get("SCAN_TIMEOUT_MS", "20000"))
BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:4000").rstrip("/")
BRIDGE_SECRET = os.environ.get("FINGERPRINT_BRIDGE_SECRET", "")
ALLOWED_ORIGINS = [
    o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()
]
SYNC_INTERVAL_S = 60
ENROLL_PRESSES = 5          # the Register Trainee page tells the Duty Officer to press 5 times
LIFT_PAUSE_S = 1.0          # finger off the reader between presses
MAX_ENROLL_PRESSES = 8      # extra presses allowed if the reader needs more to build a template
ZK_MATCH_SCORE = 50         # ZKFinger 1:1 score at or above which two prints are the same finger
RECONNECT_INTERVAL_S = 2  # how soon a newly plugged-in reader is picked up

class ScannerError(Exception):
    """A problem the person at the scanner can act on (shown in the UI)."""

class NoFinger(ScannerError):
    """Nobody touched the reader before the time limit."""

class ScanCancelled(ScannerError):
    """The waiting page went away, or an enrollment needs the reader."""

class NotInstalled(Exception):
    """The software for this kind of reader is not on this PC."""

class ScannerLost(ScannerError):
    """The reader was unplugged or stopped responding; reconnect before the next scan."""

class TemplateStore:
    def __init__(self, path: Path):
        self.path = path
        self.templates: dict[int, bytes] = {}
        if path.exists():
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                self.templates = {int(k): base64.b64decode(v) for k, v in raw.items()}
            except Exception as exc:
                logger.error("Could not read %s (%s); starting with no templates.", path, exc)

    def replace_all(self, templates: dict[int, bytes]) -> None:
        if templates == self.templates:
            return
        self.templates = templates
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps({str(k): base64.b64encode(v).decode("ascii") for k, v in templates.items()}),
            encoding="utf-8",
        )
        tmp.replace(self.path)

def _dp_err(code: int) -> int:
    return (0x05BA << 16) | code

DPFPDD_SUCCESS = 0
DPFPDD_E_MORE_DATA = _dp_err(0x0D)
DPFPDD_E_DEVICE_BUSY = _dp_err(0x1E)
DPFPDD_E_DEVICE_FAILURE = _dp_err(0x1F)
DPFJ_E_MORE_DATA = _dp_err(0x0D)
DPFJ_E_TOO_SMALL_AREA = _dp_err(0x66)

DPFPDD_IMG_FMT_ANSI381 = 0x001B0401
DPFPDD_IMG_PROC_DEFAULT = 0
DPFPDD_STATUS_FAILURE = 3
DPFJ_FID_ANSI_381_2004 = 0x001B0401
DPFJ_FMD_ANSI_378_2004 = 0x001B0001
DPFJ_PROBABILITY_ONE = 0x7FFFFFFF
DP_MATCH_THRESHOLD = DPFJ_PROBABILITY_ONE // 100000

DP_QUALITY_MESSAGES = {
    1 << 0: "No finger detected in time. Place the finger on the scanner and try again.",
    1 << 1: "Scan cancelled.",
    1 << 2: "No finger detected. Place the finger flat on the scanner.",
    1 << 3: "That does not look like a real finger.",
    1 << 4: "Finger too far left — centre it on the scanner.",
    1 << 5: "Finger too far right — centre it on the scanner.",
    1 << 6: "Finger too high — centre it on the scanner.",
    1 << 7: "Finger too low — centre it on the scanner.",
    1 << 8: "Finger too narrow — press the whole fingertip flat.",
    1 << 9: "Finger too short — press the whole fingertip flat.",
    1 << 10: "Scanned too slowly.",
    1 << 11: "Scanned too fast.",
    1 << 12: "Finger skewed — hold it straight.",
}

class DP_VER_INFO(ctypes.Structure):
    _fields_ = [("major", ctypes.c_int), ("minor", ctypes.c_int), ("maintenance", ctypes.c_int)]

class DP_HW_DESCR(ctypes.Structure):
    _fields_ = [
        ("vendor_name", ctypes.c_char * 128),
        ("product_name", ctypes.c_char * 128),
        ("serial_num", ctypes.c_char * 128),
    ]

class DP_HW_ID(ctypes.Structure):
    _fields_ = [("vendor_id", ctypes.c_ushort), ("product_id", ctypes.c_ushort)]

class DP_HW_VERSION(ctypes.Structure):
    _fields_ = [("hw_ver", DP_VER_INFO), ("fw_ver", DP_VER_INFO), ("bcd_revision", ctypes.c_ushort)]

class DP_DEV_INFO(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint),
        ("name", ctypes.c_char * 1024),
        ("descr", DP_HW_DESCR),
        ("id", DP_HW_ID),
        ("ver", DP_HW_VERSION),
        ("modality", ctypes.c_uint),
        ("technology", ctypes.c_uint),
    ]

class DP_CAPTURE_PARAM(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint),
        ("image_fmt", ctypes.c_uint),
        ("image_proc", ctypes.c_uint),
        ("image_res", ctypes.c_uint),
    ]

class DP_IMAGE_INFO(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint),
        ("width", ctypes.c_uint),
        ("height", ctypes.c_uint),
        ("res", ctypes.c_uint),
        ("bpp", ctypes.c_uint),
    ]

class DP_CAPTURE_RESULT(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint),
        ("success", ctypes.c_int),
        ("quality", ctypes.c_uint),
        ("score", ctypes.c_int),
        ("info", DP_IMAGE_INFO),
    ]

class DP_DEV_STATUS(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint),
        ("status", ctypes.c_uint),
        ("finger_detected", ctypes.c_int),
        ("data", ctypes.c_ubyte * 1),
    ]

def _load_dp_dll(name: str):
    candidates = []
    if os.environ.get("DP_SDK_DIR"):
        candidates.append(Path(os.environ["DP_SDK_DIR"]) / name)
    candidates.append(Path(name))  # System32 / PATH (where the U.are.U RTE installs it)
    for base in (
        r"C:\Program Files\DigitalPersona\U.are.U SDK\Windows\Lib\x64",
        r"C:\Program Files\DigitalPersona\Bin",
        r"C:\Program Files\HID Global\DigitalPersona\Bin",
        r"C:\Program Files\HID Global\Authentication Device Client",
    ):
        candidates.append(Path(base) / name)
    last: Optional[Exception] = None
    for c in candidates:
        try:
            return ctypes.CDLL(str(c))
        except OSError as exc:
            last = exc
    logger.debug("Last load error for %s: %s", name, last)
    raise NotInstalled(name)

class DpfjMatcher:

    cancel: Optional[threading.Event] = None  # set to stop waiting for a finger

    def __init__(self):
        self.fj = _load_dp_dll("dpfj.dll")
        u, pu = ctypes.c_uint, ctypes.POINTER(ctypes.c_uint)
        ub = ctypes.POINTER(ctypes.c_ubyte)
        self.fj.dpfj_create_fmd_from_fid.argtypes = [u, ub, u, u, ub, pu]
        self.fj.dpfj_start_enrollment.argtypes = [u]
        self.fj.dpfj_add_to_enrollment.argtypes = [u, ub, u, u]
        self.fj.dpfj_create_enrollment_fmd.argtypes = [ub, pu]
        self.fj.dpfj_compare.argtypes = [u, ub, u, u, u, ub, u, u, pu]
        for f in ("dpfj_create_fmd_from_fid", "dpfj_start_enrollment", "dpfj_add_to_enrollment",
                  "dpfj_create_enrollment_fmd", "dpfj_finish_enrollment", "dpfj_compare"):
            getattr(self.fj, f).restype = ctypes.c_int

    def _capture_fmd(self, fmd_type: int) -> bytes:
        raise NotImplementedError

    @contextmanager
    def _capturing(self):
        yield

    def _fmd_from_fid(self, fid, fid_size: int, fmd_type: int) -> bytes:
        fmd = (ctypes.c_ubyte * 4096)()
        fmd_size = ctypes.c_uint(len(fmd))
        rc = self.fj.dpfj_create_fmd_from_fid(DPFJ_FID_ANSI_381_2004, fid, fid_size,
                                              fmd_type, fmd, ctypes.byref(fmd_size))
        if rc == DPFJ_E_TOO_SMALL_AREA:
            raise ScannerError("Too little of the finger was scanned — press the whole fingertip flat.")
        if rc != DPFPDD_SUCCESS:
            raise ScannerError(f"Could not read features from the scan (error 0x{rc & 0xFFFFFFFF:08X}).")
        return bytes(fmd[: fmd_size.value])

    def _score(self, a: bytes, b: bytes) -> int:
        abuf = (ctypes.c_ubyte * len(a)).from_buffer_copy(a)
        bbuf = (ctypes.c_ubyte * len(b)).from_buffer_copy(b)
        score = ctypes.c_uint()
        rc = self.fj.dpfj_compare(DPFJ_FMD_ANSI_378_2004, abuf, len(a), 0,
                                  DPFJ_FMD_ANSI_378_2004, bbuf, len(b), 0, ctypes.byref(score))
        return score.value if rc == DPFPDD_SUCCESS else DPFJ_PROBABILITY_ONE

    def enroll(self) -> bytes:
        rc = self.fj.dpfj_start_enrollment(DPFJ_FMD_ANSI_378_2004)
        if rc != DPFPDD_SUCCESS:
            raise ScannerError(f"Could not start enrollment (error 0x{rc & 0xFFFFFFFF:08X}).")
        try:
            with self._capturing():
                template: Optional[bytes] = None
                presses = 0
                while presses < ENROLL_PRESSES or template is None:
                    if presses >= MAX_ENROLL_PRESSES:
                        raise ScannerError("The presses were not consistent enough. Use the same finger every time and start again.")
                    enroll_phase("place")
                    logger.info("Enrollment press %d — waiting for finger…", presses + 1)
                    fmd = self._capture_fmd(DPFJ_FMD_ANSI_378_2004)
                    presses += 1
                    note_enroll_scan()
                    if template is None:
                        buf = (ctypes.c_ubyte * len(fmd)).from_buffer_copy(fmd)
                        rc = self.fj.dpfj_add_to_enrollment(DPFJ_FMD_ANSI_378_2004, buf, len(fmd), 0)
                        if rc == DPFPDD_SUCCESS:
                            out = (ctypes.c_ubyte * 8192)()
                            out_size = ctypes.c_uint(len(out))
                            rc = self.fj.dpfj_create_enrollment_fmd(out, ctypes.byref(out_size))
                            if rc != DPFPDD_SUCCESS:
                                raise ScannerError(f"Could not build the template (error 0x{rc & 0xFFFFFFFF:08X}).")
                            template = bytes(out[: out_size.value])
                        elif rc != DPFJ_E_MORE_DATA:
                            raise ScannerError(f"Press {presses} was rejected (error 0x{rc & 0xFFFFFFFF:08X}). Start again.")
                    elif self._score(fmd, template) >= DP_MATCH_THRESHOLD:
                        raise ScannerError(f"Press {presses} did not match the earlier presses. Use the same finger every time and start again.")
                    if presses < ENROLL_PRESSES or template is None:
                        lift_pause()
                return template
        finally:
            self.fj.dpfj_finish_enrollment()

    def find_duplicate(self, template: bytes, templates: dict[int, bytes]) -> Optional[int]:
        best_id, best = None, DP_MATCH_THRESHOLD
        for trainee_id, tmpl in templates.items():
            score = self._score(template, tmpl)
            if score < best:
                best_id, best = trainee_id, score
        return best_id

    def identify(self, templates: dict[int, bytes]) -> tuple[Optional[int], int]:
        with self._capturing():
            probe = self._capture_fmd(DPFJ_FMD_ANSI_378_2004)
        pbuf = (ctypes.c_ubyte * len(probe)).from_buffer_copy(probe)
        best_id, best = None, DPFJ_PROBABILITY_ONE
        for trainee_id, tmpl in templates.items():
            tbuf = (ctypes.c_ubyte * len(tmpl)).from_buffer_copy(tmpl)
            score = ctypes.c_uint()
            rc = self.fj.dpfj_compare(DPFJ_FMD_ANSI_378_2004, pbuf, len(probe), 0,
                                      DPFJ_FMD_ANSI_378_2004, tbuf, len(tmpl), 0, ctypes.byref(score))
            if rc == DPFPDD_SUCCESS and score.value < best:
                best_id, best = trainee_id, score.value
        if best_id is None or best >= DP_MATCH_THRESHOLD:
            return None, 0
        return best_id, round(100 - 60 * best / DP_MATCH_THRESHOLD)

class DigitalPersonaScanner(DpfjMatcher):
    name = "HID DigitalPersona U.are.U"

    def __init__(self):
        self.dd = _load_dp_dll("dpfpdd.dll")
        super().__init__()
        u, pu = ctypes.c_uint, ctypes.POINTER(ctypes.c_uint)
        ub = ctypes.POINTER(ctypes.c_ubyte)
        self.dd.dpfpdd_init.restype = ctypes.c_int
        self.dd.dpfpdd_query_devices.argtypes = [pu, ctypes.POINTER(DP_DEV_INFO)]
        self.dd.dpfpdd_open.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_void_p)]
        self.dd.dpfpdd_close.argtypes = [ctypes.c_void_p]
        self.dd.dpfpdd_capture.argtypes = [
            ctypes.c_void_p, ctypes.POINTER(DP_CAPTURE_PARAM), u,
            ctypes.POINTER(DP_CAPTURE_RESULT), pu, ub,
        ]
        self.dd.dpfpdd_get_device_capabilities.argtypes = [ctypes.c_void_p, pu]
        self.dd.dpfpdd_get_device_capabilities.restype = ctypes.c_int
        self.dd.dpfpdd_get_device_status.argtypes = [ctypes.c_void_p, ctypes.POINTER(DP_DEV_STATUS)]
        for f in ("dpfpdd_init", "dpfpdd_exit", "dpfpdd_query_devices", "dpfpdd_open",
                  "dpfpdd_close", "dpfpdd_capture", "dpfpdd_get_device_status"):
            getattr(self.dd, f).restype = ctypes.c_int

        rc = self.dd.dpfpdd_init()
        if rc != DPFPDD_SUCCESS:
            raise RuntimeError(f"dpfpdd_init failed (0x{rc & 0xFFFFFFFF:08X})")
        self.dev = ctypes.c_void_p()
        self.device_name = ""
        self.image_buf = (ctypes.c_ubyte * (1024 * 1024))()
        try:
            self._open()
        except Exception:
            self.dd.dpfpdd_exit()  # leave the driver clean for the next retry
            raise

    def alive(self) -> bool:
        status = DP_DEV_STATUS(size=ctypes.sizeof(DP_DEV_STATUS))
        rc = self.dd.dpfpdd_get_device_status(self.dev, ctypes.byref(status))
        if rc == DPFPDD_E_DEVICE_BUSY:
            return True
        return rc == DPFPDD_SUCCESS and status.status != DPFPDD_STATUS_FAILURE

    def _open(self) -> None:
        count = ctypes.c_uint(8)
        infos = (DP_DEV_INFO * 8)()
        for i in infos:
            i.size = ctypes.sizeof(DP_DEV_INFO)
        rc = self.dd.dpfpdd_query_devices(ctypes.byref(count), infos)
        if rc != DPFPDD_SUCCESS:
            raise RuntimeError(f"dpfpdd_query_devices failed (0x{rc & 0xFFFFFFFF:08X})")
        if count.value == 0:
            raise RuntimeError("No U.are.U reader found. Is the scanner plugged in?")
        info = infos[0]
        rc = self.dd.dpfpdd_open(info.name, ctypes.byref(self.dev))
        if rc != DPFPDD_SUCCESS:
            raise RuntimeError(f"Could not open the reader (0x{rc & 0xFFFFFFFF:08X})")
        self.device_name = info.descr.product_name.decode(errors="replace") or "U.are.U reader"
        self.resolution = self._pick_resolution()
        logger.info("Opened %s (VID %04X PID %04X)", self.device_name, info.id.vendor_id, info.id.product_id)

    def _pick_resolution(self) -> int:
        caps = (ctypes.c_uint * 64)()
        caps[0] = ctypes.sizeof(caps)
        if self.dd.dpfpdd_get_device_capabilities(self.dev, caps) != DPFPDD_SUCCESS:
            return 500
        supported = [r for r in caps[12 : 12 + min(caps[11], 16)] if 300 <= r <= 1000]
        return 500 if 500 in supported or not supported else supported[0]

    def _capture_fmd(self, fmd_type: int) -> bytes:
        param = DP_CAPTURE_PARAM(ctypes.sizeof(DP_CAPTURE_PARAM), DPFPDD_IMG_FMT_ANSI381,
                                 DPFPDD_IMG_PROC_DEFAULT, self.resolution)
        result = DP_CAPTURE_RESULT()
        result.size = ctypes.sizeof(DP_CAPTURE_RESULT)
        result.info.size = ctypes.sizeof(DP_IMAGE_INFO)
        img_size = ctypes.c_uint(len(self.image_buf))
        rc = self.dd.dpfpdd_capture(self.dev, ctypes.byref(param), SCAN_TIMEOUT_MS,
                                    ctypes.byref(result), ctypes.byref(img_size), self.image_buf)
        if rc == DPFPDD_E_DEVICE_FAILURE:
            raise ScannerLost("The scanner stopped responding. Unplug it, plug it back in and try again.")
        if rc != DPFPDD_SUCCESS:
            if not self.alive():
                raise ScannerLost("The scanner was disconnected. Plug it back in and try again.")
            raise ScannerError(f"Capture failed (error 0x{rc & 0xFFFFFFFF:08X}).")
        if not result.success or result.quality != 0:
            if result.quality & 1:
                raise NoFinger(DP_QUALITY_MESSAGES[1])
            for bit, msg in DP_QUALITY_MESSAGES.items():
                if result.quality & bit:
                    raise ScannerError(msg)
            raise ScannerError("Poor quality scan — please try again.")

        return self._fmd_from_fid(self.image_buf, img_size.value, fmd_type)

    def close(self) -> None:
        try:
            self.dd.dpfpdd_close(self.dev)
            self.dd.dpfpdd_exit()
        except Exception:
            pass

class DATA_BLOB(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]

WNDPROC = ctypes.WINFUNCTYPE(
    ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
)

class HidClientScanner(DpfjMatcher):

    name = "HID DigitalPersona U.are.U 4500"
    PRIORITY_LOW = 3  # works while the browser, not the bridge, is the active window
    SAMPLE_TYPE_IMAGE = 0  # confirmed on a real 4500: the only type dpfj_dp_fid_convert can read
    WM_READER = 0x8001
    EV_COMPLETED, EV_ERROR, EV_DISCONNECT, EV_RECONNECT, EV_QUALITY = range(5)

    def __init__(self):
        self.api = _load_dp_dll("DPFPApi.dll")
        super().__init__()
        ub, pu = ctypes.POINTER(ctypes.c_ubyte), ctypes.POINTER(ctypes.c_uint)
        ulong = ctypes.c_ulong
        self.fj.dpfj_dp_fid_convert.argtypes = [
            ub, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint, ub, pu,
        ]
        self.fj.dpfj_dp_fid_convert.restype = ctypes.c_int
        self.api.DPFPEnumerateDevices.argtypes = [ctypes.POINTER(ulong), ctypes.POINTER(ctypes.c_void_p)]
        self.api.DPFPBufferFree.argtypes = [ctypes.c_void_p]
        self.api.DPFPBufferFree.restype = None
        self.api.DPFPCreateAcquisition.argtypes = [
            ctypes.c_int, ctypes.c_void_p, ulong, wintypes.HWND, wintypes.UINT, ctypes.POINTER(ulong),
        ]
        for f in ("DPFPStartAcquisition", "DPFPStopAcquisition", "DPFPDestroyAcquisition"):
            getattr(self.api, f).argtypes = [ulong]
        for f in ("DPFPInit", "DPFPEnumerateDevices", "DPFPCreateAcquisition", "DPFPStartAcquisition",
                  "DPFPStopAcquisition", "DPFPDestroyAcquisition"):
            getattr(self.api, f).restype = ctypes.c_long

        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.user32.CreateWindowExW.restype = wintypes.HWND
        self.user32.CreateWindowExW.argtypes = [
            wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
            ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
            wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
        ]
        self.user32.DestroyWindow.argtypes = [wintypes.HWND]
        self.user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_void_p]
        self.user32.SetWindowLongPtrW.restype = ctypes.c_void_p
        self.user32.DefWindowProcW.argtypes = [
            wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
        ]
        self.user32.DefWindowProcW.restype = ctypes.c_ssize_t
        self._events: list[tuple[int, object]] = []

        self._check(self.api.DPFPInit(), "Could not reach the HID Authentication Device Service")
        try:
            if self._reader_count() == 0:
                raise RuntimeError(
                    "No U.are.U reader found. Plug it in; if it is plugged in, its Windows driver is missing."
                )
        except Exception:
            self.api.DPFPTerm()
            raise
        self.device_name = "U.are.U reader"

    @staticmethod
    def _check(hr: int, what: str) -> None:
        if hr < 0:
            raise RuntimeError(f"{what} (0x{hr & 0xFFFFFFFF:08X}).")

    def _reader_count(self) -> int:
        count, ids = ctypes.c_ulong(), ctypes.c_void_p()
        hr = self.api.DPFPEnumerateDevices(ctypes.byref(count), ctypes.byref(ids))
        self._check(hr, "Could not list fingerprint readers")
        if ids:
            self.api.DPFPBufferFree(ids)
        return count.value

    def alive(self) -> bool:
        try:
            return self._reader_count() > 0
        except RuntimeError:
            return False

    def _on_message(self, hwnd, msg, wparam, lparam):
        if msg != self.WM_READER:
            return self.user32.DefWindowProcW(hwnd, msg, wparam, lparam)
        value: object = lparam
        if wparam == self.EV_COMPLETED:
            blob = ctypes.cast(lparam, ctypes.POINTER(DATA_BLOB)).contents if lparam else None
            value = ctypes.string_at(blob.pbData, blob.cbData) if blob and blob.cbData else b""
        self._events.append((wparam, value))
        return 0

    @contextmanager
    def _capturing(self):
        self._events.clear()
        proc = WNDPROC(self._on_message)  # must stay referenced while the window exists
        hwnd = self.user32.CreateWindowExW(0, "STATIC", "TTS fingerprint bridge", 0, 0, 0, 0, 0,
                                           None, None, None, None)
        if not hwnd:
            raise RuntimeError("Could not create the scanner window.")
        operation = ctypes.c_ulong()
        created = False
        try:
            self.user32.SetWindowLongPtrW(hwnd, -4, ctypes.cast(proc, ctypes.c_void_p))  # GWLP_WNDPROC
            any_reader = (ctypes.c_ubyte * 16)()  # GUID_NULL
            self._check(
                self.api.DPFPCreateAcquisition(self.PRIORITY_LOW, any_reader, self.SAMPLE_TYPE_IMAGE,
                                               hwnd, self.WM_READER, ctypes.byref(operation)),
                "Could not subscribe to the reader",
            )
            created = True
            self._check(self.api.DPFPStartAcquisition(operation), "Could not start scanning")
            yield
        finally:
            if created:
                self.api.DPFPStopAcquisition(operation)
                self.api.DPFPDestroyAcquisition(operation)
            self.user32.DestroyWindow(hwnd)
            self._events.clear()

    def _next_sample(self) -> bytes:
        deadline = time.monotonic() + SCAN_TIMEOUT_MS / 1000
        msg = wintypes.MSG()
        while time.monotonic() < deadline:
            if self.cancel is not None and self.cancel.is_set():
                raise ScanCancelled("Scan cancelled.")
            while self.user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
                self.user32.DispatchMessageW(ctypes.byref(msg))
            while self._events:
                event, value = self._events.pop(0)
                if event == self.EV_COMPLETED and value:
                    return value
                if event == self.EV_DISCONNECT:
                    raise ScannerLost("The scanner was disconnected. Plug it back in and try again.")
                if event == self.EV_ERROR:
                    raise ScannerError(f"Capture failed (error 0x{value & 0xFFFFFFFF:08X}).")
                if event == self.EV_QUALITY and value:
                    logger.info("Reader reported scan quality code %s", value)
            time.sleep(0.02)
        raise NoFinger(DP_QUALITY_MESSAGES[1])

    def _capture_fmd(self, fmd_type: int) -> bytes:
        sample = self._next_sample()
        raw = (ctypes.c_ubyte * len(sample)).from_buffer_copy(sample)
        fid = (ctypes.c_ubyte * (1024 * 1024))()
        fid_size = ctypes.c_uint(len(fid))
        rc = self.fj.dpfj_dp_fid_convert(raw, len(sample), DPFJ_FID_ANSI_381_2004, 500, 0,
                                         fid, ctypes.byref(fid_size))
        if rc != DPFPDD_SUCCESS:
            raise ScannerError(
                f"Could not read the scan (error 0x{rc & 0xFFFFFFFF:08X}, {len(sample)} bytes)."
            )
        return self._fmd_from_fid(fid, fid_size.value, fmd_type)

    def close(self) -> None:
        try:
            self.api.DPFPTerm()
        except Exception:
            pass

class ZKScanner:
    name = "ZKTeco ZKFinger"

    def __init__(self):
        from pyzkfp import ZKFP2

        self.z = ZKFP2()
        self.z.Init()
        if self.z.GetDeviceCount() == 0:
            raise RuntimeError("No ZK scanner detected. Is it plugged in?")
        self.z.OpenDevice(0)
        self.device_name = "ZK fingerprint reader"
        self._loaded: dict[int, bytes] = {}
        self.cancel: Optional[threading.Event] = None

    def alive(self) -> bool:
        return self.z.GetDeviceCount() > 0

    def _acquire(self):
        deadline = time.monotonic() + SCAN_TIMEOUT_MS / 1000
        while time.monotonic() < deadline:
            if self.cancel is not None and self.cancel.is_set():
                raise ScanCancelled("Scan cancelled.")
            capture = self.z.AcquireFingerprint()
            if capture is not None:
                return capture[0]
            time.sleep(0.1)
        raise NoFinger("No finger detected in time. Place the finger on the scanner and try again.")

    def enroll(self) -> bytes:
        captures = []
        for i in range(ENROLL_PRESSES):
            enroll_phase("place")
            captures.append(self._acquire())
            note_enroll_scan()
            if i < ENROLL_PRESSES - 1:
                lift_pause()
        merged, _ = self.z.DBMerge(*captures[:3])
        for n, capture in enumerate(captures[3:], start=4):
            if self.z.DBMatch(merged, capture) < ZK_MATCH_SCORE:
                raise ScannerError(f"Press {n} did not match the earlier presses. Use the same finger every time and start again.")
        return bytes(merged)

    def find_duplicate(self, template: bytes, templates: dict[int, bytes]) -> Optional[int]:
        best_id, best = None, ZK_MATCH_SCORE - 1
        for trainee_id, tmpl in templates.items():
            score = self.z.DBMatch(tmpl, template)
            if score > best:
                best_id, best = trainee_id, score
        return best_id

    def identify(self, templates: dict[int, bytes]) -> tuple[Optional[int], int]:
        if templates != self._loaded:  # the SDK's match DB lives in memory
            self.z.DBClear()
            for tid, tmpl in templates.items():
                self.z.DBAdd(tid, tmpl)
            self._loaded = dict(templates)
        finger_id, score = self.z.DBIdentify(self._acquire())
        if not finger_id:
            return None, 0
        return int(finger_id), int(score)

    def close(self) -> None:
        try:
            self.z.CloseDevice()
            self.z.Terminate()
        except Exception:
            pass

store = TemplateStore(TEMPLATE_FILE)
scan_lock = threading.Lock()
enroll_state = {"active": False, "scans": 0, "phase": "place"}

def note_enroll_scan() -> None:
    enroll_state["scans"] += 1

def enroll_phase(phase: str) -> None:
    enroll_state["phase"] = phase  # "place" a finger, or "lift" it off

def lift_pause() -> None:
    enroll_phase("lift")
    time.sleep(LIFT_PAUSE_S)
sync_lock = threading.Lock()
waiting_identify: Optional[threading.Event] = None  # cancels the scan page's current wait
stopping = threading.Event()
sync_error: Optional[str] = "Not synced yet."
scanner = None
scanner_detail = ""

def connect_scanner() -> None:
    global scanner, scanner_detail
    previous = scanner_detail
    wanted = os.environ.get("SCANNER", "").lower()
    backends = [("digitalpersona", DigitalPersonaScanner), ("hidclient", HidClientScanner), ("zk", ZKScanner)]
    errors = []
    for key, cls in backends:
        if wanted and wanted != key:
            continue
        try:
            scanner = cls()
            scanner_detail = f"{cls.name}: {scanner.device_name}"
            logger.info("Scanner ready — %s", scanner_detail)
            return
        except (ImportError, NotInstalled):
            continue  # that vendor's software is not on this PC
        except Exception as exc:  # hardware/driver dependent
            errors.append(f"{cls.name}: {exc}")
    scanner = None
    scanner_detail = " | ".join(errors) or "No reader software found. Install the HID Authentication Device Client."
    if scanner_detail != previous:  # retried every few seconds; log only changes
        logger.warning("No fingerprint scanner available. %s", scanner_detail)

def drop_scanner(reason: str) -> None:
    global scanner, scanner_detail
    if scanner is not None:
        scanner.close()
    scanner = None
    scanner_detail = reason
    logger.warning(reason)

def sync_templates() -> bool:
    global sync_error
    with sync_lock:
        try:
            if not BRIDGE_SECRET:
                raise RuntimeError("FINGERPRINT_BRIDGE_SECRET is not set. Start with start-bedcheck.bat.")
            req = urllib.request.Request(
                f"{BACKEND_URL}/api/external/templates", headers={"X-Bridge-Secret": BRIDGE_SECRET}
            )
            with urllib.request.urlopen(req, timeout=10) as res:
                rows = json.load(res)["templates"]
            store.replace_all({int(r["traineeId"]): base64.b64decode(r["templateData"]) for r in rows})
            sync_error = None
            return True
        except Exception as exc:
            if str(exc) != sync_error:
                logger.warning("Could not sync fingerprints from the backend: %s", exc)
            sync_error = str(exc)
            return False

def watch_scanner() -> None:
    while not stopping.wait(RECONNECT_INTERVAL_S):
        if not scan_lock.acquire(blocking=False):
            continue  # a scan is in progress
        try:
            if scanner is not None and not scanner.alive():
                drop_scanner("The scanner was disconnected. Plug it back in.")
            if scanner is None:
                connect_scanner()
        except Exception:
            logger.exception("Scanner check failed")
        finally:
            scan_lock.release()

def watch_templates() -> None:
    while True:
        delay = SYNC_INTERVAL_S if sync_templates() else 5
        if stopping.wait(delay):
            return

@asynccontextmanager
async def lifespan(_app: FastAPI):
    with scan_lock:
        connect_scanner()
    threading.Thread(target=watch_scanner, daemon=True).start()
    threading.Thread(target=watch_templates, daemon=True).start()
    yield
    stopping.set()
    if scanner is not None:
        scanner.close()

app = FastAPI(title="TTS Fingerprint Bridge", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

class IdentifyRequest(BaseModel):
    challenge: str = Field(pattern="^[0-9a-f]{64}$")

class EnrollRequest(BaseModel):
    traineeId: int = Field(gt=0)

class EnrollResponse(BaseModel):
    templateBase64: str
    signature: str  # proves to the backend this print passed the duplicate check here

class IdentifyResponse(BaseModel):
    traineeId: Optional[int] = None
    score: Optional[int] = None
    signature: Optional[str] = None
    code: Optional[str] = None  # TIMEOUT, CANCELLED or EMPTY: nothing was scanned; LOST: reader unplugged
    error: Optional[str] = None

def require_scanner():
    if scanner is None:
        with scan_lock:
            if scanner is None:
                connect_scanner()  # retry, in case it was plugged in after startup
    if scanner is None:
        raise HTTPException(status_code=503, detail=f"Fingerprint scanner not available. {scanner_detail}")
    return scanner

@app.get("/health")
def health():
    return {
        "ok": True,
        "scannerReady": scanner is not None,
        "scanner": scanner.name if scanner else None,
        "detail": scanner_detail,
        "enrolled": len(store.templates),
        "secretSet": bool(BRIDGE_SECRET),
        "syncError": sync_error,
        "enrolling": enroll_state["active"],
        "enrollScans": enroll_state["scans"],
        "enrollPhase": enroll_state["phase"],
        "enrollPresses": ENROLL_PRESSES,
    }

@app.post("/sync")
def sync():
    return {"ok": sync_templates(), "enrolled": len(store.templates)}

def enroll_signature(trainee_id: int, template: bytes) -> str:
    digest = hashlib.sha256(template).hexdigest()
    return hmac.new(BRIDGE_SECRET.encode(), f"enroll:{trainee_id}:{digest}".encode(), hashlib.sha256).hexdigest()

@app.post("/enroll", response_model=EnrollResponse)
def enroll(req: EnrollRequest):
    if not BRIDGE_SECRET:
        raise HTTPException(status_code=503, detail="Bridge is not set up. Start it with start-bedcheck.bat.")
    s = require_scanner()
    if not sync_templates():
        raise HTTPException(status_code=503, detail=f"Could not check the existing fingerprints: {sync_error}")
    if waiting_identify is not None:
        waiting_identify.set()  # the scan page listens constantly; a Duty Officer goes first
    if not scan_lock.acquire(timeout=3):
        raise HTTPException(status_code=409, detail="The scanner is busy with another scan.")
    try:
        s.cancel = None
        enroll_state.update(active=True, scans=0, phase="place")
        template = s.enroll()
        logger.info("Captured a %d-byte template", len(template))
        others = {tid: t for tid, t in store.templates.items() if tid != req.traineeId}
        duplicate = s.find_duplicate(template, others)
        if duplicate is not None:
            logger.warning("Enrollment for trainee %s refused: same finger as trainee %s", req.traineeId, duplicate)
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "DUPLICATE",
                    "traineeId": duplicate,
                    "message": "This fingerprint is already enrolled to another trainee.",
                },
            )
        return EnrollResponse(
            templateBase64=base64.b64encode(template).decode("ascii"),
            signature=enroll_signature(req.traineeId, template),
        )
    except HTTPException:
        raise
    except ScannerLost as exc:
        drop_scanner(str(exc))
        raise HTTPException(status_code=503, detail=str(exc))
    except ScannerError as exc:
        logger.warning("Enrollment not completed: %s", exc)
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        logger.exception("Enrollment failed")
        raise HTTPException(status_code=500, detail=f"Enrollment failed: {exc}")
    finally:
        enroll_state["active"] = False
        scan_lock.release()

@app.post("/identify", response_model=IdentifyResponse)
async def identify(req: IdentifyRequest, request: Request):
    cancel = threading.Event()
    scan = asyncio.ensure_future(run_in_threadpool(run_identify, req, cancel))
    while not scan.done():
        await asyncio.wait({scan}, timeout=0.25)
        if not scan.done() and await request.is_disconnected():
            cancel.set()
    return scan.result()

def run_identify(req: IdentifyRequest, cancel: threading.Event) -> IdentifyResponse:
    global waiting_identify
    if not BRIDGE_SECRET:
        raise HTTPException(status_code=503, detail="Bridge is not set up. Start it with start-bedcheck.bat.")
    s = require_scanner()
    if not store.templates:
        sync_templates()
    if not store.templates:
        return IdentifyResponse(error="No fingerprints have been enrolled yet.", code="EMPTY")
    if not scan_lock.acquire(timeout=1):
        raise HTTPException(status_code=409, detail="The scanner is busy with another scan.")
    try:
        s.cancel = waiting_identify = cancel
        trainee_id, score = s.identify(store.templates)
        if trainee_id is None:
            return IdentifyResponse(error="Fingerprint not recognised.")
        signature = hmac.new(
            BRIDGE_SECRET.encode(), f"scan:{req.challenge}:{trainee_id}:{score}".encode(), hashlib.sha256
        ).hexdigest()
        return IdentifyResponse(traineeId=trainee_id, score=score, signature=signature)
    except ScannerLost as exc:
        drop_scanner(str(exc))
        return IdentifyResponse(error=str(exc), code="LOST")
    except NoFinger as exc:
        if not s.alive():
            drop_scanner("The scanner was disconnected. Plug it back in.")
            return IdentifyResponse(error=scanner_detail, code="LOST")
        return IdentifyResponse(error=str(exc), code="TIMEOUT")
    except ScanCancelled as exc:
        return IdentifyResponse(error=str(exc), code="CANCELLED")
    except ScannerError as exc:
        return IdentifyResponse(error=str(exc))
    except Exception as exc:
        logger.exception("Identify failed")
        raise HTTPException(status_code=500, detail=f"Identify failed: {exc}")
    finally:
        waiting_identify = None
        scan_lock.release()
