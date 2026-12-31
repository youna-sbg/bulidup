# Proposed PostgreSQL foundation

## Keys and integrity

Global identity tables are organization(id, timezone, base_currency) and app_user(id, issuer, subject), unique on (issuer, subject). Membership(org_id, user_id, state) joins them with a composite primary key. Membership_role and permission_grant reference that pair. Preserve deactivated identities for audit.

Every tenant table below has org_id and a local identifier, normally UUID, with primary key (org_id, id). Every tenant reference includes org_id, even for join tables, parent revisions and job inputs. Use unique composite references to enforce matching parent identity and version. Force row-level security with USING and WITH CHECK tied to transaction-local verified organization and membership or scoped service grant. Missing context denies access. Use non-owner runtime roles without BYPASSRLS. Keep migrations separate. Test connection reuse after rollback.

## Canonical business facts

Use entity(id, kind) for stable business identity and entity_revision(id, entity_id, sequence, recorded_at, effective_from, effective_to, source_id, supersedes_id, tombstone) for history. Enforce unique (org_id, entity_id, sequence), same-entity predecessor, ordered half-open effective intervals and serialized revision allocation. Typed detail rows share the revision key. Enforce kind with composite discriminator references and validate required detail at publication. Resolve stable references through snapshot membership. Changes and cancellations append revisions. Preserve the history known at each cutoff.

| Typed detail or relation | Grain and relationship | Key rules |
|---|---|---|
| item, item_role, recipe_line | One SKU with product, service or material roles, output to input quantities | Unique tenant SKU, positive conversion ratios, reject cyclic recipes and stocked services |
| party, party_role | One counterparty with customer and/or supplier roles | Unique source identity per connection, allow both roles |
| employee, resource, assignment, capacity_slot | Employee or machine assigned to resource calendar | Employment independent of login, no overlapping supply slots per resource, nonnegative hours |
| location, stock_movement, reservation | Signed quantity per item, site and event, reservations link order lines | Unique event identity, paired transfers, derive on-hand and available balances |
| project, contract, business_order, order_line | Project groups work, contract links party and terms, order links optional project and contract, lines link items | Purchase or sale direction, positive units, unique line number per order |
| account, journal_entry, posting | One transaction with two or more account postings | Balance per currency at commit, reverse posted entries by compensating entry |
| obligation, settlement | One dated cash leg with direction, amount, party and source, many-to-many allocation to actual postings | Receivable and payable are directional views of recognized obligations. Lock during allocation and cap by open amounts and payment size |
| financing, installment | Facility terms and ordered due dates, installment components reference obligations | Separate principal, interest and fees, reconcile draws and principal, unique facility and sequence |
| commitment_source | Links a future obligation to a contract, order, project or installment using typed references | Exactly one originating leg per obligation, stable key survives conversion from planned to recognized |

Commitment calendar is a view over open obligations. A planned receipt becoming a receivable keeps its identity. Settled cash comes from postings only. Self-funded and borrowed scenario alternatives remain run events. Use decimal quantities and money with currency and unit codes, explicit rounding at posting, UTC instants and organization-local due dates. Require dated exchange-rate revisions for conversions. Reject missing rates and invalid units.

## History and derived records

| Tables | Links and invariants |
|---|---|
| connection, import_batch, source_record, field_lineage | Batch pins adapter version and artifact digest. Source row identifies external key, version and row locator. Lineage joins revision and field to one or more rows and transformation versions, including manual edits |
| snapshot, snapshot_member | Snapshot pins cutoff, horizon of included facts, schema, manifest digest and publication time. Membership maps entity and effective interval to one exact revision. Exclude overlapping intervals per entity in a snapshot. Validate full reference closure before sealing |
| scenario, scenario_revision, override | One scenario has numbered revisions with parent, snapshot, author and typed changes. Unique target and field per effective interval. Rebase creates a new revision with conflicts reviewed |
| run, run_input, run_event, run_metric, optimization_candidate | Run pins scenario revision, input manifest and engine fingerprint. Events ordered by trial and ordinal. Metrics keyed by trial, metric, dimension and period. Candidates link to validation runs |
| metric_definition, forecast, forecast_point, risk | Version metric formula and grain. Forecast pins training snapshot, cutoff, model and parameters. Points hold target period, dimensions, quantile and value. Risk links run or forecast to event definition, probability and impact |
| decision, alternative, recommendation, evidence, approval | Alternatives link runs. Recommendations rank alternatives under a policy version. Evidence freezes input, output and method references. Approval signs a specific bundle digest and choice |
| actual_outcome, evaluation | Outcome references actual snapshot, metric version, dimensions, period and optional executed decision. Evaluation joins frozen forecast point or run metric to outcome with scoring version. Require exactly one prediction source |
| job, outbox, audit_event, report, tool_call | Correlate actor, command, status, timestamps, authorized artifact references and redacted change digests. Audit is append-only with restricted readers |

## Indexes and lifecycle

### Implemented operational scope (migration 0006)

New file-based revisions record the artifact digest, parser version, sheet/CSV record and column locator, parsed value, transformation version and normalized value. Manual changes record actor and input; unchanged fields point to the preceding revision. Legacy revisions retain their original evidence without invented transforms. The system does not archive source file bytes or claim cell-level evidence for disconnected external systems.

Transfer events store both sites on one row so the quantity cannot be posted to only one side. Inventory reconciliation uses the latest closing count through the selected date, subsequent movements, and active order-line reservations. Without a closing count only net movement and reservations are known. A resource's dated supply slot distinguishes zero supply from no schedule. Recipes link positive input quantities per output unit and reject cycles within a basis; they do not automatically consume materials. Reservations are informational, not promises of stock availability.

Order lines link items to orders and assigned or supplied line numbers. Orders may link a contract (party and recorded terms) and project. Old free-text project labels and unnumbered legacy lines are retained, not converted to project identities or invented line numbers. Party source identity is optional and unique within its supplied connection and organization; it does not imply a live connection. Posted journals use a single positive amount, currency, debit and credit account. Compensation creates a new, opposite entry linked to its original; the original cannot be edited or reversed twice. Split postings and automatic settlement reversal are not supported.

Prefix indexes with org_id. Index all child foreign keys, revision lookup (entity_id, recorded_at DESC), open obligations (due_date, direction) partial on open state, stock (item, location, occurred_at), snapshot membership (snapshot_id, entity_id), runs (scenario_revision_id, created_at), forecast points and outcomes (metric_version, dimensions_key, period), audit (occurred_at, id) and queued jobs (available_at, id). Enforce unique import source version, command idempotency per actor and operation, result publication per run and evaluation per prediction, outcome and method. Validate plans on realistic cardinalities before partitioning.

Restrict deletion of referenced records. Seal manifests, revisions, evidence and outputs with denied updates and deletes. Separate mutable processing status from immutable payloads. Validate publication in a consistent transaction, then atomically expose the sealed pointer. Recompute derived views from pinned inputs. A correction produces a new snapshot and evaluation without changing prior evidence.
