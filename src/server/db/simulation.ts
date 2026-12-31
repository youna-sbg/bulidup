import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { membership, organization } from "./schema";
import type { RecordView } from "../../modules/model/domain/catalog";
import type { Plan, Result } from "../../modules/sim/domain/v1/types";

const instant = () => timestamp({ withTimezone: true });
const header = () => ({
  org: uuid().notNull().references(()=>organization.id),
  id: uuid().notNull().defaultRandom(),
  actor: text().notNull(),
  created: instant().notNull().defaultNow(),
});
function identity(t:{org:AnyPgColumn;id:AnyPgColumn;actor:AnyPgColumn}) {
  return [
    primaryKey({columns:[t.org,t.id]}),
    foreignKey({columns:[t.org,t.actor],foreignColumns:[membership.orgId,membership.userId]}),
  ];
}

export const snapshot = pgTable("sim_snapshot",{
  ...header(), digest:text().notNull(), facts:jsonb().$type<RecordView[]>().notNull(),
},t=>[...identity(t)]).enableRLS();

export const scenario = pgTable("sim_scenario",{
  ...header(), archived:instant(), head:integer().notNull().default(1),
},t=>[...identity(t),check("valid_head",sql`${t.head} > 0`)]).enableRLS();

export const revision = pgTable("sim_revision",{
  ...header(), scenario:uuid().notNull(), number:integer().notNull(),
  snapshot:uuid().notNull(), baseline:uuid(), parent:uuid(), operation:text().notNull(),
  plan:jsonb().$type<Plan>().notNull(),
},t=>[
  ...identity(t),unique().on(t.org,t.scenario,t.number),
  foreignKey({columns:[t.org,t.scenario],foreignColumns:[scenario.org,scenario.id]}),
  foreignKey({columns:[t.org,t.snapshot],foreignColumns:[snapshot.org,snapshot.id]}),
  foreignKey({columns:[t.org,t.parent],foreignColumns:[t.org,t.id]}),
  foreignKey({columns:[t.org,t.baseline],foreignColumns:[t.org,t.id]}),
  check("valid_revision",sql`${t.number} > 0`),
]).enableRLS();

export const run = pgTable("sim_run",{
  ...header(), revision:uuid().notNull(), replay:uuid(), engine:text().notNull(), runtime:text().notNull(),
  digest:text().notNull(), status:text().notNull().default("queued"),
  started:instant(), finished:instant(), lease:uuid(), expires:instant(), progress:integer().notNull().default(0),
  error:text(), result:jsonb().$type<Result>(),
},t=>[
  ...identity(t),index().on(t.org,t.created),
  foreignKey({columns:[t.org,t.revision],foreignColumns:[revision.org,revision.id]}),
  foreignKey({columns:[t.org,t.replay],foreignColumns:[t.org,t.id]}),
  uniqueIndex("one_live_run").on(t.org,t.revision).where(sql`${t.status} in ('queued','running')`),
  check("progress_range",sql`${t.progress} between 0 and 100`),
  check("run_state",sql`${t.status} in ('queued','running','cancelled','failed','complete','incomplete')`),
  check("run_output",sql`(${t.status} in ('complete','incomplete')) = (${t.result} is not null)`),
]).enableRLS();
