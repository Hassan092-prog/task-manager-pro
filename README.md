# Task Manager Pro

A personal task manager for phone and desktop: plan the day, tick things off, keep working
offline. React frontend, Flask API, SQLite, all in Docker.

Live at [taskmanager.alphalabs.nurexia.co](https://taskmanager.alphalabs.nurexia.co)
(private: an unlock page, then the app's own sign-in).

## What it does

- **Today, Inbox, Upcoming, Completed:** Today shows the date and a line from 6 am to midnight
  with a mark for each task due.
- **List or board:** the board has To do, In progress and Done columns with drag and drop.
- **Tasks** have notes, a priority, a project, a due date and a checklist. Projects are simply
  the names you give your tasks.
- **Search and filters** live in the address, so reload and bookmarks keep them.
- **Keyboard:** `Ctrl+K` / `Cmd+K` command palette, `N` new task, `/` search.
- **Phones:** bottom tab bar, swipe right to finish and left to delete, installable as an app.
- **Offline:** changes are kept on the device and sent when the connection is back.
- **Stats:** tasks finished per day, streaks, and progress by project and priority.
- **Appearance:** light, dark or match the device, with eight colours or your own, saved to the
  account.
- **Export** all tasks as JSON from the profile menu.

## Built with

| Part | Uses |
|---|---|
| Frontend | React 19, Vite 7, React Router 7, dnd-kit, Axios, vite-plugin-pwa, plain CSS |
| Backend | Python 3.12, Flask 3.1, SQLAlchemy, Flask-JWT-Extended, bcrypt, gunicorn |
| Database | SQLite in a Docker volume (PostgreSQL possible) |
| Unlock gate | Python standard library only |
| Serving | nginx in the frontend container, behind the server's nginx |

## Run it with Docker

Needs Docker with Compose. From the project folder:

```bash
cp .env.example .env && chmod 600 .env
```

1. Edit `.env`: set `SECRET_KEY` and `JWT_SECRET_KEY` to random values
   (`python3 -c "import secrets; print(secrets.token_hex(32))"`, once for each).
2. To create your account in the app, set `ALLOW_REGISTRATION=true` for now.
3. Set the unlock-page login (without it nobody gets in):
   ```bash
   ./deploy/gate/set-password.sh yourname
   ```
4. Build and start:
   ```bash
   docker compose up -d --build --wait
   ```

Open <http://localhost:5173>, unlock, and register at `/register`. Then set
`ALLOW_REGISTRATION=false` and run the last command again.

Only the frontend is published, and only on `127.0.0.1`. The unlock cookie needs HTTPS or
`localhost`; putting the app on a domain is described in
[deploy/nginx/INSTALL.md](deploy/nginx/INSTALL.md).

## Develop without Docker

The dev setup has no unlock gate. In one terminal:

```bash
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env      # also add CORS_ORIGINS=http://localhost:5173 and ALLOW_REGISTRATION=true
python app.py             # http://localhost:5001
```

In another (Node 22):

```bash
cd frontend
npm ci
npm run dev               # http://localhost:5173
```

## Tests

```bash
cd frontend && npm test && npm run lint
```
```bash
cd backend && python -m pytest
```
```bash
cd gate && pip install -r requirements-dev.txt && python -m pytest
```

GitHub Actions runs all of these, plus the Docker builds, on every push and pull request to
`main`.

## Layout

```
backend/    Flask API
frontend/   React app and the nginx that serves it
gate/       unlock page in front of the whole site
deploy/     host nginx site, nightly backup, unlock password script
docs/       the documents below
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how the pieces fit together
- [API](docs/API.md): every endpoint
- [Status](docs/STATUS.md): what works today and known gaps
- [Roadmap](docs/ROADMAP.md): what's done and what's open
- [Unlock gate](gate/README.md), [host nginx](deploy/nginx/INSTALL.md), [frontend](frontend/README.md)

## License

MIT, see [LICENSE](LICENSE).
