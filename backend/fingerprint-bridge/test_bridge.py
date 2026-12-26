import base64
import ctypes
import hashlib
import hmac
import json
import os
import tempfile
import threading
import unittest
from unittest import mock
from http.server import BaseHTTPRequestHandler, HTTPServer

SECRET = "test-secret"
ROWS = [{"traineeId": 7, "templateData": base64.b64encode(b"finger-7").decode()}]

class FakeBackend(BaseHTTPRequestHandler):
    def do_GET(self):
        ok = self.headers.get("X-Bridge-Secret") == SECRET
        self.send_response(200 if ok else 401)
        self.end_headers()
        self.wfile.write(json.dumps({"templates": ROWS} if ok else {}).encode())

    def log_message(self, *_):
        pass

server = HTTPServer(("127.0.0.1", 0), FakeBackend)
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ.update(
    FINGERPRINT_BRIDGE_SECRET=SECRET,
    BACKEND_URL=f"http://127.0.0.1:{server.server_port}",
    TEMPLATE_FILE=os.path.join(tempfile.mkdtemp(), "templates.json"),
)

import main  # noqa: E402

class FakeReader:
    name = device_name = "Fake reader"
    finger = b"finger-7"
    lost = False

    def alive(self):
        return not self.lost

    def enroll(self):
        return self.finger

    def find_duplicate(self, template, templates):
        return next((i for i, t in templates.items() if t == template), None)

    def identify(self, templates):
        if self.lost:
            raise main.ScannerLost("The scanner was disconnected.")
        return next(((i, 95) for i, t in templates.items() if t == self.finger), (None, 0))

    def close(self):
        pass

class BridgeTest(unittest.TestCase):
    def setUp(self):
        main.scanner = FakeReader()
        self.assertTrue(main.sync_templates())
        self.request = main.IdentifyRequest(challenge="a" * 64)

    def test_match_is_signed(self):
        res = main.run_identify(self.request, threading.Event())
        expected = hmac.new(SECRET.encode(), f"scan:{'a' * 64}:7:95".encode(), hashlib.sha256).hexdigest()
        self.assertEqual((res.traineeId, res.score, res.signature), (7, 95, expected))

    def test_unknown_finger_is_not_signed(self):
        main.scanner.finger = b"stranger"
        res = main.run_identify(self.request, threading.Event())
        self.assertIsNone(res.traineeId)
        self.assertIsNone(res.signature)

    def test_enroll_does_not_store_locally(self):
        main.scanner.finger = b"stranger"
        self.assertEqual(base64.b64decode(main.enroll(main.EnrollRequest(traineeId=9)).templateBase64), b"stranger")
        self.assertEqual(main.store.templates, {7: b"finger-7"})

    def test_enrolment_is_signed_for_that_trainee(self):
        main.scanner.finger = b"stranger"
        res = main.enroll(main.EnrollRequest(traineeId=9))
        digest = hashlib.sha256(b"stranger").hexdigest()
        expected = hmac.new(SECRET.encode(), f"enroll:9:{digest}".encode(), hashlib.sha256).hexdigest()
        self.assertEqual(res.signature, expected)

    def test_finger_enrolled_to_someone_else_is_refused(self):
        with self.assertRaises(main.HTTPException) as caught:
            main.enroll(main.EnrollRequest(traineeId=9))  # finger-7 belongs to trainee 7
        self.assertEqual(caught.exception.status_code, 409)
        self.assertEqual(caught.exception.detail["code"], "DUPLICATE")
        self.assertEqual(caught.exception.detail["traineeId"], 7)

    def test_re_enrolling_the_same_trainee_is_allowed(self):
        res = main.enroll(main.EnrollRequest(traineeId=7))
        self.assertEqual(base64.b64decode(res.templateBase64), b"finger-7")

    def test_unplugged_reader_is_dropped(self):
        main.scanner.lost = True
        res = main.run_identify(self.request, threading.Event())
        self.assertIn("disconnected", res.error)
        self.assertEqual(res.code, "LOST")
        self.assertIsNone(main.scanner)

    def test_unplugged_while_waiting_for_a_finger(self):
        reader = main.scanner

        def pulled_out(_templates):
            reader.lost = True
            raise main.NoFinger("No finger detected.")

        reader.identify = pulled_out
        res = main.run_identify(self.request, threading.Event())
        self.assertEqual(res.code, "LOST")
        self.assertIsNone(main.scanner)

    def test_reader_plugged_in_later_is_picked_up(self):
        main.scanner = None
        with mock.patch.object(main, "connect_scanner", side_effect=lambda: setattr(main, "scanner", FakeReader())):
            res = main.run_identify(self.request, threading.Event())
        self.assertEqual(res.traineeId, 7)

    def test_failed_sync_keeps_cached_fingerprints(self):
        main.BRIDGE_SECRET = "wrong"
        try:
            self.assertFalse(main.sync_templates())
        finally:
            main.BRIDGE_SECRET = SECRET
        self.assertEqual(main.TemplateStore(main.TEMPLATE_FILE).templates, {7: b"finger-7"})

class FakeHidApi:

    def __init__(self, events):
        self.events, self.calls, self.keep = events, [], []

    def DPFPCreateAcquisition(self, _priority, _reader, _type, hwnd, message, operation):
        self.hwnd, self.message = hwnd, message
        self.sample_type = _type
        return 0

    def DPFPStartAcquisition(self, _operation):
        for event, data in self.events:
            value = data
            if isinstance(data, bytes):
                buf = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
                blob = main.DATA_BLOB(len(data), buf)
                self.keep += [buf, blob]
                value = ctypes.addressof(blob)
            post = ctypes.windll.user32.PostMessageW
            post.argtypes = [main.wintypes.HWND, main.wintypes.UINT, main.wintypes.WPARAM, main.wintypes.LPARAM]
            post(self.hwnd, self.message, event, value)
        return 0

    def DPFPStopAcquisition(self, _operation):
        self.calls.append("stop")
        return 0

    def DPFPDestroyAcquisition(self, _operation):
        self.calls.append("destroy")
        return 0

def hid_client_installed():
    try:
        main._load_dp_dll("DPFPApi.dll")
        main._load_dp_dll("dpfj.dll")
        return True
    except main.NotInstalled:
        return False

@unittest.skipUnless(hid_client_installed(), "HID Authentication Device Client is not installed")
class HidClientTest(unittest.TestCase):
    def scanner(self, events):
        original = main.HidClientScanner._reader_count
        main.HidClientScanner._reader_count = lambda _self: 1
        try:
            s = main.HidClientScanner()
        finally:
            main.HidClientScanner._reader_count = original
        self.addCleanup(s.close)
        s.real_api, s.api = s.api, FakeHidApi(events)
        self.addCleanup(lambda: setattr(s, "api", s.real_api))
        return s

    def test_samples_arrive_in_order(self):
        s = self.scanner([(5, 0), (0, b"scan-1"), (6, 0), (0, b"scan-2")])
        with s._capturing():
            self.assertEqual([s._next_sample(), s._next_sample()], [b"scan-1", b"scan-2"])
        self.assertEqual(s.api.calls, ["stop", "destroy"])
        self.assertEqual(s.api.sample_type, 0)  # other types never deliver a usable image

    def test_enrollment_can_interrupt_a_waiting_scan(self):
        s = self.scanner([])
        s.cancel = threading.Event()
        threading.Timer(0.2, s.cancel.set).start()
        with self.assertRaises(main.ScanCancelled), s._capturing():
            s._next_sample()

    def test_unplugging_mid_scan(self):
        s = self.scanner([(2, 0)])
        with self.assertRaises(main.ScannerLost), s._capturing():
            s._next_sample()

    def test_unreadable_sample_is_rejected(self):
        s = self.scanner([(0, b"not a fingerprint")])
        with self.assertRaises(main.ScannerError):
            s.identify({7: b"x"})

    def test_real_service_accepts_subscription(self):
        s = self.scanner([])
        s.api = s.real_api
        with s._capturing():
            pass

class FakeFj:

    def __init__(self):
        self.added = 0

    def dpfj_start_enrollment(self, _fmt):
        return 0

    def dpfj_add_to_enrollment(self, _fmt, _buf, _size, _view):
        self.added += 1
        return 0 if self.added == 3 else main.DPFJ_E_MORE_DATA

    def dpfj_create_enrollment_fmd(self, out, size_ref):
        out[0:4] = list(b"tmpl")
        size_ref._obj.value = 4
        return 0

    def dpfj_finish_enrollment(self):
        return 0

    def dpfj_compare(self, _f1, a, alen, _v1, _f2, b, blen, _v2, score_ref):
        same = bytes(a[:alen]).replace(b"tmpl", b"good") == bytes(b[:blen]).replace(b"tmpl", b"good")
        score_ref._obj.value = 0 if same else main.DPFJ_PROBABILITY_ONE
        return 0

class FiveTouchEnrolmentTest(unittest.TestCase):
    def reader(self, presses):
        m = main.DpfjMatcher.__new__(main.DpfjMatcher)
        m.fj = FakeFj()
        queue = list(presses)
        m._capture_fmd = lambda _fmt: queue.pop(0)
        self.addCleanup(setattr, main, "LIFT_PAUSE_S", main.LIFT_PAUSE_S)
        main.LIFT_PAUSE_S = 0
        main.enroll_state.update(scans=0)
        return m

    def test_takes_five_presses(self):
        m = self.reader([b"good"] * 5)
        self.assertEqual(m.enroll(), b"tmpl")
        self.assertEqual(main.enroll_state["scans"], 5)

    def test_a_different_finger_after_the_template_is_caught(self):
        m = self.reader([b"good"] * 3 + [b"other", b"good"])
        with self.assertRaisesRegex(main.ScannerError, "Press 4 did not match"):
            m.enroll()

    def test_pauses_for_the_finger_to_lift_between_presses(self):
        m = self.reader([b"good"] * 5)
        phases = []
        original = main.lift_pause
        main.lift_pause = lambda: phases.append("lift")
        try:
            m.enroll()
        finally:
            main.lift_pause = original
        self.assertEqual(phases, ["lift"] * 4)

    def test_duplicate_is_found_among_enrolled_prints(self):
        m = self.reader([])
        self.assertEqual(m.find_duplicate(b"good", {3: b"x", 8: b"good"}), 8)
        self.assertIsNone(m.find_duplicate(b"good", {3: b"x"}))

if __name__ == "__main__":
    unittest.main()
