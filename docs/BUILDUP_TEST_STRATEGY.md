# Verification strategy

Proposed checks for the [roadmap](BUILDUP_IMPLEMENTATION_ROADMAP.md). No application tests exist or have run. Every test should include its traceability ID. Record revision, command, fixture digest, environment and result for each passing gate.

| Layer | Harness | Required evidence |
|---|---|---|
| Foundation | npm ci, ESLint, TypeScript, Jest, Next production build and Playwright | Reproducible installation, module boundaries, shared navigation, keyboard access, responsive views and health response |
| Database | Disposable PostgreSQL with real migrations and production-equivalent roles | Empty install, upgrade, restore, composite key rejection, forced policies, immutable history, balanced journals and concurrent settlement |
| API and worker | Route and service integration tests with isolated tenants | Denied direct IDs, scoped search and exports, role revocation, expired leases, duplicate submissions, cancellation and crash recovery |
| Calculations | Jest golden cases, generated input properties and independent small enumerations | Reconciliation, replay, thresholds, feasibility and ties from [model contracts](BUILDUP_SIMULATION_MODELS.md) |
| BI | Time-split fixtures with known outcomes | No post-cutoff inputs, consistent dimensions, baseline comparison, calibrated intervals, restatements and score recomputation |
| AI | Scripted provider and separately gated live evaluation | Trace all numerical claims, reject injection and unauthorized tools, require confirmation, abstain on missing data |
| Adapters | Contract fixtures plus authorized sandbox checks | Pagination, malformed input, idempotency, throttling, expired credentials and truthful connection status |
| Operations | Concurrent requests and worker loads, fault injection and recovery drills | Record p95 latency, queue age, throughput, memory, restore time and data loss against agreed targets |

## Reference journey

Create tenants A and B with overlapping local identifiers. Import a recipe, inventory, capacity, customer order, supplier bill, cash balance and loan terms for A. Correct a duplicate, publish a snapshot and fork cash-funded and financed cases. Run both twice. Verify identical normalized outputs and unchanged source rows. Compare calendar, forecast, risk, sensitivity, regret, expedite, counteroffer and frontier. Ask the assistant to cite the recommendation. Approve an exact evidence bundle, import later actuals and verify scores. Confirm B cannot discover any of A's records through routes, worker results, reports, caches or tools.

## Numerical gates

Use exact decimal expectations for posted cash. Fix seeds and record runtime settings for replay. For statistical checks predefine tolerances and sample sizes from known distributions before running tests. Include constant inputs, correlated shocks, missing data, leap dates, fractional units and infeasible plans. Compare small optimization results with brute force. Treat solver timeouts as incomplete. Verify recommendation changes when inputs change.

Run fast checks on each change and full database, browser and replay checks before phase acceptance. Keep live provider tests opt-in with isolated credentials. A skipped provider test cannot establish connectivity. Final acceptance requires the full official matrix and passing evidence for each mandatory behavior.
