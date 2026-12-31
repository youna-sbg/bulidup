# LAST PIECE | Proposed platform architecture

The [audit](BUILDUP_KNOWN_LIMITATIONS.md) confirms a greenfield project. Next.js, TypeScript and App Router are required. The remaining choices are proposed for approval pending the full specification.

## Delivered through Phase 4

The authenticated /modeling workspace uses /api/model. The selection cookie must match the request workspace and pass the existing membership and permission checks. Reads require workspace.read. Writes require model.write, granted to managers, admins and owners. The migration in drizzle/0001_business_model.sql adds composite tenant keys, forced RLS, 22 operational tables and append-only batch and revision history for the runtime role.

src/modules/model/application/business.ts exports readWorkspace, activeFacts and readRevisions. Current records come from a single statement. The current service reads organization data in memory and serializes writes per tenant. It is designed for bounded interactive imports. External connectors in src/integrations/business.ts are interfaces only.

The /simulation workspace uses /api/simulation and src/modules/sim/application/service.ts. Each baseline seals active facts via activeFacts in the authorized transaction. Immutable snapshot and version rows feed run history. The Next.js after callback dispatches a leased PostgreSQL job through src/worker/simulation.ts. The calculation package has no database dependency. Restrictive model policies block simulation-context writes. See [the delivered model and limitations](BUILDUP_SIMULATION_MODELS.md) for formulas and recovery. The dedicated worker process and broader architecture below remain design targets.

## One workspace and one business history

Use one Next.js application in the workspace root with strict TypeScript, npm and App Router. Server Components read through authorized application services. Client Components handle interactive charts, calendars and editors. Route Handlers expose versioned HTTP contracts and validate inputs with Zod. Keep domain calculations free of framework imports. A separate Node.js worker process in the same repository imports the same TypeScript services and executes durable jobs outside HTTP requests. PostgreSQL with Drizzle and reviewed SQL migrations supports explicit constraints, row policies, a job table and a transactional outbox. Use object storage for immutable source artifacts and large results. Isolate solver and model libraries behind typed interfaces and benchmark before selecting them.

| Proposed path | Responsibility | Consumes → produces |
|---|---|---|
| src/app/(workspace)/[org]/ and src/components/ | Shared layout, organization picker and five module views | Authorized services → linked views |
| src/app/api/v1/ | Thin Route Handlers | Validated inputs → service calls |
| src/server/ and src/worker/ | Identity, tenant context, policy, jobs, audit, idempotency and job entry point | Verified principal → authorized command |
| src/modules/model/ | Canonical records, validation, provenance, commitments and publication | Staged inputs → sealed snapshot |
| src/modules/sim/ | Scenario revisions, event execution, trials, parameter sweeps, optimization | Snapshot and overrides → immutable runs |
| src/modules/bi/ | Metrics, forecasts and outcome evaluation | As-of history → dated estimates and scores |
| src/modules/decision/ | Risk, alternatives, financing, recommendations and evidence | Comparable runs → reviewable decision |
| src/modules/ai/ | Tool registry, conversation and evidence rendering | Authorized intent → cited answer or abstention |
| src/integrations/ and src/server/reports/ | External I/O and scoped exports | Provider or result contracts → tracked artifacts |

Within each module separate domain logic, application use cases and persistence adapters. Export a small public interface. Prohibit direct access to other modules' private tables or internals. Keep database and provider code server-only. Put shared value types in src/shared/, database bindings in src/server/db/, migrations in drizzle/ and cross-module tests in tests/. Disable shared caching of tenant responses by default.

## Access and isolation

Use an OIDC identity provider, verified issuer, audience, expiry and nonce, server-side session with secure HTTP-only cookies and CSRF checks. Resolve user by issuer and subject. Check active membership on each request. Route prefix /v1/orgs/{org} selects context only. Deny by default.

| Role | Granted actions within one organization |
|---|---|
| Viewer | Read permitted published metrics and decisions |
| Editor | Viewer plus stage, correct and publish business inputs |
| Analyst | Viewer plus use approved snapshots, create scenarios, run models and propose decisions |
| Approver | Viewer plus sign or reject evidence bundles |
| Admin | Manage membership, connections and audit access |

Roles may combine. Grant sensitive field access, export and assistant use separately. Require a different approver from the proposer for binding decisions under the proposed policy. Revocation invalidates sessions for that tenant and prevents job start or result delivery. Use composite keys and forced row policies as described in the [data model](BUILDUP_DATA_MODEL.md). Scope cache keys by tenant, permissions and immutable revision. Check object authorization on every download.

## End-to-end flow

1. Stage manual or [adapter](BUILDUP_INTEGRATIONS.md) input. Validate and publish one consistent snapshot. Editors correct by appending revisions.
2. Analysts fork a scenario from a snapshot. Freeze effective overrides and assumptions on submission. POST /runs accepts a scenario revision and idempotency key and returns 202 with a job ID. Same key and payload returns the same resource. Reject conflicting reuse with 409.
3. In one transaction record command, audit and job. Workers lease queued jobs with SKIP LOCKED, renew leases, retry transient errors with limits and atomically publish one result per run. States are queued → running → succeeded, failed or cancelled. Reject stale lease holders. Incomplete attempts cannot appear as completed results.
4. Simulation reads only sealed inputs. Separate worker privileges allow result writes and prohibit writes to business history. Forecasts enter a run only via pinned versions. BI shares metric definitions and distinguishes actual, predicted and simulated values.
5. Decision analysis compares compatible outputs. The [assistant](BUILDUP_AI_ARCHITECTURE.md) uses the same services. Reports capture inputs, units, as-of time, uncertainty and evidence IDs. Approval records a decision. Any operational execution requires a separate authorized workflow.
6. Match subsequent actuals to frozen predictions. Store scores and revisions visibly. Monitor error by horizon, data quality, queue age, failure rate, solver gap and tool validation failures. Correlate requests, jobs and audit events by trace ID.

Use encrypted transport and storage, managed secrets, migration checks, isolated environments and tested backup restoration. Keep provider and hosting choices open. See [models](BUILDUP_SIMULATION_MODELS.md), [roadmap](BUILDUP_IMPLEMENTATION_ROADMAP.md) and [tests](BUILDUP_TEST_STRATEGY.md).
