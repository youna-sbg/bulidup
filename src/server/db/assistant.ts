import { foreignKey, index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { membership } from "./schema";

export const assistantThread=pgTable("assistant_thread",{
  org:uuid().notNull(),actor:text().notNull(),id:uuid().notNull(),title:text().notNull(),created:timestamp({withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.org,t.actor,t.id]}),foreignKey({columns:[t.org,t.actor],foreignColumns:[membership.orgId,membership.userId]}),index().on(t.org,t.actor,t.created)]).enableRLS();

export const assistantEvent=pgTable("assistant_event",{
  org:uuid().notNull(),actor:text().notNull(),thread:uuid().notNull(),id:uuid().notNull(),kind:text().notNull(),title:text().notNull(),data:jsonb(),
  next:text(),proposal:jsonb(),created:timestamp({withTimezone:true}).notNull().defaultNow(),
},t=>[primaryKey({columns:[t.org,t.actor,t.thread,t.id]}),foreignKey({columns:[t.org,t.actor,t.thread],foreignColumns:[assistantThread.org,assistantThread.actor,assistantThread.id]}),index().on(t.org,t.actor,t.thread,t.created),index().on(t.org,t.actor,t.kind,t.created)]).enableRLS();
