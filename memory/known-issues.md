# Known Issues

## Bugs
- Host `npm run typecheck` in `front/` fails because `tsc` is unavailable on the host install. Use `docker compose run --rm frontend npm run typecheck` instead.

- Notification rows written before the one-per-alert change stay in the table (nothing is deleted); `GET /notifications` no longer returns them.
- Each of the two production workers runs the notification job; if both run at once they can each add a row for a new alert. The list still returns one per alert.

## Incomplete Features
- No automated backend tests.
- No frontend route/auth smoke tests.
- In public demo mode, alert actions, notification read state, AI responses, TTS, and STT are intentionally frontend-only or disabled so one demo user cannot alter another user's DB-backed baseline.
- Regional dashboard data comes from deterministic seed rows, not production source systems yet.
- No password reset or email verification.
- No refresh token or role/permission model.

## Security (open)
- `PATCH /notifications/*` and `/auth/register` are unauthenticated and not rate limited.
- `/docs` and `/openapi.json` are public.
- `/ai/chat` `502` returns the raw provider error; chat and TTS text have no length cap (matters when providers are enabled).
- INIBSA-provided sales data is tracked in the repo (`IA/Datasets.xlsx`, `IA/dataset.csv`, `IA/predicciones.csv`).

## Technical Debt
- JWT secret defaults to development value unless overridden in `.env`.
- Current INIBSA frontend auth is mocked in `localStorage`; replace with backend auth before production use.
- When adding new npm packages, the Docker named volume `interhack-2026_frontend_node_modules` must be manually removed and the container restarted, otherwise the stale volume shadows the new package.
