# Current State

## Implemented
- Fullstack app: React 19 / Vite 6 / TypeScript / Tailwind CSS v4 frontend paired with FastAPI, async SQLAlchemy 2.0, SQLite, and Alembic backend.
- Database migrations (`0001`–`0010`) and `back/scripts/seed_demo.py`: seed 5 regions (`north`, `east`, `south`, `canary`, `balearic`), 5 managers, 13 agents, and 600 alerts from `/app/ia_data/alerts.csv` (`IA/alerts.csv`).
- Backend hardening and endpoints:
  - `EXTERNAL_PROVIDERS_ENABLED` (default `false`) gates `/ai/chat`, `/audio/synthesize`, and `/audio/transcribe` behind canned responses; live provider calls require `EXTERNAL_PROVIDERS_ENABLED=true`, a valid bearer token, and a non-placeholder `JWT_SECRET_KEY` of at least 32 characters.
  - `/ai/chat`, `/audio/synthesize`, `/audio/transcribe`, and `/auth/login` are rate limited per IP (`20` requests / `60s` per worker).
  - `POST /auth/register` is disabled (`403`) unless `REGISTRATION_ENABLED=true` (default `false`).
  - `PATCH /notifications/{id}/read` and `PATCH /notifications/read-all` require a valid bearer token.
  - Daily notification job keeps at most one unread row per unresolved alert; `GET /notifications` returns the newest row per alert.
  - `GET /regional-dashboard` carries `referenceDate`, client `codCcaa`, and alert `lastOrderDate` / `predictedNextPurchase`.
  - Backend tests (`cd back && python -m pytest -q tests`): `test_hardening.py`, `test_demo_boundary.py`, `test_data_endpoints.py`, `test_kpis.py`, `test_notifications.py` (54 tests passing).
- Public landing and demo (`/`, `/demo`):
  - Four-section scrolling landing (`Landing`, `HowItWorks`, `Models`, `Team`) with section navigation, autoplay step figure preview, 3-question model accordion, vertical team tablist, `ca`/`es`/`en` switcher, and focus-trapped role chooser (`/demo`).
  - Browser-only `DemoWorkspace` (`sessionStorage["keepinibsa.demo"]`) runs delegate and regional flows strictly in memory with zero backend requests, even when browser storage is blocked (`withStorage`).
- Unified app screens (`/login`, `/dashboard`, `/dashboard/alerts/:alertId`, `/assistant`, `/assistant/:alertId`, `/regional-dashboard`, `/regional-dashboard/table`, `/regional-dashboard/clinics`):
  - Styled via `front/src/styles/design.css` (imported in `front/src/main.tsx` after `front/src/index.css`) with `color-scheme: light` and bundled Onest variable font.
  - View Transitions, shared element morphs (`html.mor`), `data-dir` navigation tracking via `router.subscribe(() => rememberEntry())`, and WAAPI regional level slides honoring `prefers-reduced-motion`.
  - Delegate alert list with 4 status tabs, filter popover, "Delegat nou, sense cartera" / other-delegate switching, alert detail with delay line, 4-channel action/dismiss forms with undo toast, DataPane scrollable region, sample voice recorders/players, and per-alert AI chat.
  - Regional dashboard with custom SVG Spain map (`front/src/data/spain-map.ts`), KPI cards, region/manager/community/delegate/client drill-down, comparison table, and clinics-at-risk view.
- Security headers and CSP (`front/nginx.conf`): `Cache-Control "no-cache"`, strict CSP, `X-Content-Type-Options "nosniff"`, `Referrer-Policy`, and `X-Frame-Options "DENY"`.
- Frontend test suite (`front/tests/`): Playwright unit/boundary, demo isolation, routes, motion, shell, delegate, regional, signed-in, header/CSP, keyboard/axe (`a11y.spec.ts`), smoke layout (`layout.spec.ts`), and 87-state × 6-size × 3-lang matrix (`matrix.spec.ts`, run via `npm run test:matrix`; excluded from default `npm test`).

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
- `/login` — trial role login page (`Login.tsx`)
- `/dashboard` and `/dashboard/alerts/:alertId` — delegate alerts list and detail (`AlertList.tsx`, `AlertDetail.tsx`)
- `/assistant` and `/assistant/:alertId` — notifications list and per-alert assistant (`Assistant.tsx`)
- `/regional-dashboard`, `/regional-dashboard/table`, `/regional-dashboard/clinics` — regional manager map, comparison table, and clinics at risk (`Regional.tsx`, `Table.tsx`, `Clinics.tsx`)
