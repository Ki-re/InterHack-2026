# Current State

## Implemented
- Fullstack app: React 19 / Vite 6 / TypeScript / Tailwind CSS v4 frontend paired with FastAPI, async SQLAlchemy 2.0, SQLite, and Alembic backend.
- Database migrations (`0001`–`0010`) and `back/scripts/seed_demo.py`: seed 5 regions (`north`, `east`, `south`, `canary`, `balearic`), 5 managers, 13 agents, and 600 alerts from `/app/ia_data/alerts.csv` (`IA/alerts.csv`).
- Backend hardening and endpoints:
  - `EXTERNAL_PROVIDERS_ENABLED` (default `false`) gates `/ai/chat`, `/audio/synthesize`, and `/audio/transcribe` behind canned responses; live provider calls require `EXTERNAL_PROVIDERS_ENABLED=true`, a staff bearer token, and a non-placeholder `JWT_SECRET_KEY` of at least 32 characters.
  - `/ai/chat`, `/audio/synthesize`, `/audio/transcribe`, and `/auth/login` are rate limited per IP (`20` requests / `60s` per worker).
  - `POST /auth/register` is disabled (`403`) unless `REGISTRATION_ENABLED=true` (default `false`).
  - `/agents`, `/alerts`, `/notifications` and `/regional-dashboard` require a staff account and are scoped by role (see `api-contracts.md`); only a delegate marks their own notifications. Accounts are opened with `python -m scripts.create_account EMAIL`. Password hashes use 600000 PBKDF2 iterations and no other count is accepted, so an account stored with another one needs the script.
  - Daily notification job takes a SQLite write lock (`BEGIN IMMEDIATE` with `PRAGMA busy_timeout = 5000`, logging and skipping cleanly if busy) to keep at most one unread row per unresolved alert across concurrent workers; `GET /notifications` returns the newest row per pending alert (excluding attended and dismissed alerts).
  - `GET /regional-dashboard` carries `generatedAt`, `referenceDate`, client `codCcaa`, and alert `lastOrderDate` / `predictedNextPurchase`; regional overdue counts and seven-day windows follow `response.generatedAt` (falling back to response arrival time `dataUpdatedAt` if missing or invalid), while delegate overdue counts use `dataUpdatedAt`.
  - Frontend `resolveApiBaseUrl` falls back from empty/unset `VITE_API_URL` to `/api` in production builds and `http://localhost:8000` in development.
  - Backend tests (`cd back && python -m pytest -q tests`): `test_hardening.py`, `test_demo_boundary.py`, `test_data_endpoints.py`, `test_kpis.py`, `test_notifications.py`, `test_access.py`, `test_create_account.py`.
- Public landing and demo (`/`, `/demo`):
  - Four-section scrolling landing (`Landing`, `HowItWorks`, `Models`, `Team`) with section navigation, autoplay step figure preview, 3-question model accordion, vertical team tablist, `ca`/`es`/`en` switcher, and focus-trapped role chooser (`/demo`, opened by all landing demo CTAs even when a signed-in session is saved).
  - Browser-only `DemoWorkspace` (`sessionStorage["keepinibsa.demo"]`, also bootstrapped cleanly from `demo=delegate|regional` URL parameters on new tabs before stripping via `replaceState`, marked per inner entry on `history.state.demo` across `POP` navigation and blocked-storage reloads, and resolving deep-linked alert IDs to their delegate on start) runs delegate and regional flows strictly in memory with zero backend requests, even when browser storage is blocked (`withStorage`).
- Unified app screens (`/login`, `/dashboard`, `/dashboard/alerts/:alertId`, `/assistant`, `/assistant/:alertId`, `/regional-dashboard`, `/regional-dashboard/table`, `/regional-dashboard/clinics`):
  - Styled via `front/src/styles/design.css` (imported in `front/src/main.tsx` after `front/src/index.css`) with `color-scheme: light` and bundled Onest variable font.
  - View Transitions, shared element morphs (`html.mor`), `data-dir` navigation tracking via `router.subscribe(() => rememberEntry())`, and WAAPI regional level slides honoring `prefers-reduced-motion`.
  - Delegate alert list and detail with 4 status tabs, filter popover, "Delegat nou, sense cartera" / other-delegate switching, alert detail with snapshot reference date & "Data date" timeline labels, distinct single-missing-date messages, 4-channel action/dismiss forms with undo toast, DataPane scrollable region, sample voice recorders/players, and per-alert AI chat.
  - Regional dashboard with custom SVG Spain map (`front/src/data/spain-map.ts`), KPI cards, region/manager/community/delegate/client drill-down (filtering zero-alert clients by `codCcaa` under community filters), comparison table, and clinics-at-risk view.
- Sign-in (`/login`): address and password go to `POST /auth/login`; the server says role and name. The session (`localStorage["inibsa.salesDelegateSession"]`) carries the token, `front/src/api/client.ts` adds it to requests under the API address, and a `401` for the current token, or another tab changing the stored session, ends it and leads to `/login`. A delegate is sent from the regional addresses to `/dashboard`. The query cache is cleared whenever the session changes.
- Security headers and CSP (`front/nginx.conf`): `Cache-Control "no-cache"`, strict CSP, `X-Content-Type-Options "nosniff"`, `Referrer-Policy`, and `X-Frame-Options "DENY"`.
- Frontend test suite (`front/tests/`): Playwright unit/boundary, demo isolation, routes, motion, shell, delegate, regional, signed-in, sign-in and session (`session.spec.ts`), header/CSP, keyboard/axe (`a11y.spec.ts`), smoke layout (`layout.spec.ts`), and full layout/axe matrix (`matrix.spec.ts`, run via `npm run test:matrix`; excluded from default `npm test`).

## Broken / Incomplete
- Voice recording/playback UI runs local sample flows rather than live STT/TTS endpoints.
- Interactive actions and read marks on inner screens update frontend memory during the session (`RealWorkspace` / `DemoWorkspace`).
- No password reset, email verification, or refresh tokens.

## Active Endpoints
- `GET /health`
- `POST /auth/register` (disabled unless `REGISTRATION_ENABLED=true`)
- `POST /auth/login`
- `GET /auth/me`
- `GET /regional-dashboard`
- `GET /alerts`
- `GET /agents`
- `GET /notifications`
- `PATCH /notifications/{notification_id}/read`
- `PATCH /notifications/read-all`
- `POST /ai/chat`
- `POST /audio/synthesize`
- `POST /audio/transcribe`

## Active Frontend Pages
- `/` and `/demo` — public landing page and demo role chooser (`Landing.tsx`)
- `/login` — sign-in with a staff account (`Login.tsx`)
- `/dashboard` and `/dashboard/alerts/:alertId` — delegate alerts list and detail (`AlertList.tsx`, `AlertDetail.tsx`)
- `/assistant` and `/assistant/:alertId` — notifications list and per-alert assistant (`Assistant.tsx`)
- `/regional-dashboard`, `/regional-dashboard/table`, `/regional-dashboard/clinics` — regional manager map, comparison table, and clinics at risk (`Regional.tsx`, `Table.tsx`, `Clinics.tsx`)
