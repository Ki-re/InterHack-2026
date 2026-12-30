# Patterns

## Create Backend Endpoints
- Add schema in `back/app/schemas`.
- Add reusable logic in `back/app/services`.
- Add async route in `back/app/api`.
- Register router in `back/app/api/routes.py`.
- Use `AsyncSession` from `back/app/db.py`.
- Add/update tests under `back/tests` and verify with `python -m pytest -q tests` in `back/`.
- Update `memory/current-state.md` and `memory/api-contracts.md`.

## Create Database Models
- Add model in `back/app/models`.
- Export model in `back/app/models/__init__.py`.
- Import model in `back/alembic/env.py`.
- Add Alembic migration in `back/alembic/versions`.
- Update `memory/current-state.md`, `memory/architecture.md`, and `memory/decisions.md` if needed.

## Create Frontend Pages and Flows
- Add page in `front/src/pages` and wire routes in `front/src/App.tsx`.
- Keep shared UI in `front/src/components`, pure calculations in `front/src/domain`, and data adapters in `front/src/workspace` (`DemoWorkspace` / `RealWorkspace`).
- Keep `domain/`, `demo/`, `components/`, and `pages/` free of direct `@/api` or network calls (`front/tests/unit/boundary.spec.ts` enforces import boundaries).
- Keep visible strings in `front/src/locales/{ca,es,en}.json` via `t()`.
- Verify in `front/` with `npm run typecheck`, `npm run build`, and `npm test` (`npm run test:matrix` when changing shared layout/routes/matrix states).
- Update `memory/current-state.md`.

## Memory Update Loop
- Always update `memory/current-state.md` after implementation.
- Update `memory/api-contracts.md` when APIs change.
- Update `memory/decisions.md` when architectural choices change.
- Update `memory/known-issues.md` when limitations or operational caveats change.
- Keep memory concise and factual.
