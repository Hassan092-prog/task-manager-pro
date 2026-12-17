"""Tests for the unlock gate: password hashing, cookie tokens, throttling and the HTTP flow."""
import base64
import hashlib
import http.client
import re
import os
import sys
import threading
from urllib.parse import urlencode

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import gate  # noqa: E402

SECRET = b"s" * 48
PASSWORD = "correct horse battery staple"


@pytest.fixture(scope="module")
def encoded():
    return gate.hash_password(PASSWORD)


# ---------------------------------------------------------------- unit tests
def test_hash_roundtrip_and_wrong_password(encoded):
    assert encoded.startswith("scrypt.16384.8.1.")
    assert gate.verify_password(PASSWORD, encoded)
    assert not gate.verify_password("wrong password!!", encoded)


@pytest.mark.parametrize("bad", ["", "nope", "scrypt.x.8.1.a.b", "bcrypt.16384.8.1.a.b",
                                 "scrypt.1048576.8.1.YQ.YQ"])          # oversized N is refused
def test_verify_rejects_malformed_hashes(bad):
    assert not gate.verify_password(PASSWORD, bad)


def test_parse_users(encoded):
    users = gate.parse_users(f"hassan={encoded}, bad name={encoded},x=plain,,")
    assert users == {"hassan": encoded}


def test_token_roundtrip_tamper_expiry_and_password_change(encoded):
    users = {"hassan": encoded}
    tok = gate.make_token(SECRET, "hassan", encoded, ttl=60, now=1000)
    assert gate.read_token(SECRET, tok, users, now=1030) == "hassan"
    assert gate.read_token(SECRET, tok, users, now=1061) is None            # expired
    assert gate.read_token(b"o" * 48, tok, users, now=1030) is None         # other secret
    payload, sig = tok.split(".")
    assert gate.read_token(SECRET, payload + "x." + sig, users, now=1030) is None
    assert gate.read_token(SECRET, "garbage", users, now=1030) is None
    assert gate.read_token(SECRET, tok, {}, now=1030) is None               # user removed
    new_hash = gate.hash_password("a brand new password")
    assert gate.read_token(SECRET, tok, {"hassan": new_hash}, now=1030) is None   # password changed


def test_throttle_locks_after_max_fails_and_resets():
    clock = [0.0]
    t = gate.Throttle(max_fails=3, window=60, lock=120, clock=lambda: clock[0])
    for _ in range(2):
        t.fail("1.2.3.4")
    assert t.locked_for("1.2.3.4") == 0
    t.fail("1.2.3.4")
    assert t.locked_for("1.2.3.4") > 0
    assert t.locked_for("5.6.7.8") == 0                                      # per client
    clock[0] = 121
    assert t.locked_for("1.2.3.4") == 0
    t.fail("1.2.3.4")
    t.reset("1.2.3.4")
    t.fail("1.2.3.4")
    t.fail("1.2.3.4")
    assert t.locked_for("1.2.3.4") == 0


@pytest.mark.parametrize("value,expected", [
    ("/app/inbox", "/app/inbox"),
    ("/app/inbox?x=1&y=2", "/app/inbox?x=1&y=2"),
    (None, "/"), ("", "/"), ("app", "/"),
    ("//evil.example.com", "/"), ("/\\evil.example.com", "/"),
    ("https://evil.example.com", "/"), ("/gate/login", "/"), ("/a\r\nSet-Cookie: x", "/"),
])
def test_safe_next(value, expected):
    assert gate.safe_next(value) == expected


def test_next_from_query_keeps_raw_uri():
    assert gate.next_from_query("next=/app/inbox?x=1&y=2") == "/app/inbox?x=1&y=2"
    assert gate.next_from_query("") == "/"


def test_render_page_escapes_values():
    page = gate.render_page(error="<b>bad</b>", username='"><script>', next_path='/x"y').decode()
    assert '"><script>' not in page and "<b>bad</b>" not in page
    assert "&lt;b&gt;bad&lt;/b&gt;" in page and "&quot;&gt;&lt;script&gt;" in page
    assert "{{" not in page


# ---------------------------------------------------------------- HTTP flow
@pytest.fixture
def server(encoded):
    cfg = gate.GateConfig(users={"hassan": encoded}, secret=SECRET,
                          throttle=gate.Throttle(max_fails=3, window=60, lock=60), fail_delay=0)
    srv = gate.make_server(cfg, "127.0.0.1", 0)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    yield srv.server_address[1]
    srv.shutdown()
    srv.server_close()


def request(port, method, path, body=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    hdrs = {"Host": "taskmanager.alphalabs.nurexia.co", **(headers or {})}
    data = None
    if body is not None:
        data = urlencode(body).encode()
        hdrs["Content-Type"] = "application/x-www-form-urlencoded"
    conn.request(method, path, body=data, headers=hdrs)
    res = conn.getresponse()
    out = (res.status, {k.lower(): v for k, v in res.getheaders()}, res.read().decode())
    conn.close()
    return out


def cookie_from(headers):
    return headers["set-cookie"].split(";")[0]


def test_verify_without_cookie_is_401(server):
    assert request(server, "GET", "/gate/verify")[0] == 401


def test_login_page_is_served_with_security_headers(server):
    status, headers, body = request(server, "GET", "/gate/login?next=/app/inbox")
    assert status == 200
    assert "Unlock this device" in body and 'value="/app/inbox"' in body
    assert "frame-ancestors 'none'" in headers["content-security-policy"]
    assert headers["cache-control"] == "no-store"
    assert "www-authenticate" not in headers


def test_wrong_password_shows_error(server):
    status, headers, body = request(server, "POST", "/gate/login",
                                    {"username": "hassan", "password": "wrong-password-123"})
    assert status == 401 and "Wrong username or password." in body
    assert "set-cookie" not in headers and "www-authenticate" not in headers
    status, _, body = request(server, "POST", "/gate/login", {"username": "nobody", "password": PASSWORD})
    assert status == 401


def test_successful_unlock_sets_cookie_and_verifies(server):
    status, headers, _ = request(server, "POST", "/gate/login",
                                 {"username": "hassan", "password": PASSWORD, "next": "/app/inbox"})
    assert status == 303 and headers["location"] == "/app/inbox"
    set_cookie = headers["set-cookie"]
    for attr in ("__Host-tm_gate=", "Path=/", "Secure", "HttpOnly", "SameSite=Lax"):
        assert attr in set_cookie
    assert "Max-Age" not in set_cookie                                       # session cookie
    cookie = cookie_from(headers)
    assert request(server, "GET", "/gate/verify", headers={"Cookie": cookie})[0] == 204
    status, headers, _ = request(server, "GET", "/gate/login?next=/app/today", headers={"Cookie": cookie})
    assert status == 303 and headers["location"] == "/app/today"


def test_remember_sets_30_day_cookie(server):
    _, headers, _ = request(server, "POST", "/gate/login",
                            {"username": "hassan", "password": PASSWORD, "remember": "1"})
    assert f"Max-Age={30 * 86400}" in headers["set-cookie"]


def test_open_redirect_is_blocked(server):
    _, headers, _ = request(server, "POST", "/gate/login",
                            {"username": "hassan", "password": PASSWORD, "next": "//evil.example.com"})
    assert headers["location"] == "/"


def test_lockout_after_repeated_failures(server):
    for _ in range(3):
        request(server, "POST", "/gate/login", {"username": "hassan", "password": "nope-nope-nope"},
                headers={"X-Real-IP": "203.0.113.7"})
    status, headers, body = request(server, "POST", "/gate/login", {"username": "hassan", "password": PASSWORD},
                                    headers={"X-Real-IP": "203.0.113.7"})
    assert status == 429 and "Too many attempts" in body and "set-cookie" not in headers
    # another client is not affected
    assert request(server, "POST", "/gate/login", {"username": "hassan", "password": PASSWORD},
                   headers={"X-Real-IP": "203.0.113.8"})[0] == 303


def test_cross_origin_post_is_refused(server):
    status, _, _ = request(server, "POST", "/gate/login", {"username": "hassan", "password": PASSWORD},
                           headers={"Origin": "https://evil.example.com"})
    assert status == 403


def test_oversized_body_is_refused(server):
    status, _, _ = request(server, "POST", "/gate/login", {"username": "x", "password": "y" * 5000})
    assert status == 413


def test_logout_clears_cookie(server):
    status, headers, _ = request(server, "POST", "/gate/logout")
    assert status == 303 and headers["location"] == "/gate/login"
    assert "Max-Age=0" in headers["set-cookie"]


def test_tampered_cookie_is_rejected(server):
    _, headers, _ = request(server, "POST", "/gate/login", {"username": "hassan", "password": PASSWORD})
    cookie = cookie_from(headers)
    assert request(server, "GET", "/gate/verify", headers={"Cookie": cookie[:-2] + "xx"})[0] == 401


def test_not_configured_fails_closed():
    srv = gate.make_server(gate.GateConfig(users={}, secret=b""), "127.0.0.1", 0)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    port = srv.server_address[1]
    try:
        assert request(port, "GET", "/gate/verify")[0] == 401
        status, _, body = request(port, "GET", "/gate/login")
        assert status == 503 and "set up" in body
        assert request(port, "POST", "/gate/login", {"username": "a", "password": "b"})[0] == 503
    finally:
        srv.shutdown()
        srv.server_close()


def test_unknown_paths_404(server):
    assert request(server, "GET", "/gate/nope")[0] == 404
    assert request(server, "GET", "/gate/health")[0] == 200


def test_csp_allows_only_the_pages_own_script():
    csp = gate.PAGE_HEADERS["Content-Security-Policy"]
    page = gate.render_page().decode()
    assert "unsafe-inline' https://fonts" in csp  # styles unchanged
    script = re.search(r"<script>(.*?)</script>", page, flags=re.S).group(1)
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    assert f"script-src 'sha256-{digest}';" in csp
    assert "script-src 'unsafe-inline'" not in csp
