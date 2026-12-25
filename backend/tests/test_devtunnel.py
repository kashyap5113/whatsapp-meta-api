import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest
import respx

import devtunnel

API = "https://graph.facebook.com/v1/app/subscriptions"
NEW = "https://new-one.trycloudflare.com"


@pytest.fixture
def meta_app(settings):
    settings.META_APP_ID, settings.META_APP_SECRET = "app", "secret"
    settings.META_GRAPH_VERSION, settings.META_WEBHOOK_VERIFY_TOKEN = "v1", "verify"


def test_gate_exposes_only_the_webhook():
    seen = []

    class Backend(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            seen.append((self.path, body, self.headers["X-Hub-Signature-256"], self.headers["Cookie"]))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"ok")

        def log_message(self, *args):
            pass

    backend = ThreadingHTTPServer(("127.0.0.1", 0), Backend)
    threading.Thread(target=backend.serve_forever, daemon=True).start()
    gate = devtunnel.gate(f"http://127.0.0.1:{backend.server_address[1]}")
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{gate.server_address[1]}", trust_env=False) as c:
            for path in ["/", "/api/docs", "/api/v1/contacts", devtunnel.PATH + "/../../docs", devtunnel.PATH + "x"]:
                assert c.post(path, content=b"x").status_code == 404
            assert not seen
            r = c.post(devtunnel.PATH, content=b'{"a": 1}', headers={"X-Hub-Signature-256": "sha256=abc", "Cookie": "a=b"})
        assert (r.status_code, r.text) == (200, "ok")
        assert seen == [(devtunnel.PATH, b'{"a": 1}', "sha256=abc", None)]
    finally:
        for s in (gate, backend):
            s.shutdown()
            s.server_close()


@respx.mock
def test_register_replaces_an_old_temporary_address(meta_app):
    respx.get(API).respond(json={"data": [{"object": "whatsapp_business_account", "callback_url": "https://old.trycloudflare.com/x"}]})
    post = respx.post(API).mock(side_effect=[httpx.Response(400, json={"error": {"message": "not yet"}}), httpx.Response(200, json={"success": True})])
    devtunnel.register(NEW, wait=0)
    assert post.call_count == 2 and b"new-one.trycloudflare.com" in post.calls.last.request.content


@respx.mock
def test_register_never_replaces_a_real_address(meta_app):
    respx.get(API).respond(json={"data": [{"object": "whatsapp_business_account", "callback_url": "https://shop.example.com/hook"}]})
    post = respx.post(API)
    with pytest.raises(RuntimeError, match="left unchanged"):
        devtunnel.register(NEW, wait=0)
    assert not post.called
