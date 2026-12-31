import { sql } from "drizzle-orm";
import type { Transaction } from "@/server/auth/access";

// Capture the report's factual source population, not a claim that every row contributed to a metric.
const sources = ["profile", "account", "invoice", "payment", "order", "line", "expense", "entry", "item", "stock",
  "location", "unit", "employee", "resource", "capacity", "facility", "installment", "repayment"] as const;

export async function actualsInputVersions(tx: Transaction, org: string) {
  const { rows } = await tx.execute<{ kind: string; versions: [string, number][] }>(sql.join(sources.map(kind => sql`
    select ${kind}::text kind, jsonb_agg(jsonb_build_array(code,version) order by code) versions
    from ${sql.identifier("model_" + kind)} where org_id=${org} and status='active' and basis='fact' having count(*)>0`), sql` union all `));
  return Object.fromEntries(rows.map(r => [r.kind, r.versions]));
}
