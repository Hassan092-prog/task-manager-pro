"""Unlock gate for Task Manager Pro.

A small, stdlib-only login wall in front of the whole site (a second login before the
app's own). The frontend container's nginx asks it about every request through
`auth_request`; without a valid gate cookie, pages redirect to /gate/login and API
calls get a 401 marked `X-Gate: login`.

Endpoints (all reached through the frontend nginx on the compose network):
  GET  /gate/verify   204 if the request carries a valid gate cookie, else 401
  GET  /gate/login    the themed unlock page (303 to the app if already unlocked)
  POST /gate/login    check username + password; set the cookie; 303 to the app
  POST /gate/logout   clear the cookie; 303 to /gate/login
  GET  /gate/health   container healthcheck

Configuration (environment, from .env via docker-compose.yml):
  GATE_USERS   "user=scrypt.N.r.p.salt.hash[,user2=...]"  (see `python gate.py hash`)
  GATE_SECRET  random string, at least 32 characters, used to sign the cookie
Without both, the gate fails closed: nobody gets in.

CLI:
  python gate.py serve        run the server on 0.0.0.0:8080
  python gate.py hash         read a password on stdin, print its scrypt hash
"""
import base64
import hashlib
import hmac
import html
import json
import logging
import os
import re
import secrets
import sys
import threading
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

COOKIE_NAME = "__Host-tm_gate"
SESSION_SECONDS = 12 * 3600          # without "keep this device unlocked"
REMEMBER_SECONDS = 30 * 86400        # with it
MAX_FAILS = 5                        # failed attempts per client ...
FAIL_WINDOW = 15 * 60                # ... within this window ...
LOCK_SECONDS = 15 * 60               # ... lock that client out for this long
FAIL_DELAY = 1.0                     # seconds added to every failed attempt
MAX_BODY = 4096
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2 ** 14, 8, 1   # 16 MiB per hash
SCRYPT_MAXMEM = 64 * 1024 * 1024
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
TEMPLATE = Path(__file__).with_name("login.html")

log = logging.getLogger("gate")


# ---------------------------------------------------------------- passwords
def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_password(password: str, salt: bytes | None = None) -> str:
    """scrypt hash in the GATE_USERS format: scrypt.N.r.p.salt.digest (base64url)."""
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R,
                            p=SCRYPT_P, dklen=32, maxmem=SCRYPT_MAXMEM)
    return f"scrypt.{SCRYPT_N}.{SCRYPT_R}.{SCRYPT_P}.{_b64e(salt)}.{_b64e(digest)}"


def verify_password(password: str, encoded: str) -> bool:
    """True if the password matches the hash. Malformed or oversized hashes never match."""
    try:
        scheme, n, r, p, salt, digest = encoded.split(".")
        n, r, p = int(n), int(r), int(p)
        if scheme != "scrypt" or n > 2 ** 15 or r > 8 or p > 2:   # bound memory/CPU
            return False
        expected = _b64d(digest)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=_b64d(salt), n=n, r=r, p=p,
                                dklen=len(expected), maxmem=SCRYPT_MAXMEM)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


_DUMMY_HASH = None


def _dummy_hash() -> str:
    """A real hash to check unknown usernames against, so timing doesn't reveal them."""
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_password(secrets.token_urlsafe(16))
    return _DUMMY_HASH


def parse_users(spec: str) -> dict:
    """GATE_USERS ("name=hash,name2=hash2") -> {name: hash}. Bad entries are skipped."""
    users = {}
    for item in (spec or "").split(","):
        item = item.strip()
        if not item:
            continue
        name, sep, encoded = item.partition("=")
        if sep and USERNAME_RE.match(name) and encoded.startswith("scrypt."):
            users[name] = encoded
        else:
            log.error("gate: ignoring malformed GATE_USERS entry")
    return users


# ---------------------------------------------------------------- cookie token
def _generation(encoded_hash: str) -> str:
    """Changes whenever the user's password changes, which signs out old cookies."""
    return hashlib.sha256(encoded_hash.encode("ascii")).hexdigest()[:16]


def make_token(secret: bytes, user: str, encoded_hash: str, ttl: int, now: float | None = None) -> str:
    """Cookie value: base64url JSON {user, password generation, expiry} + HMAC-SHA256 signature."""
    exp = int((time.time() if now is None else now) + ttl)
    body = json.dumps({"u": user, "g": _generation(encoded_hash), "e": exp}, separators=(",", ":"))
    payload = _b64e(body.encode("utf-8"))
    sig = _b64e(hmac.new(secret, payload.encode("ascii"), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def read_token(secret: bytes, token: str, users: dict, now: float | None = None):
    """Return the username for a valid, unexpired token, else None."""
    try:
        payload, sig = token.split(".")
        expected = _b64e(hmac.new(secret, payload.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(_b64d(payload))
        user = data["u"]
        if user not in users or data["g"] != _generation(users[user]):
            return None
        if int(data["e"]) < (time.time() if now is None else now):
            return None
        return user
    except (ValueError, KeyError, TypeError, UnicodeError):
        return None


# ---------------------------------------------------------------- throttling
class Throttle:
    """Per-client failed-attempt counter with a temporary lockout."""

    def __init__(self, max_fails=MAX_FAILS, window=FAIL_WINDOW, lock=LOCK_SECONDS, clock=time.monotonic):
        self.max_fails, self.window, self.lock, self.clock = max_fails, window, lock, clock
        self._fails: dict[str, list[float]] = {}
        self._locked_until: dict[str, float] = {}
        self._mutex = threading.Lock()

    def locked_for(self, key: str) -> int:
        """Seconds until this client may try again (0 if not locked out)."""
        with self._mutex:
            remaining = self._locked_until.get(key, 0) - self.clock()
            if remaining <= 0:
                self._locked_until.pop(key, None)
                return 0
            return int(remaining) + 1

    def fail(self, key: str) -> None:
        """Record a failed attempt; the MAX_FAILS-th within the window starts a lockout."""
        now = self.clock()
        with self._mutex:
            if len(self._fails) > 10_000:          # bound memory
                self._fails.clear()
            recent = [t for t in self._fails.get(key, []) if now - t < self.window] + [now]
            if len(recent) >= self.max_fails:
                self._locked_until[key] = now + self.lock
                recent = []
            self._fails[key] = recent

    def reset(self, key: str) -> None:
        """Forget a client's failures (after a successful unlock)."""
        with self._mutex:
            self._fails.pop(key, None)
            self._locked_until.pop(key, None)


# ---------------------------------------------------------------- helpers
def safe_next(value: str | None) -> str:
    """Only same-site paths; never back to the gate; anything odd becomes '/'."""
    if not value or not value.startswith("/") or value.startswith("//") or value.startswith("/gate/"):
        return "/"
    if any(ord(c) < 32 or c in "\\\x7f" for c in value) or len(value) > 2048:
        return "/"
    return value


def next_from_query(query: str) -> str:
    # nginx passes the original URI raw (`next=/app/inbox?x=1&y=2`), so take everything after it
    _, sep, rest = query.partition("next=")
    return safe_next(rest if sep else None)


def read_cookie(header: str | None, name: str = COOKIE_NAME):
    """The value of one cookie from a Cookie header, or None."""
    for part in (header or "").split(";"):
        key, sep, value = part.strip().partition("=")
        if sep and key == name:
            return value
    return None


@dataclass
class GateConfig:
    """Everything a running gate needs: users, cookie secret and the failure throttle."""
    users: dict
    secret: bytes
    throttle: Throttle = field(default_factory=Throttle)
    fail_delay: float = FAIL_DELAY

    @property
    def ready(self) -> bool:
        return bool(self.users) and len(self.secret) >= 32

    @classmethod
    def from_env(cls) -> "GateConfig":
        cfg = cls(users=parse_users(os.environ.get("GATE_USERS", "")),
                  secret=os.environ.get("GATE_SECRET", "").encode("utf-8"))
        if not cfg.ready:
            log.error("gate: GATE_USERS / GATE_SECRET not set (or secret < 32 chars); nobody can unlock")
        return cfg


def _script_hashes(page: str) -> str:
    """CSP sources allowing exactly the page's own inline <script> blocks, by hash."""
    blocks = re.findall(r"<script>(.*?)</script>", page, flags=re.S)
    return " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(b.encode("utf-8")).digest()).decode() + "'"
        for b in blocks
    ) or "'none'"


# Headers for the unlock page. The CSP allows only the page's own inline script
# (by hash, computed at start-up) and Google Fonts; nothing may frame the page.
PAGE_HEADERS = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": (
        "default-src 'none'; "
        "script-src " + _script_hashes(TEMPLATE.read_text(encoding="utf-8")) + "; "
        "style-src 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src https://fonts.gstatic.com; img-src 'self' data:; form-action 'self'; "
        "frame-ancestors 'none'; base-uri 'none'"
    ),
}


def render_page(error: str = "", username: str = "", next_path: str = "/") -> bytes:
    """Fill login.html's {{PLACEHOLDERS}}. Every inserted value is HTML-escaped."""
    page = TEMPLATE.read_text(encoding="utf-8")
    banner = f'<div class="error" role="alert">{html.escape(error)}</div>' if error else ""
    page = (page.replace("{{ERROR}}", banner)
                .replace("{{USERNAME}}", html.escape(username, quote=True))
                .replace("{{NEXT}}", html.escape(next_path, quote=True))
                .replace("{{AUTOFOCUS_USER}}", "" if username else "autofocus")
                .replace("{{AUTOFOCUS_PASS}}", "autofocus" if username else ""))
    return page.encode("utf-8")


# ---------------------------------------------------------------- HTTP handler
def make_handler(cfg: GateConfig):
    """Request handler class bound to one GateConfig (the tests build their own)."""
    class GateHandler(BaseHTTPRequestHandler):
        server_version = "gate"
        sys_version = ""
        protocol_version = "HTTP/1.1"

        # -- plumbing
        def _send(self, status: int, body: bytes = b"", headers: dict | None = None):
            self.send_response(status)
            for key, value in (headers or {}).items():
                self.send_header(key, value)
            if "Cache-Control" not in (headers or {}):
                self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if body and self.command != "HEAD":
                self.wfile.write(body)

        def _redirect(self, location: str, extra: dict | None = None):
            self._send(303, headers={"Location": location, **(extra or {})})

        def _client(self) -> str:
            return (self.headers.get("X-Real-IP") or self.client_address[0]).strip()[:64]

        def _current_user(self):
            token = read_cookie(self.headers.get("Cookie"))
            if not token or not cfg.ready:
                return None
            return read_token(cfg.secret, token, cfg.users)

        def _page(self, status: int, **kwargs):
            self._send(status, render_page(**kwargs), PAGE_HEADERS)

        def log_message(self, fmt, *args):  # one line per request, no query strings or bodies
            log.info("%s %s %s", self._client(), self.command, urlsplit(self.path).path)

        # -- routes
        def do_GET(self):
            parts = urlsplit(self.path)
            if parts.path == "/gate/health":
                return self._send(200, b"ok\n", {"Content-Type": "text/plain"})
            if parts.path == "/gate/verify":
                return self._send(204 if self._current_user() else 401)
            if parts.path == "/gate/login":
                nxt = next_from_query(parts.query)
                if self._current_user():
                    return self._redirect(nxt)
                if not cfg.ready:
                    return self._page(503, error="The unlock login isn't set up yet.", next_path=nxt)
                return self._page(200, next_path=nxt)
            return self._send(404)

        do_HEAD = do_GET

        def do_POST(self):
            path = urlsplit(self.path).path
            if path == "/gate/logout":
                return self._redirect("/gate/login", {
                    "Set-Cookie": f"{COOKIE_NAME}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"})
            if path != "/gate/login":
                return self._send(404)

            # Refuse cross-site form posts (login CSRF).
            origin = self.headers.get("Origin")
            if origin and origin != "null" and urlsplit(origin).netloc != self.headers.get("Host", ""):
                return self._send(403)
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                return self._send(400)
            if length > MAX_BODY:
                return self._send(413)
            form = parse_qs(self.rfile.read(length).decode("utf-8", "replace"), max_num_fields=10)
            username = (form.get("username") or [""])[0].strip()[:64]
            password = (form.get("password") or [""])[0][:1024]
            remember = (form.get("remember") or [""])[0] == "1"
            nxt = safe_next((form.get("next") or ["/"])[0])
            client = self._client()

            wait = cfg.throttle.locked_for(client)
            if wait:
                minutes = max(1, round(wait / 60))
                return self._page(429, username=username, next_path=nxt,
                                  error=f"Too many attempts. Try again in {minutes} minute{'s' if minutes > 1 else ''}.")
            if not cfg.ready:
                return self._page(503, error="The unlock login isn't set up yet.", next_path=nxt)

            # Unknown usernames are checked against a dummy hash so they take as long as real ones.
            encoded = cfg.users.get(username)
            ok = verify_password(password, encoded or _dummy_hash()) and encoded is not None
            if not ok:
                cfg.throttle.fail(client)
                log.warning("gate: failed unlock from %s", client)
                time.sleep(cfg.fail_delay)
                return self._page(401, username=username, next_path=nxt,
                                  error="Wrong username or password.")

            cfg.throttle.reset(client)
            ttl = REMEMBER_SECONDS if remember else SESSION_SECONDS
            token = make_token(cfg.secret, username, encoded, ttl)
            cookie = f"{COOKIE_NAME}={token}; Path=/; Secure; HttpOnly; SameSite=Lax"
            if remember:  # without Max-Age the browser drops the cookie when it closes
                cookie += f"; Max-Age={ttl}"
            log.info("gate: unlocked for %s from %s", username, client)
            return self._redirect(nxt, {"Set-Cookie": cookie})

    return GateHandler


def make_server(cfg: GateConfig, host: str = "0.0.0.0", port: int = 8080) -> ThreadingHTTPServer:
    """Threaded HTTP server; the slow scrypt check doesn't hold up other requests."""
    server = ThreadingHTTPServer((host, port), make_handler(cfg))
    server.daemon_threads = True
    return server


def main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", stream=sys.stdout)
    command = argv[1] if len(argv) > 1 else "serve"
    if command == "hash":
        password = sys.stdin.read().rstrip("\r\n")
        if len(password) < 12:
            print("password must be at least 12 characters", file=sys.stderr)
            return 1
        print(hash_password(password))
        return 0
    if command == "serve":
        server = make_server(GateConfig.from_env())
        log.info("gate: listening on :8080")
        server.serve_forever()
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
