# Architecture

## Folder Structure
- `front/`: Vite React app.
  - `front/src/pages`: route screens (`Landing.tsx`, `Login.tsx`, `AlertList.tsx`, `AlertDetail.tsx`, `Assistant.tsx`, `Regional.tsx`).
  - `front/src/components`: UI modules under `alert/`, `alerts/`, `assistant/`, `landing/`, `regional/`, `shell/`, and `ui/`.
  - `front/src/domain`: shared types, date helpers, sentence formatters, KPI formula (`kpis.ts`), and regional level/risk logic (`levels.ts`).
  - `front/src/demo`: browser-only demo dataset (`alerts.ts`, `org.ts`, `kpis.ts`, `notices.ts`, `assistant.ts`, `session.ts`, `DemoWorkspace.tsx`).
  - `front/src/workspace`: unified `WorkspaceContext`, API adapters (`adapters.ts`), and signed-in workspace (`RealWorkspace.tsx`).
  - `front/src/api`: typed backend helpers (`agents.ts`, `ai.ts`, `auth.ts`, `alerts.ts`, `client.ts`, `regional-dashboard.ts`).
  - `front/src/auth`: auth provider and session state (`auth-context.tsx`, `token.ts`); no network code, `main.tsx` passes the sign-in call in.
  - `front/src/contexts`: `LanguageContext.tsx`.
  - `front/src/hooks`: query hooks (`useAgents.ts`, `useAlerts.ts`, `useNotifications.ts`).
  - `front/src/lib`: `format.ts`, `motion.ts`, `navigate.ts`, `storage.ts`, `utils.ts`.
  - `front/src/locales`: i18n JSON files (`ca.json` default, `es.json`, `en.json`).
  - `front/src/styles`: self-contained design stylesheet (`design.css`).
  - `front/src/data`: static SVG Spain map (`spain-map.ts`).
  - `front/src/assets`: `logo.png`, `icon.png`, `fonts/onest-latin-wght-normal.woff2`, and `team/` portraits.
  - `front/public/`: `icon.png`, `favicon.svg`.
  - `front/tests/`: Playwright unit, isolation, motion, layout, matrix, header, and accessibility specs.
- `back/`: FastAPI app.
  - `back/app/api`: route modules.
  - `back/app/models`: SQLAlchemy models.
  - `back/app/schemas`: Pydantic schemas.
  - `back/app/services`: reusable backend logic (`auth.py`, `regional_dashboard.py`, etc.).
  - `back/app/llm`: Gemini system prompt (`prompt.yaml`) and service.
  - `back/alembic/versions`: database migrations (`0001`–`0010`).
  - `back/scripts/`: startup seed script (`seed_demo.py`) and the account command (`create_account.py`).
  - `back/tests/`: pytest test suite (`test_access.py`, `test_create_account.py`, `test_data_endpoints.py`, `test_demo_boundary.py`, `test_hardening.py`, `test_kpis.py`, `test_notifications.py`).
- `memory/`: project architecture, decisions, contracts, patterns, and current state.

## Data Flow
- `front/src/App.tsx` configures a React Router data router inside `LanguageProvider` and `Stage`, syncing navigation history via `router.subscribe(() => rememberEntry())`.
- `/` and `/demo` render the four-section landing page and profile chooser (`Landing.tsx`). Entering either demo role stores `sessionStorage["keepinibsa.demo"]` and mounts `DemoWorkspace` inside `AppShell` with zero backend API requests.
- `/login` signs in through `POST /auth/login` and stores token and user under `localStorage["inibsa.salesDelegateSession"]`; `api/client.ts` sends the token with every request to the API except the sign-in. The unused speech helper in `api/ai.ts` calls `fetch` directly, without it.
- `/dashboard`, `/dashboard/alerts/:alertId`, `/assistant`, `/assistant/:alertId`, `/regional-dashboard`, `/regional-dashboard/table`, and `/regional-dashboard/clinics` run inside `AppShell` and `Drawer` backed by either `DemoWorkspace` or `RealWorkspace` (`GET /alerts`, `GET /agents`, `GET /notifications`, `GET /regional-dashboard` via TanStack Query).

## Backend Flow
- FastAPI includes routers from `back/app/api/routes.py`.
- Routes validate with Pydantic schemas and use async `get_session`.
- Business logic lives in `back/app/services/`.
- SQLAlchemy models are migrated through Alembic (`0001`–`0010`) and seeded with `back/scripts/seed_demo.py`.
- Data endpoints require a staff account (`get_current_staff`) and are scoped by role; see `api-contracts.md`.
- Provider endpoints (`/ai/chat`, `/audio/synthesize`, `/audio/transcribe`) check `EXTERNAL_PROVIDERS_ENABLED` and bearer authentication before calling external APIs; otherwise they return deterministic canned responses.

## Infra Flow
- Frontend container (`front/nginx.conf`) serves `index.html` with `Cache-Control: no-cache`, strict CSP (`default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `img-src 'self' data:`, `font-src 'self'`, `connect-src 'self'`, `media-src 'self' blob:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` (repeating `nosniff` in the immutable static-asset block).
- `./start.ps1` creates `.env` from `.env.example` when missing and starts Docker Compose.
- Frontend `node_modules` are persisted in a named Docker volume (`interhack-2026_frontend_node_modules`); remove and recreate this volume after adding or removing npm packages.
