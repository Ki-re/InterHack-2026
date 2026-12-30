# Known Issues

## Operational Notes
- Old notification rows written before the one-per-alert rule stay in the table; `GET /notifications` returns only the newest row per alert.
- In multi-worker deployments, concurrent worker startups running the daily notification job can each insert a row for a new alert; `GET /notifications` still returns one row per alert.

## Incomplete / Demo-Scoped Features
- Voice recording and playback buttons in the frontend run local sample flows and are not connected to live speech-to-text or text-to-speech backends.
- Regional week-over-week comparison displays `"igual"` when the dataset uses frozen dates without distinct prior-week changes.
- In public demo mode (`DemoWorkspace`), alert actions, notification read state, AI replies, and voice flows stay strictly in browser memory with no backend calls.
- Live AI and voice provider calls (`EXTERNAL_PROVIDERS_ENABLED=true`) activate only when a non-placeholder `JWT_SECRET_KEY` of at least 32 characters is configured; every existing account in the `users` table can reach those providers once enabled.
- Password reset, email verification, and refresh tokens are not implemented.

## Environment & Tooling
- When modifying dependencies in `front/package.json`, remove and recreate the Docker `frontend_node_modules` volume so the container picks up the updated lockfile.
