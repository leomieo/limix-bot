import http.client
import importlib.util
import json
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("public_voice", Path(__file__).with_name("public-gateway.py"))
gateway = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gateway)

class VoiceGatewayTest(unittest.TestCase):
    def setUp(self):
        self.server = gateway.Server(("127.0.0.1", 0), gateway.Handler, {"test": "L"*48}, "V"*48)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.client = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1], timeout=3)

    def tearDown(self):
        self.client.close()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def send(self, method, path, data=None, headers=None):
        self.client.request(method, path, data, headers or {})
        reply = self.client.getresponse()
        return reply.status, dict(reply.getheaders()), reply.read()

    def test_login_redirect_and_auth(self):
        status, headers, _ = self.send("GET", "/")
        self.assertEqual((status, headers["Location"]), (303, gateway.PORTAL))
        self.assertEqual(self.send("GET", "/v1/voices")[0], 401)
        self.assertEqual(self.send("POST", "/v1/transcribe", b"ignored", {"Authorization": "Bearer " + "L"*48})[0], 401)
        self.assertEqual(self.send("POST", "/v1/admin", b"ignored")[0], 404)

    def test_new_key_authenticates_both_routes_and_fails_closed(self):
        key = "Bearer lv_" + "a"*64
        with patch.object(gateway.Handler, "account_key_status", return_value=429):
            self.assertEqual(self.send("POST","/v1/transcribe", b"x", {"Authorization":key})[0], 429)
        with patch.object(gateway.Handler, "account_key_status", return_value=503):
            self.assertEqual(self.send("POST","/v1/audio/speech", b"x", {"Authorization":key})[0], 503)
        with patch.object(gateway.Handler, "account_key_status", return_value=200):
            self.assertEqual(self.send("POST","/v1/transcribe", b"x", {"Authorization":key,"Content-Type":"application/octet-stream"})[0], 400)
            self.assertEqual(self.send("POST","/v1/audio/speech", b"x", {"Authorization":key,"Content-Type":"application/json"})[0], 400)

if __name__ == "__main__":
    unittest.main()
