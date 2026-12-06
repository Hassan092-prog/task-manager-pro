# Host nginx for Task Manager Pro

The app runs in Docker; only the frontend container is published, on `127.0.0.1:5173`.
Host nginx serves `taskmanager.alphalabs.nurexia.co` on **plain HTTP port 80** and proxies to it.
`tasks.alphalabs.nurexia.co` permanently redirects to `https://taskmanager.alphalabs.nurexia.co`.

TLS ends at the front door (the friend's WireGuard reverse proxy or Cloudflare Tunnel), which
holds the public certificate, so this server needs **no certbot and no port 443**.

Site config: [`taskmanager.alphalabs.nurexia.co.conf`](taskmanager.alphalabs.nurexia.co.conf).
It relies on the `perip` rate-limit zone from `/etc/nginx/conf.d/00-hardening.conf`.

## How to enable this site once the front door is ready

All commands run in the **server SSH window** (`ssh hassan@192.168.1.21`).

### 1. Pick the real-IP option in the config
Edit `deploy/nginx/taskmanager.alphalabs.nurexia.co.conf`, in the `REAL CLIENT IP` block:
- **WireGuard reverse proxy** (Option A, active by default): replace the placeholder
  `192.0.2.1` with the tunnel peer's WireGuard address.
- **Cloudflare Tunnel** (Option B): comment out the two Option A lines and uncomment the
  three Option B lines. Point cloudflared's ingress at `http://127.0.0.1:80` and keep the
  `Host` header as `taskmanager.alphalabs.nurexia.co` (and `tasks.…` for the redirect).

Commit the change so the repo matches what is installed.

### 2. Install and enable the site
```bash
cd ~/Documents/Hassan/coding_projects/task-manager-pro
sudo cp deploy/nginx/taskmanager.alphalabs.nurexia.co.conf /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co
sudo ln -s /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 3. Let the front door reach port 80
- **Cloudflare Tunnel:** cloudflared connects to `127.0.0.1:80` locally, so ufw needs no change.
- **WireGuard:** allow port 80 only from the tunnel peer, on the WireGuard interface
  (adjust `wg0` and the peer IP):
  ```bash
  sudo ufw allow in on wg0 from <tunnel-peer-ip> to any port 80 proto tcp
  ```
Never open 80/443 to the internet or forward them on the router.

### 4. Verify
From the server, before the front door is switched over:
```bash
curl -s -H 'Host: taskmanager.alphalabs.nurexia.co' http://127.0.0.1/api/health     # {"db":"ok",...}
curl -sI -H 'Host: tasks.alphalabs.nurexia.co' http://127.0.0.1/x | grep -i location # https://taskmanager.alphalabs.nurexia.co/x
```
After the front door is live, from anywhere:
```bash
curl -sI https://taskmanager.alphalabs.nurexia.co/ | head -1
curl -s https://taskmanager.alphalabs.nurexia.co/api/health
```
Then log in once and check `sudo tail /var/log/nginx/access.log`: the first field must be
your real public IP, not the tunnel's address. If it shows the tunnel address, the real-IP
option from step 1 is wrong, and every visitor shares one login rate-limit bucket.

### Re-checking the config without touching /etc/nginx
`nginx -t` in a throwaway container, with the same `perip` zone as the server:
```bash
cd ~/Documents/Hassan/coding_projects/task-manager-pro
docker run --rm --network none \
  -v "$PWD/deploy/nginx/taskmanager.alphalabs.nurexia.co.conf:/etc/nginx/sites-enabled/site.conf:ro" \
  nginx:1.24 sh -c 'printf "events {}\nhttp { limit_req_zone \$binary_remote_addr zone=perip:10m rate=10r/s; include /etc/nginx/sites-enabled/*; }\n" > /tmp/n.conf && nginx -t -c /tmp/n.conf'
```
