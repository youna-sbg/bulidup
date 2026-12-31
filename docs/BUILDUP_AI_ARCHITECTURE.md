# AI Decision Assistant

Use a server-side orchestrator in src/modules/ai/ behind POST /api/v1/orgs/{org}/assistant. The language model interprets intent and proposes tool calls. Domain services own calculations and authorization. Keep model access behind a [provider adapter](BUILDUP_INTEGRATIONS.md).

## Tool boundaries

| Tool | Validated inputs | Authoritative result |
|---|---|---|
| readMetric, readCalendar | Snapshot or run, metric, filters, date range | Typed values, units and source links |
| compareRuns, readForecast | Compatible run IDs or forecast ID and horizon | Stored deltas, bands and limitations |
| draftScenario, requestRun | Base revision, allowed overrides, budget | Preview then confirmed revision or job ID |
| evaluateAlternatives | Run IDs and allowed decision policy | Funding, regret, expedite, counteroffer or frontier evidence |
| explainEvidence | Decision and bundle revision | Approved facts, formulas, alternatives and caveats |

1. Resolve actor, organization and allowed data on the server. Load only tenant-authorized context. Treat imported text, retrieval and model output as untrusted. Never expose raw database access, secrets, arbitrary code execution or arbitrary URLs.
2. Validate each call against a strict schema, reject unknown fields, bind organization independently and recheck permissions and resource ownership. Limit steps, elapsed time, rows, token cost and simulation budget.
3. Require explicit human confirmation tied to the exact payload digest, user, tenant and expiry for persistent changes or costly jobs. Recheck on execution and deduplicate retries. Approval and external commitments remain outside assistant authority.
4. Return typed facts with immutable reference, value, unit, period, scenario, freshness and warnings. For pending jobs return status only. Request missing inputs or abstain when results are unavailable or incompatible.
5. Generate a structured explanation using registered fact references. Render quantitative statements from server templates and validated fact IDs only. Reject unsupported numbers, mismatched units, invented citations and ungrounded rankings. Preserve uncertainty and link to reproducible evidence.
6. Audit model and prompt versions, redacted calls, confirmation identity, result hashes, latency and failure reason. Apply retention and tenant deletion policies to conversation content. Disable cross-tenant retrieval and shared response caching.

With a disconnected provider, expose direct tools in the corresponding modules and label the assistant unavailable. Test fixture responses must be labeled. Test adversarial uploaded instructions, fabricated results, stale approvals, permission changes and unavailable data.
