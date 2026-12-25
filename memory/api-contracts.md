# API Contracts

## `GET /health`
- Auth: none.
- Request: none.
- Response: `{ "status": "ok" }`

## `POST /auth/register`
- Auth: none. `403` unless `REGISTRATION_ENABLED=true` (default `false`).
- Request JSON:
  - `email: string` normalized lowercase, valid email shape.
  - `password: string` min 8, max 128.
- Response `201`:
  - `access_token: string`
  - `token_type: "bearer"`
  - `user: { id: number, email: string, created_at: datetime }`
- Errors:
  - `409` when email already exists.
  - `422` for validation errors.

## `POST /auth/login`
- Auth: none.
- Request JSON:
  - `email: string`
  - `password: string`
- Response `200`:
  - `access_token: string`
  - `token_type: "bearer"`
  - `user: { id: number, email: string, created_at: datetime }`
- Errors:
  - `401` for invalid email or password.
  - `422` for validation errors.
  - `429` with `Retry-After` above the rate limit (see below).

## Demo mode and rate limit (AI/voice)
- `EXTERNAL_PROVIDERS_ENABLED=false` (default): no provider calls, same response schemas. Chat returns a canned `es`/`ca`/`en` answer (other languages: `es`); transcribe returns a canned `{ text }`; synthesize returns a silent `audio/wav`.
- With the flag on, a provider is called only for a request with a valid bearer token and only if `JWT_SECRET_KEY` has at least 32 characters and is not a published placeholder. Otherwise the same canned `200`.
- `429` with `Retry-After` above 20 requests per 60s per IP, shared by the three endpoints and `/auth/login`, per worker process.

## `POST /audio/synthesize`
- Auth: optional bearer token (see Demo mode). Request JSON `{ text: string, lang?: string }`. Response `200` audio (`audio/mpeg` when providers are enabled).
- Errors: `503` if providers are enabled and `ELEVEN_LABS_API_KEY` is missing.

## `POST /audio/transcribe`
- Auth: optional bearer token (see Demo mode). Multipart `file`. Response `200` `{ text: string }`.
- Errors: `503` if providers are enabled and `ASSEMBLYAI_API_KEY` is missing.

## `POST /ai/chat`
- Auth: optional bearer token (see Demo mode); API key is server-side only.
- Request JSON:
  - `alert: AlertContext` — `{ clientName, riskLevel, churnProbability, purchasePropensity, customerValue, churnType, explanation, alertContextJson?, predictedNextPurchase?, lastOrderDate? }`
  - `history: ChatMessage[]` — `[{ role: "user"|"assistant", content: string }, ...]` (full prior conversation)
  - `question: string` — the new user message
- Response `200`: `{ response: string }`
- Errors (providers enabled):
  - `503` if `GEMINI_API_KEY` is not configured.
  - `502` if the Gemini API call fails.

## `PATCH /notifications/{notification_id}/read`
- Auth: `Authorization: Bearer <token>`. Query `agent_id: int`.
- Response `200`: `NotificationOut`.
- Errors: `401` without a valid token; `404` if not found for that agent.

## `PATCH /notifications/read-all`
- Auth: `Authorization: Bearer <token>`. Query `agent_id: int`.
- Response `200`: `{ marked_read: int }`.
- Errors: `401` without a valid token.

## `GET /regional-dashboard`
- Auth: none for current MVP; frontend access is controlled by mocked role routing.
- Request: none.
- Response `200`:
  - `generatedAt: datetime`
  - `kpis: ExecutionKpis`
  - `regions: RegionSummary[]`
  - `underperformers: Underperformer[]`
  - `referenceDate: string | null`: latest `inference_reference_date` in any alert's `alertContextJson` (ISO date, not narrowed by `ccaa`); `null` if none is valid.
- `ExecutionKpis`:
  - `totalAlerts`, `pendingAlerts`, `attendedAlerts`, `dismissedAlerts`
  - `attendedRate`, `dismissalRate`, `highRiskBacklog`, `overdueFollowups`
  - `averageResponseHours: number | null`
  - `executionScore: number`
  - `status: "good" | "warning" | "critical"`
- Region hierarchy:
  - `RegionSummary` includes `slug`, `name`, `kpis`, and `managers`.
  - Manager summaries include `agents`.
  - Agent summaries include assigned `clients`.
  - Client rows include customer metadata, `codCcaa: string | null` (INE code of the client's community), `kpis`, and alert execution rows.
  - Alert execution rows include `lastOrderDate` and `predictedNextPurchase` (`string | null`, ISO date).
- Seeded regions (after migration 0005):
  - `north` — Nord
  - `east` — Est
  - `south` — Sud
  - `canary` — Illes Canàries
  - `balearic` — Illes Balears

## `GET /alerts`
- Auth: none for current MVP.
- Query params: `agent_id?: int` — filter alerts to a specific sales agent.
- Response `200`: `SalesAlertResponse[]`
- `SalesAlertResponse`:
  - `id: string`
  - `clientName: string`
  - `riskLevel: "low" | "medium" | "high"` (mapped from DB "high"/"medium"/"low")
  - `churnProbability: int`
  - `purchasePropensity: int`
  - `customerValue: "low" | "medium" | "high"`
  - `explanation: string`
  - `churnType: string` (e.g. "Total", "Producto 4566", "Combinat")
  - `status: "pending" | "attended" | "dismissed"` (from DB — seeded by demo script)
  - `interactions: InteractionRecord[]` — deserialized from `interactions_json` column; empty array if null
  - `events: SystemEventRecord[]` — deserialized from `events_json` column; empty array if null
  - `dismissReason: string | null`
  - `dismissedAt: string | null` (ISO datetime)
  - `alertContextJson: string | null` (JSON blob of ML ctx_* fields for LLM enrichment)
  - `predictedNextPurchase: string | null` (ISO date string)
  - `lastOrderDate: string | null` (ISO date string)
- Data source: `regional_alerts` JOIN `clients`, ordered by `created_at DESC`. Filtered by `clients.agent_id` if `agent_id` query param provided.

## `GET /agents`
- Auth: none for current MVP.
- Request: none.
- Response `200`: `AgentResponse[]`
  - `id: int`
  - `name: string`
  - `email: string`
  - `zone: "north" | "east" | "south" | "canary" | "balearic"`
  - `managerId: int`
- Data source: `sales_agents` JOIN `regional_managers` JOIN `regions`, ordered by agent id.

## `GET /notifications`
- Auth: none for current MVP.
- Query params: `agent_id: int` (required).
- Response `200`: `NotificationOut[]`, at most one item per alert: the newest notification of that agent and alert, read or unread. Older rows of the same alert stay in the table and are not returned.
- `NotificationOut`: `id: int`, `agent_id: int | null`, `alert_id: string`, `title: string`, `body: string`, `created_at: datetime`, `read_at: datetime | null`.
- Order: unread first, then newest first.
- Rows are written by the daily job (at startup and 09:00) for pending high-risk alerts older than 2 days. While the newest row of an alert is unread, the job refreshes its `body` and adds no row; after it was read, a later day adds a new row.
- Errors: `422` when `agent_id` is missing.

## `GET /auth/me`
- Auth: `Authorization: Bearer <token>`.
- Request: none.
- Response `200`:
  - `{ id: number, email: string, created_at: datetime }`
- Errors:
  - `401` for missing, invalid, expired, or unknown-user token.
