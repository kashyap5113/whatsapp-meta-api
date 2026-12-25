"""
Lets Meta reach this computer during development: `python dev.py --webhooks`.

Opens a temporary Cloudflare address, exposes the WhatsApp webhook and nothing else, and gives
the address to the Meta app. The address changes on every start. Never used in production.
"""

import atexit
import re
import shutil
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx

PATH = "/api/webhooks/whatsapp"
FIELDS = "messages,message_template_status_update,phone_number_quality_update"
MAX_BODY = 5 * 1024 * 1024
TEMPORARY = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")


def gate(backend: str) -> ThreadingHTTPServer:
    """A local server that passes on the webhook path only, so the rest of the app stays private."""

    class Handler(BaseHTTPRequestHandler):
        timeout = 30

        def forward(self):
            if self.path.partition("?")[0] != PATH:
                return self.reply(404)
            try:
                size = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return self.reply(400)
            if not 0 <= size <= MAX_BODY:
                return self.reply(413)
            headers = {k: self.headers[k] for k in ("Content-Type", "X-Hub-Signature-256") if self.headers[k]}
            try:
                r = httpx.request(self.command, backend + self.path, content=self.rfile.read(size), headers=headers, timeout=60, trust_env=False)
            except httpx.HTTPError:
                return self.reply(502)  # Meta tries again later
            self.reply(r.status_code, r.content)

        do_GET = do_POST = forward

        def reply(self, status, body=b""):
            self.send_response(status)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass  # the verify token is in the address

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def open_tunnel(port: int) -> str:
    exe = shutil.which("cloudflared")
    if not exe:
        raise RuntimeError("Install cloudflared first: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/")
    p = subprocess.Popen(
        [exe, "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{port}"],
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
    )
    atexit.register(p.terminate)
    found, url = threading.Event(), []

    def read():
        # Keeps reading after the address is found, or cloudflared would block on a full pipe.
        for line in p.stderr:
            m = TEMPORARY.search(line)
            if m and not url and "api.trycloudflare.com" not in m[0]:
                url.append(m[0])
                found.set()
        found.set()

    threading.Thread(target=read, daemon=True).start()
    found.wait(45)
    if not url:
        p.terminate()
        raise RuntimeError("cloudflared did not open a tunnel. Check the internet connection.")
    return url[0]


def register(url: str, attempts: int = 10, wait: float = 5) -> None:
    """Sets the callback address on the Meta app. Meta calls the address before it accepts it."""
    from django.conf import settings as s

    if not (s.META_APP_ID and s.META_APP_SECRET and s.META_GRAPH_VERSION and s.META_WEBHOOK_VERIFY_TOKEN):
        raise RuntimeError("Set META_APP_ID, META_APP_SECRET, META_GRAPH_VERSION and META_WEBHOOK_VERIFY_TOKEN in backend/.env.")
    api = f"https://graph.facebook.com/{s.META_GRAPH_VERSION}/{s.META_APP_ID}/subscriptions"
    headers = {"Authorization": f"Bearer {s.META_APP_ID}|{s.META_APP_SECRET}"}
    current = httpx.get(api, headers=headers, timeout=20)
    if current.is_error:
        raise RuntimeError(f"Meta refused the app ID or secret: {message(current)}")
    for item in current.json().get("data", []):
        old = item.get("callback_url") or ""
        if item.get("object") == "whatsapp_business_account" and old and not TEMPORARY.match(old):
            raise RuntimeError(f"This Meta app already sends webhooks to {old}. It was left unchanged. Use a separate Meta app for development.")
    data = {"object": "whatsapp_business_account", "callback_url": url + PATH, "verify_token": s.META_WEBHOOK_VERIFY_TOKEN, "fields": FIELDS}
    for n in range(attempts):
        r = httpx.post(api, headers=headers, data=data, timeout=40)
        if r.is_success:
            return
        if n < attempts - 1:
            time.sleep(wait)  # a new address takes a few seconds to work everywhere
    raise RuntimeError(f"Meta did not accept the webhook address: {message(r)}")


def message(r: httpx.Response) -> str:
    try:
        return r.json()["error"]["message"]
    except (ValueError, KeyError, TypeError):
        return f"HTTP {r.status_code}"


def start(port: int) -> None:
    """Runs next to the API, because Meta checks the address while it is being registered."""

    def run():
        try:
            for _ in range(60):
                try:
                    httpx.get(f"http://127.0.0.1:{port}{PATH}", timeout=5, trust_env=False)
                    break
                except httpx.HTTPError:
                    time.sleep(0.5)
            url = open_tunnel(gate(f"http://127.0.0.1:{port}").server_address[1])
            print(f"webhooks: tunnel open at {url}, registering with Meta", flush=True)
            register(url)
            print("webhooks: ready. Replies and delivery status now arrive.", flush=True)
        except (RuntimeError, OSError, httpx.HTTPError) as e:
            print(f"webhooks: not connected. {e}", flush=True)

    threading.Thread(target=run, daemon=True).start()
