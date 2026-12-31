import { sql } from "drizzle-orm";
import { check, foreignKey, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { membership } from "./schema";

export const exportAudit = pgTable("export_audit", {
  org: uuid().notNull(), id: uuid().notNull().defaultRandom(), actor: text().notNull(), kind: text().notNull(),
  inputs: jsonb().notNull(), outputDigest: text("output_digest").notNull(), created: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.org, t.id] }),
  foreignKey({ columns: [t.org, t.actor], foreignColumns: [membership.orgId, membership.userId] }),
  check("export_kind", sql`${t.kind} in ('actuals','forecast')`),
  check("export_digest", sql`${t.outputDigest} ~ '^[0-9a-f]{64}$'`),
]).enableRLS();
