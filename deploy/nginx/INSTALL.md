# Host nginx for Task Manager Pro

The app runs in Docker; only the frontend container is published, on `127.0.0.1:5173`.
Host nginx terminates TLS for `taskmanager.alphalabs.nurexia.co` and proxies to it.
`tasks.alphalabs.nurexia.co` permanently redirects to `taskmanager.alphalabs.nurexia.co`.

All commands run in the **server SSH window** (`ssh hassan@192.168.1.21`).

## 0. Prerequisites
- DNS for both names points at the home public IP.
- The router forwards ports 80 and 443 to `192.168.1.21`.

## 1. Install nginx and certbot, open the web ports
```bash
sudo apt update && sudo apt install -y nginx certbot
sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
sudo mkdir -p /var/www/certbot
```

## 2. HTTP-only site first (so certbot can validate)
```bash
cd ~/Documents/Hassan/coding_projects/task-manager-pro
sudo sh -c "sed -n '/^# HTTP:/,/^}/p' deploy/nginx/taskmanager.conf > /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co"
sudo ln -s /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

## 3. One certificate for both names (renewals reload nginx)
```bash
sudo certbot certonly --webroot -w /var/www/certbot \
  --cert-name taskmanager.alphalabs.nurexia.co \
  -d taskmanager.alphalabs.nurexia.co -d tasks.alphalabs.nurexia.co \
  --deploy-hook "systemctl reload nginx"
sudo certbot renew --dry-run
```
The deploy hook is saved in `/etc/letsencrypt/renewal/taskmanager.alphalabs.nurexia.co.conf`,
so every automatic renewal reloads nginx and picks up the new certificate.

## 4. Full site
```bash
sudo cp deploy/nginx/taskmanager.conf /etc/nginx/sites-available/taskmanager.alphalabs.nurexia.co
sudo sed -i 's/# server_tokens off;/server_tokens off;/' /etc/nginx/nginx.conf
sudo nginx -t && sudo systemctl reload nginx
```

## 5. Verify
```bash
curl -sI https://taskmanager.alphalabs.nurexia.co/ | head -1                 # HTTP/2 200
curl -sI http://tasks.alphalabs.nurexia.co/x | grep -i location              # https://taskmanager.alphalabs.nurexia.co/x
curl -s https://taskmanager.alphalabs.nurexia.co/api/health                  # {"db":"ok",...}
```
