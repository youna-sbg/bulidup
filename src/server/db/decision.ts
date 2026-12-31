import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { membership } from "./schema";
import { run } from "./simulation";
import type { DecisionEvidence } from "../../modules/decision/application/service";

export const decisionRevision = pgTable("decision_revision", {
  org: uuid().notNull(), id: uuid().notNull(), version: integer().notNull(), actor: text().notNull(),
  created: timestamp({ withTimezone: true }).notNull().defaultNow(), title: text().notNull(),
  evidence: jsonb().$type<DecisionEvidence>().notNull(), digest: text().notNull(),
}, t => [primaryKey({ columns: [t.org, t.id, t.version] }), index().on(t.org, t.created),
  foreignKey({ columns: [t.org, t.actor], foreignColumns: [membership.orgId, membership.userId] }),
  check("decision_positive_version", sql`${t.version} > 0`)]).enableRLS();

export const decisionSource = pgTable("decision_source", {
  org: uuid().notNull(), id: uuid().notNull(), version: integer().notNull(), run: uuid().notNull(),
}, t => [primaryKey({ columns: [t.org, t.id, t.version, t.run] }),
  foreignKey({ columns: [t.org, t.id, t.version], foreignColumns: [decisionRevision.org, decisionRevision.id, decisionRevision.version] }),
  foreignKey({ columns: [t.org, t.run], foreignColumns: [run.org, run.id] })]).enableRLS();
