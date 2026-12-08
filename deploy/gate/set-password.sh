#!/usr/bin/env bash
# Set or change the unlock-page login (the gate in front of the whole site).
#
#   Run in the server SSH window, from anywhere:
#     ~/Documents/Hassan/coding_projects/task-manager-pro/deploy/gate/set-password.sh [username]
#
# - Asks for the password twice (hidden); it is never shown, logged or stored in clear.
# - Hashes it inside the gate container (scrypt) and writes only the hash to .env as
#   GATE_USERS=<username>=<hash>. This REPLACES any previous gate user.
# - Creates GATE_SECRET (the cookie-signing key) in .env if it isn't there yet.
# - Restarts the gate. Devices unlocked with the old password are signed out.
set -euo pipefail

cd "$(dirname "$0")/../.."
user="${1:-hassan}"

if [[ ! "$user" =~ ^[A-Za-z0-9._-]{1,64}$ ]]; then
  echo "Username may only use letters, digits, '.', '_' and '-' (max 64)." >&2
  exit 1
fi
if [[ ! -f .env ]]; then
  echo "No .env next to docker-compose.yml." >&2
  exit 1
fi

read -rsp "New unlock password for '$user': " pw1; echo
read -rsp "Repeat it: " pw2; echo
if [[ "$pw1" != "$pw2" ]]; then
  echo "The passwords don't match. Nothing changed." >&2
  exit 1
fi
if (( ${#pw1} < 12 )); then
  echo "Use at least 12 characters. Nothing changed." >&2
  exit 1
fi

echo "Hashing inside the gate container..."
hash="$(printf '%s' "$pw1" | docker compose run --rm -T --no-deps gate python gate.py hash)"
unset pw1 pw2
if [[ "$hash" != scrypt.* ]]; then
  echo "Hashing failed. Nothing changed." >&2
  exit 1
fi

umask 077
tmp="$(mktemp .env.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
grep -v '^GATE_USERS=' .env > "$tmp" || true
if ! grep -q '^GATE_SECRET=.\{32,\}' "$tmp"; then
  grep -v '^GATE_SECRET=' "$tmp" > "$tmp.2" || true
  mv "$tmp.2" "$tmp"
  printf 'GATE_SECRET=%s\n' "$(head -c 48 /dev/urandom | base64 | tr -d '\n/+=')" >> "$tmp"
fi
printf 'GATE_USERS=%s=%s\n' "$user" "$hash" >> "$tmp"
chmod 600 "$tmp"
mv "$tmp" .env
trap - EXIT

docker compose up -d --wait gate
echo "Done. The unlock login is now '$user' with your new password."
