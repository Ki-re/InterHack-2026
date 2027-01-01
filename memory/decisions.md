# Decisions

## Stack
- Frontend uses React 19, Vite 6, TypeScript, Tailwind CSS v4, `@radix-ui/react-slot`, `class-variance-authority`, React Router, and TanStack Query, paired with a self-contained design stylesheet (`front/src/styles/design.css`) imported in `front/src/main.tsx` after `front/src/index.css`.
- Backend uses FastAPI, Pydantic, async SQLAlchemy 2.0, SQLite, and Alembic.
- Infra uses Docker Compose with hot reload for frontend and backend, plus `front/nginx.conf` for production headers and CSP.

## Architecture
- SQLite remains the default local database.
- Backend endpoints stay thin; reusable logic belongs in `back/app/services`.
- Backend database access uses `AsyncSession`; sync SQLAlchemy sessions are not used.
- Frontend pages live in `front/src/pages`; shared UI lives in `front/src/components`; domain calculations live in `front/src/domain`.
- Workspace abstraction (`front/src/workspace/WorkspaceContext.tsx`) lets delegate and regional screens run against either browser-only demo data (`front/src/demo/DemoWorkspace.tsx`) or signed-in API adapters (`front/src/workspace/RealWorkspace.tsx`).
- i18n is implemented via a lightweight React Context (`LanguageContext`) and JSON locale files in `front/src/locales/{ca,es,en}.json`; formatting preserves typographic apostrophes and ellipses without touching interpolated values.
- Storage helper `front/src/lib/storage.ts` (`withStorage`) keeps language and demo/session state working in memory when browser storage is blocked.

## AI
- AI models use a multi-head architecture for multi-task learning to prevent gradient interference.
- Prediction heads are 2-layer MLPs (`Linear -> BN -> SiLU -> Linear`) for increased non-linear capacity.
- Feature engineering:
    - The dataset is enriched with extensive rolling window features (30d, 90d, 180d, 365d) for spend and purchase frequency.
    - `log1p` transformation is applied to skewed monetary and count features during training.
- Training strategy:
    - **Dynamic Loss Weighting**: Implemented to balance tasks (BCE: 1.0, Days: 5.0, Potential: 2.0) and prioritize harder targets.
    - **Label Smoothing**: Applied to the 'repurchase' BCE loss (0.05) to prevent overconfidence and gradient domination.
    - **Masked Loss**: 'Days' loss is only calculated for samples with actual repurchases.
- Evaluation: 'Days' accuracy is measured with ±3 days and 10% relative tolerance.

## Auth and Providers
- Email/password auth uses JWT bearer tokens and stdlib PBKDF2-HMAC SHA-256 password hashes (`back/app/services/auth.py`).
- Registration (`POST /auth/register`) is closed (`403`) unless `REGISTRATION_ENABLED=true` (default `false`).
- Data endpoints need a staff account. The role comes from the staff tables by exact email match (`sales_agents` is a delegate, `regional_managers` a manager), so `users` has no role column and no migration is needed.
- Staff accounts are opened with `python -m scripts.create_account`; registration never accepts a staff address. A token ends when the account's password changes.
- Provider calls (`/ai/chat`, `/audio/synthesize`, `/audio/transcribe`) are gated by `EXTERNAL_PROVIDERS_ENABLED` (default `false` returns canned responses). Without a valid bearer token, requests receive the canned demo response ("no token means demo").
- When `EXTERNAL_PROVIDERS_ENABLED=true`, live provider calls also require `JWT_SECRET_KEY` to be at least 32 characters and not a published placeholder.
- Rate limit is in-process and stdlib only, keyed on `X-Forwarded-For` / client host.
- PBKDF2 uses 600000 iterations and `verify_password` refuses any other count; `scripts/create_account.py` sets the password again.
- The front end keeps token and user in `localStorage["inibsa.salesDelegateSession"]`. A `401` navigates nowhere by itself: it ends the session and the route guard leads to `/login`. A tab whose stored session disappears or changes drops its own session rather than adopting the other one.

## Public Demo and Redesign
- Public `/` is a four-section scrolling editorial landing page (`Landing`, `HowItWorks`, `Models`, `Team`) tracked via `IntersectionObserver` (`useSections.ts`) with section hash jumps (`#landing`, `#how`/`#landing-2`, `#models`/`#landing-3`, `#team`/`#landing-4`), while `/demo` opens the role chooser modal and `/login` hosts the sign-in form.
- The demo has no backend: `front/src/demo/` builds the 600 dental-clinic alerts, organization hierarchy, KPIs, notices, and assistant answers locally in the browser (`sessionStorage["keepinibsa.demo"]`), performing zero API requests and leaving user actions in memory.
- Theme: `color-scheme: light` following `front/src/styles/design.css`, replacing the earlier dark variant tokens; the design stylesheet is kept intact as a single file.
- Motion: `front/src/lib/motion.ts` and `front/src/lib/navigate.ts` coordinate View Transitions (`data-dir`, `html.mor` shared-element morphs between list and alert detail) and WAAPI level slides on `/regional-dashboard`, falling back cleanly when `prefers-reduced-motion: reduce` is active. History entry index stays synced via `router.subscribe(() => rememberEntry())`.
- Dates when signed in: list and regional screens use the API response's `inference_reference_date` (`referenceDate`) as `today`, while interactive actions taken during the session are stamped with the current browser day.
- Interactive Spain map uses a static custom SVG projection (`front/src/data/spain-map.ts`) rendered without external map libraries (`d3-geo` and `topojson-*` removed).

## Branding
- Brand name is INIBSA; app product name is KeepInibsa.
- `front/src/assets/logo.png` and `front/public/icon.png` / `front/public/favicon.svg` provide brand marks, and `front/src/assets/team/` bundles contributor portraits alongside the bundled Onest font (`front/src/assets/fonts/`).

## Docker
- Frontend uses a named volume (`frontend_node_modules`) to persist dependencies; remove and recreate it when `front/package.json` dependencies change.
- Backend image dependencies are installed from `back/requirements.txt`.

## LLM / Gemini AI
- AI chat is routed through FastAPI (`POST /ai/chat`) so `GEMINI_API_KEY` stays server-side (`back/app/llm/`).
- System prompt lives in `back/app/llm/prompt.yaml`.
- Model: Gemini 2.5 Flash via `google-genai`, wrapped in `asyncio.to_thread`.
