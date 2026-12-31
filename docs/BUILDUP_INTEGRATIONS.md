# Adapter contracts

No external service is configured or verified. Named capabilities are architectural candidates. The provider inventory must be reconciled with the official specification.

| Port | Operations | Verification before connected status |
|---|---|---|
| Identity | Sign in, validate identity, end session | Test issuer, audience, session expiry and revoked access |
| Business input | Manual entry, file import, provider-specific incremental read | Reconcile source counts, versions, totals and corrections |
| Market or rate data | Read dated values by series and cutoff | Check units, timestamp, missing values and original source |
| Model provider | Structured inference with tool schemas | Verify redaction, schema handling, timeouts and provider policy |
| Artifact storage | Write immutable object, authorized read, verify digest | Tenant denial, checksum and restore tests |
| Report delivery | Generate scoped export and authorize download | Verify filtering, expiry, escaping and audit trail |

## Connection states

- **Disconnected** is the default when configuration or authorization is absent. No live call or silent fallback.
- **Demo** reads explicitly labeled isolated fixtures. Carry the mode into snapshots, dashboards, recommendations, exports and assistant answers. Reject mixed live and demo inputs.
- **Connected** requires a successful authenticated contract check for that tenant and environment. Record verification time, scopes and last successful sync.
- **Degraded** indicates stale data, revoked access, rate limiting or partial failure. Show the last valid cutoff and block freshness-sensitive operations.

## Import path

**Implemented business input:** Modeling shows manual CSV/XLSX imports and the latest committed tenant batch timestamp, not upstream source freshness. External business feeds remain disconnected: no credentials, provider catalog, scheduled sync, or cursor is implied. File demo mode inspects a user-supplied file only; it cannot publish records. Manual import supports corrected previews and explicit retries, and replaying a committed file does not advance freshness. The external connector lifecycle below is a design contract, not a claim of live integration.

Resolve tenant connection and least-privilege secret reference server-side. Allowlist destinations, verify webhook signatures and replay windows where applicable. Bound file sizes, types and row counts. Store source digest, adapter and mapping versions, cursor and receipt time. Normalize dates, currency, identifiers and units. Validate shape, references, duplicate events, balanced entries and business constraints. Quarantine errors with row and field diagnostics. Publish only validated batches transactionally. Advance cursors after durable acceptance. Replays deduplicate by tenant, connection, external identity and source version. Flag conflicting payloads for review.

Use bounded timeouts, backoff with jitter and retry limits for transient failures. Honor rate limits. Quarantine persistent failures and record redacted diagnostics. Disable outbound business writes by default. Keep provider credentials outside source control and browser bundles.

## Assistant intent planner

Set `ASSISTANT_MODEL` and `ASSISTANT_API_KEY` on the server. `ASSISTANT_BASE_URL` defaults to `http://127.0.0.1:11434/v1`; the endpoint must implement OpenAI chat completions with function calling and token usage. Only loopback is allowed unless `ASSISTANT_ALLOW_REMOTE=true` **and** the base URL is `https://api.openai.com/v1`. Redirects are disabled. The timeout (`ASSISTANT_TIMEOUT_MS`, default 8000, range 100–30000) covers both attempts. The adapter retries one explicit 429/503 only when there is no `Retry-After`; it never retries ambiguous network failures, malformed responses or timeouts. Configuration is not proof of connectivity.

Even on loopback, the payload contains only application-owned tool labels, a static guide and an opaque binding. It does not include the question, prior turns, records, names, amounts, dates or identifiers. The provider may choose a candidate or ask for clarification. Tool arguments must be exactly `{"binding":"request"}`; the server resolves the binding against the current request and validates its business arguments locally. English and Persian requests use constrained local parsing, not general-purpose translation or unrestricted chat.

- “How profitable were we last month in euros?” selects operating profit. “Cash flow last week in USD” selects journal cash flow. Relative periods use UTC and Monday-start weeks; supported periods are today, yesterday, this/last week, month, quarter or year. Explicit dates use `YYYY-MM-DD`. Currency can be an uppercase ISO code; a bare dollar sign is ambiguous.
- Forecast, risk, calendar, comparison and decision history can use exact UUIDs. Comparison takes baseline then candidate. On a clarification, server-question text supplies no business arguments; a user reply may supply an omitted identifier.
- “Raise the price to 8” and “What if revision UUID set price to 8” describe **absolute**, all-period changes. Relative percentages, conditional changes and complex worksheets are not inferred. Supply a strict JSON public intent for multiple overrides, exact account/unit filters, decision specifications or economic worksheets. Confirmations cannot be submitted as planner inputs. Use the corresponding module directly if the request cannot be expressed unambiguously.
- Persian examples: `درآمد از ۱۴۰۴/۰۱/۰۱ تا ۱۴۰۴/۰۱/۳۱ به تومان` or `یک سناریو بساز: قیمت را به ۸ دلار برسان برای نسخه UUID`. Persian and Arabic digits are normalized locally. Persian relative days/months use Tehran time and the Solar Hijri calendar. Explicit dates accept numeric Solar Hijri years 1200–1600 or Gregorian reporting dates. Missing periods, currencies or cash accounts require clarification. Toman means ten IRR, not an exchange rate; the recorded IRR amount is retained. Supplier negotiation opens the existing structured economics worksheet rather than inferring contract terms.

### Verify a live model in a development workspace

1. Configure the private server environment (or ignored `.env.local`) with `ASSISTANT_MODEL=<tool-capable-model-id>`, `ASSISTANT_API_KEY=<private-provider-key>` and `ASSISTANT_BASE_URL=<approved-base-url>` as described above. For OpenAI explicitly set `ASSISTANT_ALLOW_REMOTE=true`; keep it false for loopback. Do not set `NEXT_PUBLIC_` versions. IDE authentication is unrelated.
2. Restart with `npm.cmd run dev`. Sign in to `/assistant`, send `Show my saved decisions`, and inspect **Validated plan** for `tool: history`, model and token usage, followed by **Saved decision revisions** (possibly empty). Configuration or an HTTP 200 without those events is not a successful verification. A real service is required; the embedded browser fixture is not a live model.
3. To test provider-side streaming, set `ASSISTANT_STREAM=true`, restart and repeat. The endpoint must support `stream_options.include_usage`, SSE chat tool deltas and `[DONE]`. Both modes validate the complete call before executing anything. The browser displays only validated application evidence, never raw token streams. Do not log HTTP bodies or authorization headers when diagnosing a failure.
