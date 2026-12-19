# Status

As of 18 December 2026. Version 2.0.0, live on the home server since 6 December 2026.

## Working

| Area | What's there |
|---|---|
| Access | unlock gate with lockout after 5 wrong passwords, app sign-in, token refresh, sign-up switch |
| Tasks | create, edit, delete, priority, project, due date, notes, checklist, JSON export, clear completed |
| Views | Today with the day line, Inbox, Upcoming, Completed, per project, board, stats |
| Finding things | search, priority and project filters, pick a day, command palette |
| Phones | bottom tabs, swipe to finish or delete, bottom-sheet dialog, installable |
| Offline | last tasks stay available, changes are queued and sent later |
| Appearance | light, dark or match device; eight colours or a custom one; synced to the account |
| Operations | hardened containers, health checks, nightly verified backups, CI, Dependabot |

## Tests

| Suite | Tests |
|---|---|
| Frontend (Vitest) | 137 in 18 files |
| Backend (pytest) | 53; CI requires at least 85% coverage |
| Gate (pytest) | 35 |

## Known gaps

- The command palette shows shortcuts such as `G I` next to the views, but those keys do nothing.
- When something unexpected fails, the API returns the internal error text with the 500. It should
  log it and send a general message. Malformed input such as a `null` title also ends up as a 500
  instead of a 400.
- If `SECRET_KEY` or `JWT_SECRET_KEY` is missing from `.env`, the backend starts with a built-in
  development value instead of refusing to start.
- Signing out doesn't revoke tokens on the server; a copied refresh token works until it expires.
- There is no way to change or reset the app password from the app.
- Dependabot doesn't watch the gate's Dockerfile or test requirements.
- The notes box in the side panel is kept only in that browser and is cleared on sign-out.
