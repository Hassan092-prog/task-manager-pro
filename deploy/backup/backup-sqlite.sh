#!/usr/bin/env bash
# Nightly SQLite backup for Task Manager Pro (Docker).
# Takes an online, consistent copy with SQLite's backup API inside the running
# backend container, streams it out, verifies it, gzips it, keeps 7 days.
set -euo pipefail

PROJECT_DIR="/home/hassan/Documents/Hassan/coding_projects/task-manager-pro"
DEST="/mnt/SG1T/backups/task-manager-pro"
KEEP_DAYS=7

ts="$(date -u +%Y%m%dT%H%M%SZ)"
out="$DEST/taskmanager-$ts.db"
umask 077
mkdir -p "$DEST"
cd "$PROJECT_DIR"

if [ -z "$(docker compose ps -q --status running backend)" ]; then
    echo "backend container is not running; no backup taken" >&2
    exit 1
fi

# Backup to the container's tmpfs, write the bytes to stdout, then remove it.
docker compose exec -T backend python - > "$out.partial" <<'EOF'
import os, sqlite3, sys
tmp = "/tmp/backup.db"
src = sqlite3.connect("/app/instance/taskmanager.db")
dst = sqlite3.connect(tmp)
src.backup(dst)
dst.close(); src.close()
with open(tmp, "rb") as f:
    sys.stdout.buffer.write(f.read())
os.remove(tmp)
EOF

# Verify on the host before keeping it.
python3 - "$out.partial" <<'EOF'
import sqlite3, sys
c = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
ok = c.execute("pragma integrity_check").fetchone()[0]
users = c.execute("select count(*) from user").fetchone()[0]
tasks = c.execute("select count(*) from task").fetchone()[0]
if ok != "ok":
    sys.exit(f"integrity check failed: {ok}")
print(f"verified: integrity ok, users={users}, tasks={tasks}")
EOF

mv "$out.partial" "$out"
gzip -9 "$out"

# Keep 7 days of backups.
find "$DEST" -maxdepth 1 -type f -name 'taskmanager-*.db.gz' -mtime +$((KEEP_DAYS - 1)) -delete
find "$DEST" -maxdepth 1 -type f -name 'taskmanager-*.partial' -mmin +60 -delete

echo "backup written: $out.gz ($(stat -c %s "$out.gz") bytes)"
