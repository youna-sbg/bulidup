# LAST PIECE

Business Simulation & Decision Intelligence. Business Modeling, Simulation Engine, Business Intelligence, Risk & Decision Analysis and the AI Decision Assistant share the authenticated workspace. The official BuildUp specification is pending. The [feature traceability matrix](docs/BUILDUP_FEATURE_TRACEABILITY.md) distinguishes supplied requirements from official competition coverage.

## Run locally

For Docker Desktop on Windows, use the [Docker Compose setup](docs/DOCKER.md). It builds the production app and initializes an isolated PostgreSQL database automatically.

Use Node.js 24, npm 11 and PostgreSQL 16. Configure the local database below before signing in. From the project root in PowerShell, run

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the workspace](http://localhost:3000), create an account with a password of 12–128 characters and select your personal organization. Stop the server with Ctrl+C. On other platforms use npm in place of npm.cmd.

| Path | Page |
|---|---|
| / | Overview |
| /modeling | Business Modeling |
| /simulation | Simulation Engine |
| /bi | Business Intelligence (`/intelligence` redirects here) |
| /decisions | Risk & Decision Analysis |
| /assistant | AI Decision Assistant |
| /api/health | Process liveness only |

## Local database configuration

1. Install dependencies with `npm ci`. Create a dedicated empty development database, a migration owner and a separate login named last_piece_app with no ownership, elevated privileges or BYPASSRLS. Use a private database where untrusted users cannot create public schema objects.
2. Copy .env.example to .env.local if absent. Set DATABASE_URL to the last_piece_app URI with host and database. Set BETTER_AUTH_URL to the exact browser origin, using HTTPS outside localhost. Generate BETTER_AUTH_SECRET with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep secrets server-side and out of Git.
3. In a separate migration shell set MIGRATION_DATABASE_URL to the owner URI for that same database. Run `npm run db:migrate` and apply scripts/grants.sql as the migration owner using psql. Close this shell and run the application without owner credentials. Use `npm run db:generate` after schema changes and review generated SQL, including custom policies and triggers, before migration.

Registration provisions an owner membership in the user insert transaction. Each protected request resolves the database session and rechecks membership. The organization cookie is an untrusted selection hint. The application sets transaction-local actor and organization values and applies explicit predicates plus forced RLS. Keep all future tenant data access inside the authorized callback in src/server/auth/access.ts. Only the personal selection list may use an empty organization scope.

All roles can read their workspace. Managers, admins and owners can rename it via PATCH /api/organizations/{id}. Admins and owners can list invitations via GET /api/organizations/{id}/invitations. Ownership transfer is reserved. Additional memberships are provisioned administratively in the database. Invitation delivery, acceptance and email verification are not enabled. Do not authorize access based on email alone. Sessions expire after 12 hours or on logout. Rate limiting is process-local. Configure a trusted ingress and shared rate limiting before scaling to multiple instances.

## Business Modeling

For an existing Phase 2 database, install the locked dependencies, run the new migration and reapply scripts/grants.sql as the migration owner. Runtime members can read. Managers, admins and owners can write. Start with the profile and master records, then use their permanent codes on linked records. A referenced record must be unlinked or its dependents archived before it can be archived.

Import one record type at a time. Use UTF-8 comma-separated CSV or an XLSX workbook with values on sheet1. Export formulas as values. Files are limited to 1 MB, 500 data rows and 64 columns. Use ISO dates, decimal points, currency codes and a header row. Blank optional fields mean missing, ? means explicitly unknown and zero is a value. The basis defaults to fact. Check the mapping and row errors before importing. Exact file, type and mapping retries return the previous batch. To correct a skipped row, import a corrected file. To change an existing code's data, use Edit record.

## Simulation Engine

For an existing development database, run `npm run db:migrate` with the owner URI and reapply scripts/grants.sql after all migrations, including 0003_decision_evidence. Use the restricted runtime login in the application.

Open /simulation as a manager, admin or owner. Create a baseline from factual items, enter the starting date, currency, cash and relevant balances and terms, then run it. Review any missing data warnings. Branch a saved version to change assumptions on the same facts. Members can inspect projections. Use All runs to inspect older versions and Replay to reproduce the original inputs. Resume is available for abandoned runs. See the [calculation contract](docs/BUILDUP_SIMULATION_MODELS.md) for formulas and scope.

## Business Intelligence

Open `/bi` as any active workspace member. Set the historical date range, aggregation and currency; choose a factual cash asset account for journal cash reports. Drill into source records or download the current, preceding and trend periods as CSV. Choose a completed or incomplete saved run from Simulation Engine to inspect and export its forecast separately. See the [BI calculation and forecasting contract](docs/BUILDUP_BUSINESS_INTELLIGENCE.md) for scope and missing-data rules.

## Risk & Decision Analysis

Open `/decisions`. Select a finished baseline and at least one distinct finished alternative on the same frozen business data. Choose an objective, direction and constraints. Add named conditions (for example, optimistic and pessimistic), absolute driver changes, sensitivity ranges and optional recovery actions. Evaluate first, then select an alternative, explain why and save the reviewed revision. All members can evaluate; managers, admins and owners can save. The economics calculators also accept explicit assumptions without a simulation. See [decision methods and evidence](docs/BUILDUP_DECISIONS.md) for interpretation and limits.

## AI Decision Assistant

Apply migration `0004_assistant_memory` and rerun `scripts/grants.sql` before opening `/assistant`. Set private `ASSISTANT_API_KEY` and `ASSISTANT_MODEL`, and point `ASSISTANT_BASE_URL` at a loopback OpenAI-compatible chat-completions endpoint with function calling and token usage reporting. No Codex or IDE credentials are used. The only supported remote base is `https://api.openai.com/v1`, with explicit `ASSISTANT_ALLOW_REMOTE=true`. Check tool-call compatibility before enabling it in production. Without valid runtime configuration, existing conversations remain readable but the natural-language planner is unavailable.

The adapter sends a finite set of candidate tool labels to the configured provider, not raw messages, records, chat history, values or results. It resolves the selected binding locally and displays actual tool output, not generated financial figures. Examples: “Revenue from 2025-01-01 to 2025-01-31 in USD”, “Show my saved decisions”, or “What if price to 8 on revision [revision UUID]?” Use identifiers from your workspace. Structured worksheet assumptions are supported for more complex requests. Unrecognized or underspecified requests require clarification. There is no autonomous learning or unrestricted chat execution.

Each conversation is private to its actor and workspace. Membership is rechecked on read; branching/running a scenario or saving a decision requires a single-use confirmation and the underlying module's write permission. Only the latest step is actionable; confirmations expire after 15 minutes. Provider timeouts default to 8 seconds. `ASSISTANT_REQUESTS_PER_HOUR` limits questions, confirmations and continuations per member and workspace (default 30). Usage and tool results are recorded in the conversation. No unvalidated model prose is streamed. Long-running simulations use the existing worker.

For a decision walkthrough, ask to compare a baseline run UUID and a compatible branch run UUID. Use the suggested closing-cash or operating-profit question to evaluate the same alternatives, then choose “Save that recommendation” to review it before confirming. For financing, expedite and counteroffer terms, open the economics worksheet instead of guessing missing inputs. See the [adapter guide](docs/BUILDUP_INTEGRATIONS.md) for Persian requests, date and currency conventions, and exact live verification steps in normal and streaming mode.

On a **development database only**, with the owner connection already supplied privately as `MIGRATION_DATABASE_URL` and `last_piece_app` pre-created, use:

```powershell
npm.cmd run db:migrate
if ($LASTEXITCODE -eq 0) { psql --dbname="$env:MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f .\scripts\grants.sql }
```

The isolated test harness creates its own database, verifies migration order and reruns the migrator; it never prepares your separate development database.

## Verification

Run the following from the root with the development server stopped.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run start
```

The last command serves the production build at http://localhost:3000. Stop it with Ctrl+C. Put initdb and pg_ctl on PATH. Use `npm run test:db` for database checks alone. The full browser suite includes those checks, creates a disposable loopback PostgreSQL cluster with generated credentials and runs the production server on 127.0.0.1 port 3217. Use the npm wrapper so fixtures never target an existing database. After building, use installed Microsoft Edge on Windows

```powershell
$env:PLAYWRIGHT_CHANNEL = "msedge"
npm.cmd run test:e2e
```

Alternatively leave PLAYWRIGHT_CHANNEL unset and install Chromium once with `npx playwright install chromium` before `npm run test:e2e`.

## Code map

- src/app and src/components contain routes, shared navigation, error handling and UI. The dynamic module page renders the remaining previews.
- src/application/catalog.ts composes typed module entries from src/modules. Each module has application, domain and infrastructure boundaries. Reserve domain for pure calculations and infrastructure for persistence adapters.
- src/server contains authentication, authorization, server-only database access and validated configuration. src/shared contains cross-module contracts.
- src/integrations holds adapter contracts. src/worker/simulation.ts executes simulation jobs.
- BI CSV downloads return `X-Export-Id`. The append-only `export_audit` entry records the authenticated workspace, actor, timestamp, resolved filters and factual source population (record codes and versions), or the forecast run/revision/snapshot. Its SHA-256 covers the exact UTF-8 download bytes including BOM. This logs generation, not proof that the client saved the file. Run `node scripts/test-postgres.mjs --platform-only` for the isolated PostgreSQL check.
- Simulation branches retain their parent and frozen snapshot. When the baseline advances on that snapshot, **Rebase onto baseline** creates a new branch revision using the newer baseline's untouched fields and the branch's changes. Competing changes to a plan field (including a shared assumptions object) are rejected without a write; branch names remain local. Historical runs stay pinned.
- tests/unit and tests/browser cover foundation contracts and production navigation.

The [architecture documents](docs/BUILDUP_ARCHITECTURE.md) distinguish the delivered system from the proposed full competition scope.
