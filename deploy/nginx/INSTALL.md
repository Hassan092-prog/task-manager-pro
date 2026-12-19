# Host nginx for Task Manager Pro

The app runs in Docker; only the frontend container is published, on `127.0.0.1:5173`.
Host nginx serves `taskmanager.alphalabs.nurexia.co` and proxies to it.
`tasks.alphalabs.nurexia.co` permanently redirects to `https://taskmanager.alphalabs.nurexia.co`.

## How it's wired (live since 2026-12-06)
Visitors → the friend's three WireGuard edges (public certificate) → WireGuard tunnel →
hphome nginx on **443** → `127.0.0.1:5173` (frontend container) → backend container.

Site config: [`taskmanager.alphalabs.nurexia.co.conf`](taskmanager.alphalabs.nurexia.co.conf),
installed as `/etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co.conf` and linked
from `sites-enabled/`. It relies on shared server files that are **not** in this repo:

| File | What it does |
|---|---|
| `/etc/nginx/conf.d/00-hardening.conf` | `perip` rate-limit zone, `server_tokens off` |
| `/etc/nginx/snippets/alphalabs-tls.conf` | certificate for the edge → server leg (the edges don't verify it) |
| `/etc/nginx/snippets/alphalabs-edges.conf` | **real client IP**: trusts `X-Forwarded-For` only from the edge peers |

**Login protection** is not in host nginx: the project's `gate` container shows a themed
unlock page before anything else (see [`../gate/README.md`](../../gate/README.md)). Host nginx
only adds a rate limit on the unlock form.

Switching to Cloudflare Tunnel later means replacing the `alphalabs-edges.conf` include with
one that uses `real_ip_header CF-Connecting-IP` (trusting cloudflared's address).

All commands below run in the **server SSH window** (`ssh hassan@192.168.1.21`).

## 1. Unlock-page password
Set it once (and whenever you want to change it). No `sudo` needed:
```bash
~/Documents/Hassan/coding_projects/task-manager-pro/deploy/gate/set-password.sh hassan
```
Until it's set, the gate fails closed: nobody gets past the unlock page.

## 2. Install or update the site
```bash
cd ~/Documents/Hassan/coding_projects/task-manager-pro
sudo cp /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co.conf ~/taskmanager.nginx.bak   # rollback copy
sudo cp deploy/nginx/taskmanager.alphalabs.nurexia.co.conf /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co.conf
sudo ln -sf /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```
To roll back: `sudo cp ~/taskmanager.nginx.bak /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co.conf && sudo nginx -t && sudo systemctl reload nginx`.

## 3. Verify
From anywhere (your laptop is fine):
```bash
curl -sI https://taskmanager.alphalabs.nurexia.co/app/inbox | grep -iE '^HTTP|^location'     # 302 -> /gate/login?next=/app/inbox
curl -s -o /dev/null -w '%{http_code}\n' https://taskmanager.alphalabs.nurexia.co/gate/login   # 200 (the unlock page)
curl -sI https://taskmanager.alphalabs.nurexia.co/api/health | grep -iE '^HTTP|^x-gate'       # 401 + x-gate: login
curl -sI https://tasks.alphalabs.nurexia.co/x | grep -i location                              # https://taskmanager.alphalabs.nurexia.co/x
```
In the browser you get the themed unlock page first ("Step 1 of 2"), then the app's own
sign-in page. There is never a browser password popup.
`sudo tail /var/log/nginx/access.log` should show visitors' public IPs, not `10.74.x.x`
(the edges); if it shows the edges, the real-IP snippet is wrong and every visitor shares
one login rate-limit bucket.

## Re-checking the config without touching /etc/nginx
`nginx -t` in a throwaway container, with the server's real `00-hardening.conf` and edges
snippet, and a temporary certificate in place of the real one:
```bash
cd ~/Documents/Hassan/coding_projects/task-manager-pro
docker run --rm --network none \
  -v "$PWD/deploy/nginx/taskmanager.alphalabs.nurexia.co.conf:/etc/nginx/sites-enabled/site.conf:ro" \
  -v /etc/nginx/conf.d/00-hardening.conf:/etc/nginx/conf.d/00-hardening.conf:ro \
  -v /etc/nginx/snippets/alphalabs-edges.conf:/etc/nginx/snippets/alphalabs-edges.conf:ro \
  nginx:1.24 sh -c 'openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=test -keyout /tmp/k.pem -out /tmp/c.pem 2>/dev/null &&
    printf "ssl_certificate /tmp/c.pem;\nssl_certificate_key /tmp/k.pem;\n" > /etc/nginx/snippets/alphalabs-tls.conf &&
    printf "events {}\nhttp { include /etc/nginx/conf.d/00-hardening.conf; include /etc/nginx/sites-enabled/*; }\n" > /etc/nginx/nginx.conf &&
    nginx -t'
```
