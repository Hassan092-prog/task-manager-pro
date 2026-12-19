# API

JSON over HTTP. Version 2.0.0.

- **Live:** `https://taskmanager.alphalabs.nurexia.co/api`, behind the unlock gate. A request
  without a valid gate cookie gets `401` with the header `X-Gate: login`.
- **Development:** `http://localhost:5001/api`

## Conventions

- Send tokens as `X-Access-Token: Bearer <token>`, not in `Authorization`.
- Errors look like `{"error": "message"}`. A missing or expired token gives `401` and a malformed
  one `422`, both as `{"msg": "message"}`.
- Dates are ISO 8601. Answers are always in UTC, with the offset (`2026-12-18T18:00:00+00:00`). A
  date sent without an offset is read as UTC.

| Method | Path | Token |
|---|---|---|
| GET | `/api/health` | none |
| POST | `/api/auth/register` | none |
| POST | `/api/auth/login` | none |
| POST | `/api/auth/refresh` | refresh |
| GET | `/api/auth/protected` | access |
| GET, PUT | `/api/auth/theme` | access |
| GET, POST | `/api/tasks` | access |
| PUT, DELETE | `/api/tasks/<id>` | access |
| POST | `/api/tasks/<id>/subtasks` | access |
| PUT, DELETE | `/api/tasks/<id>/subtasks/<subtask_id>` | access |

The backend also has a status page at `/` (JSON with `?format=json`). It isn't reachable through
the live site.

## Health

`GET /api/health` returns `200`, or `503` with `"error"` values if the database can't be reached:

```json
{ "status": "ok", "db": "ok", "revision": "unknown" }
```

`revision` comes from the `APP_REVISION` variable or a `REVISION` file, if there is one.

## Account

### POST /api/auth/register

Returns `403` unless `ALLOW_REGISTRATION` is on. The username needs 2 to 80 characters and the
password at least 6.

```json
{ "username": "sam", "email": "sam@example.com", "password": "a long password" }
```

`201`:

```json
{
  "message": "User created successfully",
  "access_token": "...",
  "refresh_token": "...",
  "user": {
    "id": 1,
    "username": "sam",
    "email": "sam@example.com",
    "created_at": "2026-12-18T08:00:00+00:00",
    "theme": null
  }
}
```

### POST /api/auth/login

Send `email` and `password`. `200` has the same shape as above, with the message
`"Login successful"`. A wrong email or password gives `401`.

### POST /api/auth/refresh

Send the **refresh** token in `X-Access-Token`. `200`:

```json
{ "access_token": "..." }
```

Access tokens last 15 minutes and refresh tokens 30 days (`JWT_ACCESS_MINUTES`,
`JWT_REFRESH_DAYS`).

### GET /api/auth/protected

Checks the access token. `200`:

```json
{ "message": "Hello sam!", "user": { "id": 1, "username": "sam", "...": "..." } }
```

### GET and PUT /api/auth/theme

The saved appearance. `GET` returns `{"theme": null}` until one is saved. `PUT` takes:

```json
{ "mode": "dark", "color": "teal" }
```

- `mode`: `light`, `dark` or `system`
- `color`: `blue`, `teal`, `green`, `amber`, `rose`, `purple`, `slate`, `brown`, or `#rrggbb`

It returns `{"theme": {"mode": "dark", "color": "teal"}}`, or `400` for anything else.

## Tasks

Everything here applies only to the signed-in user's tasks. Another user's task gives `404`, as
if it didn't exist.

A task:

```json
{
  "id": 43,
  "title": "Book the dentist",
  "description": "Ask about Friday",
  "completed": false,
  "status": "todo",
  "priority": "high",
  "category": "Personal",
  "subtasks": [{ "id": "b3e9f1a2", "title": "Find the number", "completed": false }],
  "due_date": "2026-12-19T15:00:00+00:00",
  "created_at": "2026-12-18T08:45:00+00:00",
  "updated_at": "2026-12-18T08:45:00+00:00",
  "completed_at": null,
  "user_id": 1
}
```

- `status`: `todo`, `in_progress` or `done`
- `priority`: `low`, `medium`, `high` or `urgent`
- `category`: the project; `General` means none

### GET /api/tasks

Returns a list of tasks, newest first. Optional query parameters:

| Parameter | Effect |
|---|---|
| `status`, `priority`, `category` | exact match |
| `completed` | `true` or `false` |
| `search` | text in the title or description, ignoring case |
| `sort_by=due_date` | earliest due date first, tasks without one last |

### POST /api/tasks

Only `title` is required. An unknown `status` or `priority` becomes `todo` or `medium`. Checklist
items need a `title`; an `id` is added if missing.

```json
{
  "title": "Book the dentist",
  "priority": "high",
  "category": "Personal",
  "due_date": "2026-12-19T15:00:00Z",
  "subtasks": [{ "title": "Find the number" }]
}
```

`201`: `{"message": "Task created successfully", "task": {...}}`. A missing title or an unreadable
date gives `400`.

### PUT /api/tasks/&lt;id&gt;

Send only the fields to change. `200`: `{"message": "Task updated successfully", "task": {...}}`.

- `status` and `completed` follow each other: `done` also sets `completed` and `completed_at`;
  `completed: false` on a done task puts it back to `todo`. If both are sent, a valid `status` wins.
- `due_date: null` removes the date.
- `subtasks` replaces the whole list.
- An empty title or project, or an unknown status or priority, is ignored.

### DELETE /api/tasks/&lt;id&gt;

`200`: `{"message": "Task deleted successfully"}`

## Subtasks

The app itself changes checklists through `PUT /api/tasks/<id>`. These endpoints change one item at
a time. All of them return the updated `task`, and `404` if the task or subtask isn't found.

| Request | Body | Result |
|---|---|---|
| `POST /api/tasks/<id>/subtasks` | `title`, optional `id` and `completed` | `201`, also with the new `subtask` |
| `PUT /api/tasks/<id>/subtasks/<subtask_id>` | `title` and/or `completed` | `200` |
| `DELETE /api/tasks/<id>/subtasks/<subtask_id>` | none | `200` |
