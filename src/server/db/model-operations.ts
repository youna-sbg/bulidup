import { sql } from "drizzle-orm";
import { check,date,foreignKey,index,numeric,pgTable,text } from "drizzle-orm/pg-core";
import { base,constraints,modelItem,modelLine,modelLocation,modelVariant } from "./model";

const quantity = () => numeric({precision:24,scale:6}).notNull();
export const modelMovement = pgTable("model_movement", {
  ...base(), kind:text().notNull(), item:text().notNull(), variant:text(), origin:text(), destination:text(),
  occurred:date().notNull(), quantity:quantity(),
}, t=>[...constraints(t),
  foreignKey({columns:[t.org_id,t.item],foreignColumns:[modelItem.org_id,modelItem.code]}),
  foreignKey({columns:[t.org_id,t.variant],foreignColumns:[modelVariant.org_id,modelVariant.code]}),
  foreignKey({columns:[t.org_id,t.origin],foreignColumns:[modelLocation.org_id,modelLocation.code]}),
  foreignKey({columns:[t.org_id,t.destination],foreignColumns:[modelLocation.org_id,modelLocation.code]}),
  index().on(t.org_id,t.item,t.occurred),index().on(t.org_id,t.variant),index().on(t.org_id,t.origin),index().on(t.org_id,t.destination),
  check("positive_quantity",sql`${t.quantity} > 0`),
  check("movement_sites",sql`(${t.kind}='receipt' AND ${t.origin} IS NULL AND ${t.destination} IS NOT NULL) OR
    (${t.kind}='issue' AND ${t.destination} IS NULL AND ${t.origin} IS NOT NULL) OR
    (${t.kind}='transfer' AND ${t.origin} IS NOT NULL AND ${t.destination} IS NOT NULL AND ${t.origin}<>${t.destination})`),
]).enableRLS();
export const modelRecipe = pgTable("model_recipe", {
  ...base(), output:text().notNull(), input:text().notNull(), quantity:quantity(),
}, t=>[...constraints(t),
  foreignKey({columns:[t.org_id,t.input],foreignColumns:[modelItem.org_id,modelItem.code]}),
  foreignKey({columns:[t.org_id,t.output],foreignColumns:[modelItem.org_id,modelItem.code]}),
  index().on(t.org_id,t.input),index().on(t.org_id,t.output),
  check("recipe_inputs",sql`${t.input} <> ${t.output} AND ${t.quantity}>0`),
]).enableRLS();
export const modelReservation = pgTable("model_reservation", {
  ...base(), line_ref:text().notNull(), location:text().notNull(), starts:date().notNull(), ends:date(), quantity:quantity(),
}, t=>[...constraints(t),
  foreignKey({columns:[t.org_id,t.line_ref],foreignColumns:[modelLine.org_id,modelLine.code]}),
  foreignKey({columns:[t.org_id,t.location],foreignColumns:[modelLocation.org_id,modelLocation.code]}),
  index().on(t.org_id,t.line_ref),index().on(t.org_id,t.location),
  check("reservation_range",sql`${t.quantity}>0 AND ${t.ends}>=${t.starts}`),
]).enableRLS();
