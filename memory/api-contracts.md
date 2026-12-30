# API Contracts

## `GET /health`
- Request: none.
- Response: `{ "status": "ok" }`
- Open: no token needed.

## Accounts and roles
- Who an account is comes from the staff tables, compared by exact address, ignoring case: an address in `sales_agents` is that delegate (`sales_delegate`), one in `regional_managers` is a regional manager (`regional_manager`). Any other account, or an address found in both, has no access.
- Accounts are opened on the server with `python -m scripts.create_account EMAIL` (run in `back/`, needs a terminal).
- Data endpoints and `/auth/me` answer `401` without a token, with a malformed, forged or expired one, with one issued for an earlier password, for an account that is not staff, and whenever `JWT_SECRET_KEY` is a placeholder or shorter than 32 characters.
- `403` (`{ "detail": "Not allowed." }`): a valid staff account asking for something outside its role.

## `POST /auth/register`
- Access: disabled (`403`) unless `REGISTRATION_ENABLED=true` (default `false`). A staff address always gets that same `403`.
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
- Request JSON:
  - `email: string`
  - `password: string`
- Response `200`:
  - `access_token: string`
  - `token_type: "bearer"`
  - `user: { id: number, email: string, created_at: datetime, role: "sales_delegate" | "regional_manager", agent_id: number | null, name: string }` (`agent_id` is `null` for a manager; `name` is the staff row's)
- Errors:
  - `401` for a wrong password, an unknown address or an account that is not staff (the same answer for all of these, and for an account whose stored password hash has another iteration count).
  - `503` while `JWT_SECRET_KEY` is a placeholder or shorter than 32 characters.
  - `422` for validation errors.
  - `429` with `Retry-After` above the rate limit (see below).

## Provider Gate and Rate Limit (AI/Voice)
- `EXTERNAL_PROVIDERS_ENABLED=false` (default): returns canned responses matching the response schemas (`es`/`ca`/`en` for chat, canned `{ text }` for transcribe, silent `audio/wav` for synthesize).
- With `EXTERNAL_PROVIDERS_ENABLED=true`: live provider calls require a valid bearer token and a `JWT_SECRET_KEY` of at least 32 characters (not a published placeholder); requests without both still receive the canned demo `200`.
- `429` with `Retry-After` above 20 requests per 60s per IP, shared across the three endpoints and `/auth/login`, per worker process.

## `POST /audio/synthesize`
- Request JSON `{ text: string, lang?: string }`. Response `200` audio (`audio/mpeg` when providers are enabled; silent `audio/wav` in canned mode).
- Errors: `503` if providers are enabled and `ELEVEN_LABS_API_KEY` is missing.

## `POST /audio/transcribe`
- Multipart `file`. Response `200` `{ text: string }`.
- Errors: `503` if providers are enabled and `ASSEMBLYAI_API_KEY` is missing.

## `POST /ai/chat`
- API key stays server-side (`GEMINI_API_KEY`).
- Request JSON:
  - `alert: AlertContext` — `{ clientName, riskLevel, churnProbability, purchasePropensity, customerValue, churnType, explanation, alertContextJson?, predictedNextPurchase?, lastOrderDate? }`
  - `history: ChatMessage[]` — `[{ role: "user"|"assistant", content: string }, ...]`
  - `question: string`
- Response `200`: `{ response: string }`
- Errors (providers enabled):
  - `503` if `GEMINI_API_KEY` is not configured.
  - `502` if the Gemini API call fails.

## `PATCH /notifications/{notification_id}/read`
- Auth: the delegate `agent_id` names. Query `agent_id: int`.
- Response `200`: `NotificationOut`.
- Errors: `401`; `403` for another delegate's `agent_id` or a manager; `404` if not found for that agent.

## `PATCH /notifications/read-all`
- Auth: the delegate `agent_id` names. Query `agent_id: int`.
- Response `200`: `{ marked_read: int }`.
- Errors: `401`; `403` for another delegate's `agent_id` or a manager.

## `GET /regional-dashboard`
- Auth: regional manager. Errors: `401`; `403` for a delegate.
- Request: none.
- Response `200`:
  - `generatedAt: datetime`
  - `kpis: ExecutionKpis`
  - `regions: RegionSummary[]`
  - `underperformers: Underperformer[]`
  - `referenceDate: string | null`: latest `inference_reference_date` in any alert's `alertContextJson` (ISO date); `null` if none is valid.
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
  - Client rows include customer metadata, `codCcaa: string | null` (INE code of the client's community), `kpis`, and alert execution rows (`lastOrderDate`, `predictedNextPurchase`).
- Seeded regions (after migration 0005): `north` (Nord), `east` (Est), `south` (Sud), `canary` (Illes Canàries), `balearic` (Illes Balears).

## `GET /alerts`
- Auth: staff. A delegate gets their own alerts, with or without `agent_id`; another `agent_id` is `403`.
- Query params: `agent_id?: int` — filter alerts to a specific sales agent.
- Response `200`: `SalesAlertResponse[]`
- `SalesAlertResponse`:
  - `id: string`, `clientName: string`, `riskLevel: "low" | "medium" | "high"`, `churnProbability: int`, `purchasePropensity: int`, `customerValue: "low" | "medium" | "high"`, `explanation: string`, `churnType: string`, `status: "pending" | "attended" | "dismissed"`
  - `interactions: InteractionRecord[]`, `events: SystemEventRecord[]`, `dismissReason: string | null`, `dismissedAt: string | null`, `alertContextJson: string | null`, `predictedNextPurchase: string | null`, `lastOrderDate: string | null`
- Data source: `regional_alerts` JOIN `clients`, ordered by `created_at DESC`.

## `GET /agents`
- Auth: staff. A manager gets every agent, a delegate only their own row.
- Request: none.
- Response `200`: `AgentResponse[]` (`id`, `name`, `email`, `zone`, `managerId`) ordered by agent id.

## `GET /notifications`
- Auth: staff. A delegate may only ask for their own `agent_id` (`403` otherwise); a manager may read any.
- Query params: `agent_id: int` (required).
- Response `200`: `NotificationOut[]`, at most one item per alert (the newest row of that agent and alert, read or unread), ordered unread first, then newest first.
- Errors: `422` when `agent_id` is missing.

## `GET /auth/me`
- Auth: `Authorization: Bearer <token>`.
- Response `200`: the `user` object of `POST /auth/login`.
- Errors: `401` as under "Accounts and roles".
