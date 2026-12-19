# Architecture

Last updated: 18 December 2026

## Overview

```mermaid
graph LR
    B["Browser"] -->|HTTPS| E["Public edges"]
    E -->|WireGuard| H["Host nginx :443"]
    H -->|127.0.0.1:5173| F["frontend container<br/>nginx :8080 + React build"]
    F -->|every page and API request| G["gate container :8080"]
    F -->|/api/| A["backend container<br/>gunicorn + Flask :5001"]
    A --> D[("SQLite<br/>sqlite-data volume")]
```

Three containers, defined in [`docker-compose.yml`](../docker-compose.yml). Only the frontend
publishes a port, on `127.0.0.1`; the gate and the backend are reachable only from the other
containers. All three run as non-root with a read-only file system, no Linux capabilities, and
memory, CPU and process limits.

## Two logins

1. **Unlock gate.** nginx asks the gate about every request (`auth_request`). Without a valid
   cookie, pages redirect to `/gate/login` and API calls get a 401 marked `X-Gate: login`.
   Strangers never reach the app, its sign-in page or the API. The app's static files (code,
   styles, icons) are public so that installed copies can update themselves; they contain no
   data. Details: [gate/README.md](../gate/README.md).
2. **App sign-in.** Email and password, checked against a bcrypt hash. The API returns an access
   token (15 minutes) and a refresh token (30 days), kept in `localStorage` and sent in the
   `X-Access-Token` header. When the access token expires, `services/api.js` gets a new one and
   repeats the request; other requests wait for that one refresh. Signing out removes the tokens
   from the device; they are not revoked on the server.

Sign-up is off unless `ALLOW_REGISTRATION=true`.

## Backend

| File | Contents |
|---|---|
| `app.py` | app factory, SQLite schema upgrade at start-up, status page, `/api/health` |
| `auth.py` | `/api/auth/*`: register, login, refresh, theme |
| `routes.py` | `/api/tasks*`: tasks and subtasks |
| `models.py` | `User` and `Task` |
| `config.py` | settings from environment variables |
| `wsgi.py` | entry point for gunicorn |

Every task query is filtered by the signed-in user's id, and the tests check that one account
can't reach another's tasks.

### Data

```mermaid
erDiagram
    USER ||--o{ TASK : owns
    USER {
        int id PK
        string username "unique"
        string email "unique"
        string password "bcrypt hash"
        datetime created_at
        text theme "JSON: mode, color; null until set"
    }
    TASK {
        int id PK
        string title
        text description
        boolean completed
        string status "todo | in_progress | done"
        string priority "low | medium | high | urgent"
        string category "the project; General means none"
        json subtasks "list of id, title, completed"
        datetime due_date
        datetime created_at
        datetime updated_at
        datetime completed_at "when it was finished"
        int user_id FK
    }
```

- `completed` and `status` are kept in step: completed is true exactly when status is `done`.
- Dates are stored in UTC and sent with an explicit offset.
- There is no migration tool. New tables come from `db.create_all()`; columns added later are
  listed in `app.py` and added to an existing SQLite database at start-up.

PostgreSQL is available as an optional Compose profile and isn't used on the live site. The
start-up column upgrade only works on SQLite.

## Frontend

```
main.jsx                unlock check, then the app
└─ App.jsx              routes
   ├─ Login, Register   signed-out pages (AuthLayout)
   └─ Dashboard         the workspace: loads tasks, holds state, sidebar and topbar
      ├─ DayHeader         heading; on Today also the day line
      ├─ TaskList          list (TaskItem) or board with drag and drop
      ├─ StatsDashboard    /app/stats
      ├─ DailyCompanion    "Your week" side panel
      ├─ NewTaskModal      new-task dialog, a bottom sheet on phones
      ├─ CommandPalette    Ctrl+K / Cmd+K
      ├─ AppearancePanel   mode and colour
      └─ MobileBottomNav   phone tab bar
```

**Routes:** `/login`, `/register`, `/app/today`, `/app/inbox`, `/app/upcoming`, `/app/completed`,
`/app/board`, `/app/stats` and `/app/project/<name>`. Search and filters are query parameters
(`?q=`, `?date=`, `?filter=`), and `?view=board` shows any view as a board.

**State:** the Dashboard loads all tasks once and filters them in the browser. A change shows
immediately and is then sent; if the server refuses it, the tasks are reloaded.

### Offline

- The service worker keeps the app itself and the last `/api/tasks` answer. It never serves
  `/gate/` or other API calls from its cache.
- Changes made offline go into an outbox in `localStorage`, next to a copy of the tasks. Several
  edits to one task are merged, and a task created and deleted offline is never sent.
- Back online, the outbox is sent in order. Tasks created offline have a `temp_` id that is
  replaced by the server's. A connection problem or server error pauses the sending; a change
  the server refuses for good is dropped so it can't block the rest.
- Signing out clears all of it.

### Appearance

A theme is a mode (light, dark, system) and a colour (one of eight names, or `#rrggbb`).
`utils/theme.js` builds a full light and dark palette from that colour, adjusting it until text
is readable, and sets it as CSS variables. The choice is kept in the browser and on the account.
The finished palette is also stored so that `index.html` and the unlock page can use it before
the app loads.

## Deployment

The site runs on one home server. Deploying is manual, on the server:

```bash
cd ~/Documents/Hassan/coding_projects/task-manager-pro
docker compose up -d --build --wait
```

- **Host nginx:** [deploy/nginx/INSTALL.md](../deploy/nginx/INSTALL.md).
- **Backups:** a systemd timer runs `deploy/backup/backup-sqlite.sh` every night at 03:30 (server
  time). It copies the live database, checks the copy, and keeps 7 days on a second disk.
- **CI:** GitHub Actions runs the tests, ESLint and the Docker builds. It does not deploy.
- **Dependabot** proposes weekly updates.
