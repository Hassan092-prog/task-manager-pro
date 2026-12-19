# Roadmap

## Principles

1. **Light.** Plain CSS and few dependencies; no UI or chart library.
2. **Good on every screen.** One-handed on a phone, keyboard-friendly on a desktop.
3. **Quick and dependable.** Changes show at once and survive a lost connection.
4. **Plain.** Simple wording, few boxes, nothing shown twice.

## Done

| Step | Result |
|---|---|
| Foundation | routing, sign-in, test suites, CI |
| Tasks | priorities, projects, statuses, checklists, completion times |
| Views | list, drag-and-drop board, stats, command palette |
| Phones | bottom tabs, swipe gestures, bottom sheet, installable app |
| Offline | cached tasks, queued changes, sync on reconnect |
| Docker move (Dec 2026) | hardened containers on the home server, host nginx, nightly backups |
| Unlock gate (Dec 2026) | themed unlock page instead of the browser's password popup |
| Redesign (Dec 2026) | day-sheet look, plainer wording, projects taken from the tasks |
| Appearance (Dec 2026) | mode and colour, synced to the account |

## Open

The [known gaps](STATUS.md#known-gaps) come first. Nothing else is scheduled.

## Dropped

- **Automatic deployment with a runner on the server.** Everything runs in Docker and is deployed
  by hand.
- **Vercel and Render hosting.** Replaced by the home server.
