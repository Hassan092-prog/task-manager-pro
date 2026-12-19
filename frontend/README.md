# Frontend

React 19 app built with Vite. See the [main README](../README.md) for setup.

| Command | What it does |
|---|---|
| `npm run dev` | dev server on port 5173, expects the API on port 5001 |
| `npm test` | all tests once (`npm run test:watch` to keep running) |
| `npm run lint` | ESLint |
| `npm run build` | production build into `dist/` |

## Where things are

```
src/
  main.jsx        entry point: service worker, unlock check, then the app
  App.jsx         routes
  config.js       where the API is
  components/     pages and their parts; Dashboard.jsx is the workspace
  hooks/          useTheme (appearance), useOfflineSync (sending offline changes)
  services/       API calls, session, unlock check, offline outbox
  utils/          dates, projects, task helpers, theme colours
  tests/          Vitest and Testing Library
  index.css       fonts, colours and spacing as CSS variables
  App.css         everything else (a few components have their own .css file)
nginx.conf        serves the build, checks the unlock gate, proxies /api
```

## Good to know

- Colours must come from the variables in `index.css`, or custom themes won't reach them.
- Due dates are sent as UTC and shown in the device's time zone; use `utils/dates.js`.
- The saved theme is also read by the inline script in `index.html` and by `gate/login.html`,
  so change the `theme-applied` format in all three places.
- The tasks cache name is set in `vite.config.js` and again in `services/offlineSync.js`.
