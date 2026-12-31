# Approval and implementation sequence

Phase 0 is documentation only. The owner confirmed a new project in E:\bulidup. Foundation approval starts Phase 1. The full competition file is due separately. Integrate it on receipt before claiming full scope coverage or finalizing domain acceptance criteria. No phase authorizes a commit, push or deployment.

## Phase 1 · Initialize the workspace

1. **First task after approval.** Recheck E:\bulidup, inventory hidden entries, record SHA-256 hashes of docs and confirm there is no enclosing worktree. Run `git init -b main` there and verify that `git rev-parse --show-toplevel` resolves to that directory. Leave the index empty.
2. Select an exact compatible stable create-next-app version and verify its available flags. Scaffold in a fresh temporary directory named last-piece to avoid conflicts with docs and prevent automatic Git commits. Proposed command template with VERSION replaced by the selected release

   `npx.cmd create-next-app@VERSION last-piece --typescript --app --src-dir --eslint --use-npm --no-tailwind --disable-git --skip-install --yes`

   Inspect output including hidden files. Copy only new project files into the root, excluding Git metadata, build output and dependencies. Stop on collisions and merge deliberately. Keep one package.json named last-piece. Use CSS Modules and global design tokens. No Vite or second frontend.
3. Pin toolchain and dependencies, install with npm, retain package-lock.json and verify npm ci. Enable strict TypeScript and the @/* alias into src/. Review ignore rules for local secrets, generated files, test output and provider artifacts. Include a placeholder-only .env.example.
4. Replace starter content with the shared LAST PIECE layout and five navigable module entry pages clearly labeled as pending implementation. Add a minimal health Route Handler without sensitive details. Set up ESLint, tsc --noEmit, Jest, Playwright and production build checks. Add local setup instructions.
5. Verify the root Git path, unborn main branch, unchanged document hashes, clean dependency installation, type checks, lint, unit tests, production build and browser smoke navigation. Record results. No domain feature earns credit for navigation alone.

## Subsequent phases

| Phase | Requires | Ordered work and exit gate |
|---|---|---|
| 2 · Platform | 1 | PostgreSQL migrations → membership and OIDC → role policy and row isolation → audit, idempotency, job leases and worker. Cross-tenant negative tests pass |
| 3 · Business Modeling | 2 | Shared units and calendar → parties, items, workforce, inventory → projects, orders, contracts → ledger, obligations, financing → import validation, lineage and snapshots. Reconcile a complete fixture |
| 4 · Simulation Engine | 3 | Version scenarios → freeze manifests → event execution → baseline comparisons, commitment calendar and funding alternatives. Replay and write isolation pass |
| 5 · Business Intelligence | 3, 4 | Metric catalog → dashboards and reports → as-of forecasts → actuals matching and scoring. Verify no future leakage |
| 6 · Uncertainty and risk | 4, 5 | Seeded trials → sensitivity → risk estimates and world comparisons → regret. Validate against analytic fixtures |
| 7 · Decision analysis | 6 | Feasibility constraints → expedite and counteroffer → Pareto search → evidence, approval and outcome links. Compare with exhaustive small cases |
| 8 · AI Decision Assistant | 2–7 | Register authorized tools → grounded rendering → confirmation and abstention → adversarial tests. Verify every numerical claim |
| 9 · Integration and release readiness | 2–8 | Verify each required provider against its contract, exercise all five modules together, restore backups, measure performance and reconcile every official ID to tests. Record remaining blockers |

Introduce adapter interfaces in Phase 2 and implement each adapter alongside its consuming module. Provider verification may proceed as soon as access exists. Iterate phases when new official requirements arrive. See [traceability](BUILDUP_FEATURE_TRACEABILITY.md) and [test gates](BUILDUP_TEST_STRATEGY.md).
