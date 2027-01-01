<p align="center">
  <img src="front/src/assets/logo.png" alt="INIBSA icon" width="388"/>
</p>

# KeepInibsa

<p align="center">
  <strong>Smart Demand Signals for INIBSA, built during InterHack-2026.</strong>
</p>

<p align="center">
  <img alt="InterHack 2026" src="https://img.shields.io/badge/InterHack-2026-2563eb?style=for-the-badge" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&logo=react&logoColor=111827" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?style=for-the-badge&logo=vite&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-0.115-009688?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-Alembic-003b57?style=for-the-badge&logo=sqlite&logoColor=white" />
  <img alt="Gemini" src="https://img.shields.io/badge/Gemini-2.5_Flash-8e75b2?style=for-the-badge&logo=googlegemini&logoColor=white" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-Compose-2496ed?style=for-the-badge&logo=docker&logoColor=white" />
</p>

## Challenge

This project answers the INIBSA challenge **"Smart Demand Signals: Prediccion de necesidad de compra y deteccion temprana de riesgo de abandono en clinicas dentales"** from **InterHack-2026**.

INIBSA works with a large dental-clinic customer base and years of sales history at customer and product level. The challenge is to transform transactional patterns into commercial signals that help teams decide:

- when a clinic is likely to need a replenishment purchase,
- when a loyal customer is starting to deteriorate,
- when a promiscuous buyer may have a capture window versus competitors,
- when a technical-product buyer is showing early churn risk,
- and which commercial channel should act next.

The solution is designed as a standalone application that can later integrate with CRM, tele-sales, and marketing automation platforms.

## What We Built

**KeepInibsa** turns predictive signals into operational sales workflows.

- **Sales Delegate Dashboard**: a table-first alert workspace for dental-clinic clients, with priority, churn risk, purchase propensity, customer value, explanation, product-family context, status tabs, attended/dismissed workflows, and action history.
- **Regional Manager Dashboard**: an executive dashboard with KPI cards, a Spain map by commercial area/autonomous community, regional performance status, and manager -> agent -> client drill-down.
- **AI Insight Panel**: the backend exposes a Gemini 2.5 Flash endpoint (switched off by default via `EXTERNAL_PROVIDERS_ENABLED=false`), while the public app builds sample answers locally from the selected alert's data.
- **Voice and notification integrations**: backend modules for audio/voice-oriented flows and notification support, prepared for richer commercial workflows.
- **Daily alert pipeline concept**: data ingestion, prediction, alert generation, backend loading, and frontend activation are separated so the solution can evolve from hackathon demo to production pipeline.

## Model and Analytics Architecture

The analytical layer lives under `IA/` and focuses on generating interpretable commercial alerts from customer-product purchase behavior.

### Purchase Need and Repurchase Signals

The pipeline estimates whether a customer-product relationship is approaching a likely repurchase moment. It uses historical behavior, recency, purchase frequency, product-family context, and expected next purchase timing.

### Churn and Deterioration Risk

For technical or less regular products, the solution detects changes in order frequency, volume, recency, and customer-specific momentum. It avoids treating normal irregularity as churn by comparing behavior with historical and segment-level expectations.

### Customer Potential and Prioritization

Alerts are ranked using customer value, expected demand gap, urgency, risk, purchase propensity, and commercial impact. The current generated alert set is normalized and rescaled to avoid clustered scores and produce usable operational spread.

### Explainability

Each alert carries business-facing context: affected product family, churn type, predicted next purchase, last order date, annual spend signals, purchase cadence, momentum, and model repurchase signal. The AI assistant receives this context to produce concise, question-aligned explanations.

### Models Used

- `LargePurchaseModel`: multi-head purchase model with a shared representation and specialized outputs for purchase likelihood and days-to-next-purchase. The days head uses masked loss so missing timing targets do not bias the prediction.
- Repurchase prediction model: estimates whether a client/product relationship is likely to reactivate or buy again.
- Purchase propensity model: scores capture opportunity and commercial potential from purchase history and expected demand.
- Churn/risk signal layer: combines model scores, customer history, demand gap, recency, momentum, product-family logic, and percentile-based prioritization.
- Explainability layer: packages model and business variables into a compact alert context that can be shown directly or passed to the assistant.
- Gemini 2.5 Flash: exposed through the backend (`/ai/chat`) and switched off by default (`EXTERNAL_PROVIDERS_ENABLED=false`); the public app constructs sample answers locally from each alert's data.

## Product Architecture

```text
IA pipelines / CSV outputs
        |
        v
FastAPI backend + Alembic migrations + SQLite
        |
        v
Typed API clients with TanStack Query
        |
        v
React dashboards for delegates and regional managers
```

### Backend

- FastAPI application with modular routers under `back/app/api`.
- Async SQLAlchemy models and Alembic migrations.
- SQLite for the standalone hackathon deployment.
- Alert API backed by generated ML alert data.
- Regional dashboard API with aggregated manager, agent, client, and KPI data.
- LLM endpoint that keeps model/API keys server-side.

### Frontend

- **React 19, Vite, TypeScript, Tailwind CSS v4**, and a self-contained design stylesheet (`front/src/styles/design.css`).
- **React Router** for public landing, demo, login, delegate, assistant, and regional routes.
- **TanStack Query** for backend reads.
- **Custom SVG Spain map** (`front/src/data/spain-map.ts`) projected by autonomous community.
- **Catalan, Spanish, and English localization** (`ca`, `es`, `en` in `front/src/locales/`).

### Integrations

- **Gemini**: AI insight generation for alert explanations.
- **Groq**: backend dependency prepared for alternative LLM workflows.
- **ElevenLabs**: backend dependency for voice-oriented UX.
- **AssemblyAI**: backend dependency for transcription/audio flows.
- **Docker Compose**: reproducible local full-stack runtime.

## Main User Flows

1. Open `/` or `/demo` to explore the public demo in Catalan (`ca`), Spanish (`es`), or English (`en`) as either a sales delegate or regional manager — completely in browser memory with no backend calls.
2. Or sign in at `/login` with a staff account (see [Accounts and roles](#accounts-and-roles)) for the backend-backed workspace: a sales delegate lands on `/dashboard` with their own data, a regional manager on `/regional-dashboard`. Actions and read marks there change the screen only; they are not saved.
3. Review alerts, filter by client or churn type, record follow-ups or dismiss/reopen alerts with undo, and ask alert-context questions in `/assistant`.
4. Drill through regional execution KPIs across regions, managers, autonomous communities, delegates, and clinics at risk on `/regional-dashboard`, `/regional-dashboard/table`, and `/regional-dashboard/clinics`.

## Running the Project

### Prerequisites

- Docker Desktop with Docker Compose v2
- PowerShell on Windows
- Environment variables based on `.env.example`

### Environment Settings

Copy `.env.example` to `.env` if needed (`start.ps1` does this automatically):

- `JWT_SECRET_KEY`: sign-in needs a random value of 32 characters or more; with a placeholder or a shorter one, sign-in and every data endpoint are off. `python -c "import secrets; print(secrets.token_hex(32))"` prints one.
- `EXTERNAL_PROVIDERS_ENABLED=false` (default): AI chat and audio endpoints return canned responses without calling Gemini, ElevenLabs, or AssemblyAI. Before setting `EXTERNAL_PROVIDERS_ENABLED=true`, configure a strong random `JWT_SECRET_KEY` (at least 32 characters, not a placeholder) and review existing accounts in the `users` table.
- `REGISTRATION_ENABLED=false` (default): keeps `POST /auth/register` closed (`403`).

### Accounts and roles

Who an account is comes from the staff tables: an address in `sales_agents` is that delegate, one in `regional_managers` is a regional manager. No other account can sign in or read data.

Accounts are opened on the server, and passwords (8 to 128 characters) are set, with a command that asks for the password on the terminal:

```powershell
docker compose exec backend python -m scripts.create_account <staff address>   # without -T
```

Without Docker, run `python -m scripts.create_account <staff address>` in `back/`. Run it again to give an account a new password; that also ends its open sessions.

### Start

```powershell
./start.ps1
```

The script checks Docker, creates `.env` from `.env.example` when missing, and starts the Docker stack.

### URLs

- Frontend: http://localhost:5173
- Backend: http://localhost:8000
- FastAPI docs: http://localhost:8000/docs

### Useful Commands

```powershell
# Frontend typecheck, build, and tests (hosted locally)
cd front
npm run typecheck
npm run build
npm test
npm run test:matrix   # full 87-state x 6-size x 3-language + axe matrix

# Backend test suite
cd back
python -m pytest -q tests

# Docker Compose helpers
docker compose up --build
docker compose run --rm backend alembic upgrade head
```

## Repository Layout

```text
front/      React + Vite frontend and Playwright suite
back/       FastAPI backend, models, services, migrations, and pytest suite
IA/         ML pipelines, generated predictions, alert CSVs, explainability work
docs/       planning/spec artifacts
memory/     project architecture, decisions, contracts, and state notes
nginx/      production reverse proxy configuration
scripts/    project automation
```

## Key API Endpoints

- `GET /health`
- `GET /alerts`
- `GET /agents`
- `GET /notifications`
- `PATCH /notifications/{notification_id}/read`
- `PATCH /notifications/read-all`
- `GET /regional-dashboard`
- `POST /ai/chat`
- `POST /audio/synthesize`
- `POST /audio/transcribe`
- `POST /auth/register` (closed unless `REGISTRATION_ENABLED=true`)
- `POST /auth/login`
- `GET /auth/me`

## Future Work

- Connect the alert pipeline to a scheduled production data source.
- Add CRM and marketing automation export hooks.
- Add automated regression tests for alert generation and KPI aggregation.
- Feed commercial outcomes back into model tuning and false-positive reduction.

---

## Contributors

<table>
  <tr>
    <td align="center" width="33%">
      <a href="https://github.com/Ki-re">
        <img src="https://github.com/Ki-re.png" width="120" style="border-radius:50%" alt="Erik Batiste"/><br/>
        <strong>Erik Batiste</strong>
      </a><br/>
      <em>Core Full Stack Engineer</em><br/><br/>
      Architected the foundational full-stack app with FastAPI/React, DevOps infrastructure, DB pipelines and Gemini LLM integrations.
    </td>
    <td align="center" width="33%">
      <a href="https://github.com/Yearsuck">
        <img src="https://github.com/Yearsuck.png" width="120" style="border-radius:50%" alt="Ernest Rull"/><br/>
        <strong>Ernest Rull</strong>
      </a><br/>
      <em>DevOps & Frontend Engineer</em><br/><br/>
      Led VPS deployment, bilingual frontend features, ElevenLabs voice cloning and agent-scoped notifications.
    </td>
    <td align="center" width="33%">
      <a href="https://github.com/Alvaroost8">
        <img src="https://github.com/Alvaroost8.png" width="120" style="border-radius:50%" alt="Alvaro Saenz-Torre"/><br/>
        <strong>Alvaro Saenz-Torre</strong>
      </a><br/>
      <em>Lead Machine Learning Engineer</em><br/><br/>
      Designed and trained the B2B neural networks, ingestion, inference, explainability and actionable Alert routing.
    </td>
  </tr>
</table>
