# Unlock gate

A themed login wall in front of the whole Task Manager Pro site: **step 1 of 2** before the
app's own sign-in. It replaces nginx basic auth (whose browser popup clashed with the app).

## How it works
```
browser → host nginx (443) → frontend container nginx ── auth_request ──► gate:8080/gate/verify
                                     │  no valid cookie: pages → 302 /gate/login?next=…
                                     │                   /api/* → 401 + X-Gate: login
                                     └─ valid cookie: SPA / proxy /api to the backend
```
- `gate.py` is Python standard library only (no third-party packages).
- Passwords are stored as **scrypt** hashes in `.env` (`GATE_USERS`), never in clear.
- A successful unlock sets `__Host-tm_gate`: HMAC-signed with `GATE_SECRET`,
  `Secure; HttpOnly; SameSite=Lax`. It lasts 12 hours, or 30 days with
  "Keep this device unlocked". Changing the password signs every device out.
- Wrong password: 1 second delay; 5 misses in 15 minutes lock that IP out for 15 minutes.
  Host nginx also rate-limits `/gate/login`.
- Without `GATE_USERS` and `GATE_SECRET` the gate fails closed: nobody gets in.
- The app recognises the gate's 401 (`X-Gate: login`) and goes to the unlock page instead
  of treating it as an expired app session. The service worker never serves `/gate/` or
  `/api/` from its cache.

## Set or change the password
In the server SSH window (no `sudo`):
```bash
~/Documents/Hassan/coding_projects/task-manager-pro/deploy/gate/set-password.sh hassan
```

## Lock a device
Send a `POST` to `/gate/logout` (clears the cookie), or clear the site's cookies in the browser.

## Tests
```bash
cd gate && pip install -r requirements-dev.txt && python -m pytest -q
```
