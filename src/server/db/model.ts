import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { organization, membership } from "./schema";

const tenant = () => uuid("org_id").notNull().references(() => organization.id);
const instant = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const modelBatch = pgTable("model_batch", {
  org_id: tenant(), id: uuid().notNull(), kind: text().notNull(), file: text().notNull(),
  actor: text().notNull(), created: instant(), digest: text().notNull(), mapping: jsonb().notNull(),
  imported: integer().notNull(), errors: jsonb().notNull(),
}, t => [
  primaryKey({ columns: [t.org_id, t.id] }),
  unique().on(t.org_id, t.digest),
  foreignKey({ columns: [t.org_id, t.actor], foreignColumns: [membership.orgId, membership.userId] }),
]).enableRLS();

export const modelRevision = pgTable("model_revision", {
  org_id: tenant(), kind: text().notNull(), code: text().notNull(), version: integer().notNull(),
  actor: text().notNull(), action: text().notNull(), record: jsonb().notNull(), lineage: jsonb(), created: instant(),
}, t => [
  primaryKey({ columns: [t.org_id, t.kind, t.code, t.version] }),
  foreignKey({ columns: [t.org_id, t.actor], foreignColumns: [membership.orgId, membership.userId] }),
  index("model_history").on(t.org_id, t.created),
]).enableRLS();

export const base = () => ({
  org_id: tenant(), code: text().notNull(), name: text().notNull(), basis: text().notNull(),
  version: integer().notNull().default(1), status: text().notNull().default("active"),
  created: instant(), updated: instant(), batch: uuid(), source_row: integer(),
  unknown: text().array().notNull().default(sql`'{}'::text[]`),
});

export function constraints(t: Record<keyof ReturnType<typeof base>, AnyPgColumn>) {
  return [
    primaryKey({ columns: [t.org_id, t.code] }),
    foreignKey({ columns: [t.org_id, t.batch], foreignColumns: [modelBatch.org_id, modelBatch.id] }),
    index().on(t.org_id, t.status),
    check("record_identity", sql`${t.code} ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$' AND trim(${t.name}) <> '' AND ${t.version} > 0`),
    check("record_state", sql`${t.status} in ('active','archived') AND ${t.basis} in ('fact','assumption','forecast','calculated')`),
  ];
}

export const modelProfile = pgTable("model_profile", {
  ...base(),
  industry: text().notNull(),
  country: text().notNull(),
  currency: text().notNull(),
  timezone: text().notNull(),
  fiscal_month: integer().notNull(),
  operating_days: text(),
  website: text(),
}, t => [
  ...constraints(t),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("fiscal_month_valid", sql`${t.fiscal_month} between 1 and 12`),
  unique().on(t.org_id),
]).enableRLS();

export const modelBranch = pgTable("model_branch", {
  ...base(),
  address: text().notNull(),
  country: text().notNull(),
  timezone: text(),
}, t => [
  ...constraints(t),
]).enableRLS();

export const modelUnit = pgTable("model_unit", {
  ...base(),
  branch: text().notNull(),
  department: text(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.branch], foreignColumns: [modelBranch.org_id, modelBranch.code] }),
  index().on(t.org_id, t.branch),
]).enableRLS();

export const modelPeriod = pgTable("model_period", {
  ...base(),
  starts: date().notNull(),
  ends: date().notNull(),
  state: text().notNull(),
}, t => [
  ...constraints(t),
  check("state_valid", sql`${t.state} in ('open','closed')`),
  check("ends_range", sql`${t.ends} >= ${t.starts}`),
]).enableRLS();

export const modelCategory = pgTable("model_category", {
  ...base(),
  description: text(),
}, t => [
  ...constraints(t),
]).enableRLS();

export const modelItem = pgTable("model_item", {
  ...base(),
  kind: text().notNull(),
  category: text(),
  unit_of_measure: text().notNull(),
  unit_cost: numeric({ precision: 24, scale: 6 }),
  currency: text(),
}, t => [
  ...constraints(t),
  check("kind_valid", sql`${t.kind} in ('product','service','material')`),
  foreignKey({ columns: [t.org_id, t.category], foreignColumns: [modelCategory.org_id, modelCategory.code] }),
  index().on(t.org_id, t.category),
  check("unit_cost_valid", sql`${t.unit_cost} >= 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
]).enableRLS();

export const modelVariant = pgTable("model_variant", {
  ...base(),
  item: text().notNull(),
  attributes: text().notNull(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.item], foreignColumns: [modelItem.org_id, modelItem.code] }),
  index().on(t.org_id, t.item),
]).enableRLS();

export const modelPrice = pgTable("model_price", {
  ...base(),
  item: text().notNull(),
  variant: text(),
  amount: numeric({ precision: 24, scale: 6 }).notNull(),
  currency: text().notNull(),
  starts: date().notNull(),
  ends: date(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.item], foreignColumns: [modelItem.org_id, modelItem.code] }),
  index().on(t.org_id, t.item),
  foreignKey({ columns: [t.org_id, t.variant], foreignColumns: [modelVariant.org_id, modelVariant.code] }),
  index().on(t.org_id, t.variant),
  check("amount_valid", sql`${t.amount} >= 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("ends_range", sql`${t.ends} >= ${t.starts}`),
]).enableRLS();

export const modelParty = pgTable("model_party", {
  ...base(),
  source_connection: text(), external_id: text(),
  kind: text().notNull(),
  email: text(),
  phone: text(),
  payment_days: integer(),
  address: text(),
}, t => [
  ...constraints(t),
  check("kind_valid", sql`${t.kind} in ('customer','supplier','both')`),
  check("source_pair", sql`(${t.external_id} IS NULL) = (${t.source_connection} IS NULL)`),
  unique("model_party_source_identity").on(t.org_id,t.source_connection,t.external_id),
  check("payment_days_valid", sql`${t.payment_days} between 0 and 36500`),
]).enableRLS();

export const modelEmployee = pgTable("model_employee", {
  ...base(),
  business_unit: text(),
  job_title: text().notNull(),
  hire_date: date().notNull(),
  end_date: date(),
  hourly_cost: numeric({ precision: 24, scale: 6 }),
  currency: text(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.business_unit], foreignColumns: [modelUnit.org_id, modelUnit.code] }),
  index().on(t.org_id, t.business_unit),
  check("hourly_cost_valid", sql`${t.hourly_cost} >= 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("end_date_range", sql`${t.end_date} >= ${t.hire_date}`),
]).enableRLS();

export const modelLocation = pgTable("model_location", {
  ...base(),
  branch: text(),
  address: text(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.branch], foreignColumns: [modelBranch.org_id, modelBranch.code] }),
  index().on(t.org_id, t.branch),
]).enableRLS();

export const modelStock = pgTable("model_stock", {
  ...base(),
  location: text().notNull(),
  item: text().notNull(),
  variant: text(),
  as_of: date().notNull(),
  quantity: numeric({ precision: 24, scale: 6 }).notNull(),
  reorder_level: numeric({ precision: 24, scale: 6 }),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.location], foreignColumns: [modelLocation.org_id, modelLocation.code] }),
  index().on(t.org_id, t.location),
  foreignKey({ columns: [t.org_id, t.item], foreignColumns: [modelItem.org_id, modelItem.code] }),
  index().on(t.org_id, t.item),
  foreignKey({ columns: [t.org_id, t.variant], foreignColumns: [modelVariant.org_id, modelVariant.code] }),
  index().on(t.org_id, t.variant),
  check("quantity_valid", sql`${t.quantity} >= 0`),
  check("reorder_level_valid", sql`${t.reorder_level} >= 0`),
]).enableRLS();

export const modelResource = pgTable("model_resource", {
  ...base(),
  kind: text().notNull(),
  business_unit: text(),
  employee: text(),
  capacity_unit: text().notNull(),
}, t => [
  ...constraints(t),
  check("kind_valid", sql`${t.kind} in ('labor','machine','facility')`),
  foreignKey({ columns: [t.org_id, t.business_unit], foreignColumns: [modelUnit.org_id, modelUnit.code] }),
  index().on(t.org_id, t.business_unit),
  foreignKey({ columns: [t.org_id, t.employee], foreignColumns: [modelEmployee.org_id, modelEmployee.code] }),
  index().on(t.org_id, t.employee),
]).enableRLS();

export const modelCapacity = pgTable("model_capacity", {
  ...base(),
  resource: text().notNull(),
  starts: date().notNull(),
  ends: date().notNull(),
  available: numeric({ precision: 24, scale: 6 }).notNull(),
  reserved: numeric({ precision: 24, scale: 6 }),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.resource], foreignColumns: [modelResource.org_id, modelResource.code] }),
  index().on(t.org_id, t.resource),
  check("available_valid", sql`${t.available} >= 0`),
  check("reserved_valid", sql`${t.reserved} >= 0`),
  check("ends_range", sql`${t.ends} >= ${t.starts}`),
  check("available_range", sql`${t.available} >= ${t.reserved}`),
]).enableRLS();

export const modelProject = pgTable("model_project", { ...base(), description:text() }, constraints).enableRLS();
export const modelContract = pgTable("model_contract", { ...base(), party:text().notNull(), terms:text().notNull() }, t=>[
  ...constraints(t), foreignKey({ columns:[t.org_id,t.party],foreignColumns:[modelParty.org_id,modelParty.code] }),
  index().on(t.org_id,t.party),
]).enableRLS();

export const modelOrder = pgTable("model_order", {
  ...base(),
  direction: text().notNull(),
  party: text().notNull(),
  ordered: date().notNull(),
  delivery: date(),
  currency: text().notNull(),
  state: text().notNull(),
  project: text(),
  project_ref: text(), contract_ref: text(),
}, t => [
  ...constraints(t),
  foreignKey({columns:[t.org_id,t.project_ref],foreignColumns:[modelProject.org_id,modelProject.code]}),
  foreignKey({columns:[t.org_id,t.contract_ref],foreignColumns:[modelContract.org_id,modelContract.code]}),
  index().on(t.org_id,t.project_ref), index().on(t.org_id,t.contract_ref),
  check("direction_valid", sql`${t.direction} in ('sale','purchase')`),
  foreignKey({ columns: [t.org_id, t.party], foreignColumns: [modelParty.org_id, modelParty.code] }),
  index().on(t.org_id, t.party),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("state_valid", sql`${t.state} in ('draft','confirmed','fulfilled','cancelled')`),
  check("delivery_range", sql`${t.delivery} >= ${t.ordered}`),
]).enableRLS();

export const modelLine = pgTable("model_line", {
  ...base(),
  line_number: integer(),
  order_ref: text().notNull(),
  item: text().notNull(),
  variant: text(),
  quantity: numeric({ precision: 24, scale: 6 }).notNull(),
  unit_price: numeric({ precision: 24, scale: 6 }).notNull(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.order_ref], foreignColumns: [modelOrder.org_id, modelOrder.code] }),
  index().on(t.org_id, t.order_ref),
  foreignKey({ columns: [t.org_id, t.item], foreignColumns: [modelItem.org_id, modelItem.code] }),
  index().on(t.org_id, t.item),
  foreignKey({ columns: [t.org_id, t.variant], foreignColumns: [modelVariant.org_id, modelVariant.code] }),
  index().on(t.org_id, t.variant),
  check("quantity_valid", sql`${t.quantity} > 0`),
  check("unit_price_valid", sql`${t.unit_price} >= 0`),
  check("line_number_valid", sql`${t.line_number} > 0`),
  unique().on(t.org_id,t.order_ref,t.line_number),
]).enableRLS();

export const modelInvoice = pgTable("model_invoice", {
  ...base(),
  direction: text().notNull(),
  party: text().notNull(),
  order_ref: text(),
  issued: date().notNull(),
  due: date().notNull(),
  amount: numeric({ precision: 24, scale: 6 }).notNull(),
  currency: text().notNull(),
  period: text(),
  state: text().notNull(),
}, t => [
  ...constraints(t),
  check("direction_valid", sql`${t.direction} in ('sale','purchase')`),
  foreignKey({ columns: [t.org_id, t.party], foreignColumns: [modelParty.org_id, modelParty.code] }),
  index().on(t.org_id, t.party),
  foreignKey({ columns: [t.org_id, t.order_ref], foreignColumns: [modelOrder.org_id, modelOrder.code] }),
  index().on(t.org_id, t.order_ref),
  check("amount_valid", sql`${t.amount} > 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  foreignKey({ columns: [t.org_id, t.period], foreignColumns: [modelPeriod.org_id, modelPeriod.code] }),
  index().on(t.org_id, t.period),
  check("state_valid", sql`${t.state} in ('draft','issued','void')`),
  check("due_range", sql`${t.due} >= ${t.issued}`),
]).enableRLS();

export const modelPayment = pgTable("model_payment", {
  ...base(),
  invoice: text().notNull(),
  paid: date().notNull(),
  amount: numeric({ precision: 24, scale: 6 }).notNull(),
  currency: text().notNull(),
  reference: text(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.invoice], foreignColumns: [modelInvoice.org_id, modelInvoice.code] }),
  index().on(t.org_id, t.invoice),
  check("amount_valid", sql`${t.amount} > 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
]).enableRLS();

export const modelExpense = pgTable("model_expense", {
  ...base(),
  kind: text().notNull(),
  incurred: date().notNull(),
  amount: numeric({ precision: 24, scale: 6 }).notNull(),
  currency: text().notNull(),
  invoice: text(),
  item: text(),
  business_unit: text(),
  period: text(),
}, t => [
  ...constraints(t),
  check("kind_valid", sql`${t.kind} in ('fixed','variable','direct','indirect')`),
  check("amount_valid", sql`${t.amount} >= 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  foreignKey({ columns: [t.org_id, t.invoice], foreignColumns: [modelInvoice.org_id, modelInvoice.code] }),
  index().on(t.org_id, t.invoice),
  foreignKey({ columns: [t.org_id, t.item], foreignColumns: [modelItem.org_id, modelItem.code] }),
  index().on(t.org_id, t.item),
  foreignKey({ columns: [t.org_id, t.business_unit], foreignColumns: [modelUnit.org_id, modelUnit.code] }),
  index().on(t.org_id, t.business_unit),
  foreignKey({ columns: [t.org_id, t.period], foreignColumns: [modelPeriod.org_id, modelPeriod.code] }),
  index().on(t.org_id, t.period),
]).enableRLS();

export const modelAccount = pgTable("model_account", {
  ...base(),
  kind: text().notNull(),
  currency: text().notNull(),
}, t => [
  ...constraints(t),
  check("kind_valid", sql`${t.kind} in ('asset','liability','equity','revenue','expense')`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
]).enableRLS();

export const modelEntry = pgTable("model_entry", {
  ...base(),
  reverses: text(),
  debit: text().notNull(),
  credit: text().notNull(),
  amount: numeric({ precision: 24, scale: 6 }).notNull(),
  currency: text().notNull(),
  posted: date().notNull(),
  period: text().notNull(),
  payment: text(),
  expense: text(),
}, t => [
  ...constraints(t),
  foreignKey({ columns: [t.org_id, t.debit], foreignColumns: [modelAccount.org_id, modelAccount.code] }),
  index().on(t.org_id, t.debit),
  foreignKey({ columns: [t.org_id, t.credit], foreignColumns: [modelAccount.org_id, modelAccount.code] }),
  index().on(t.org_id, t.credit),
  check("amount_valid", sql`${t.amount} > 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  foreignKey({ columns: [t.org_id, t.period], foreignColumns: [modelPeriod.org_id, modelPeriod.code] }),
  index().on(t.org_id, t.period),
  foreignKey({ columns: [t.org_id, t.payment], foreignColumns: [modelPayment.org_id, modelPayment.code] }),
  index().on(t.org_id, t.payment),
  foreignKey({ columns: [t.org_id, t.expense], foreignColumns: [modelExpense.org_id, modelExpense.code] }),
  index().on(t.org_id, t.expense),
  check("distinct_accounts", sql`${t.debit} <> ${t.credit}`),
  foreignKey({columns:[t.org_id,t.reverses],foreignColumns:[t.org_id,t.code]}),
  unique().on(t.org_id,t.reverses),
]).enableRLS();

export const modelCommitment = pgTable("model_commitment", {
  ...base(),
  direction: text().notNull(),
  party: text(),
  amount: numeric({ precision: 24, scale: 6 }).notNull(),
  currency: text().notNull(),
  frequency: text().notNull(),
  starts: date().notNull(),
  ends: date(),
}, t => [
  ...constraints(t),
  check("direction_valid", sql`${t.direction} in ('inflow','outflow')`),
  foreignKey({ columns: [t.org_id, t.party], foreignColumns: [modelParty.org_id, modelParty.code] }),
  index().on(t.org_id, t.party),
  check("amount_valid", sql`${t.amount} > 0`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("frequency_valid", sql`${t.frequency} in ('weekly','monthly','quarterly','yearly')`),
  check("ends_range", sql`${t.ends} >= ${t.starts}`),
]).enableRLS();

const financingAmount = () => numeric({ precision: 24, scale: 6 });
const allocations = () => ({ principal: financingAmount().notNull(), interest: financingAmount().notNull(), fee: financingAmount().notNull() });
function allocationCheck(t: Record<keyof ReturnType<typeof allocations>, AnyPgColumn>) {
  return check("allocation_valid", sql`${t.principal} >= 0 and ${t.interest} >= 0 and ${t.fee} >= 0 and ${t.principal} + ${t.interest} + ${t.fee} > 0`);
}

export const modelFacility = pgTable("model_facility", {
  ...base(), principal: financingAmount().notNull(), currency: text().notNull(), starts: date().notNull(), maturity: date().notNull(),
  rate_type: text().notNull(), annual_rate: financingAmount().notNull(), variable_terms: text(), frequency: text().notNull(),
  grace_end: date(), balloon: financingAmount(), state: text().notNull(), drawn: date(),
}, t => [
  ...constraints(t),
  check("principal_valid", sql`${t.principal} > 0 and ${t.balloon} between 0 and ${t.principal}`),
  check("currency_valid", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check("facility_dates", sql`${t.maturity} >= ${t.starts} and (${t.grace_end} is null or ${t.grace_end} between ${t.starts} and ${t.maturity}) and (${t.drawn} is null or ${t.drawn} between ${t.starts} and ${t.maturity})`),
  check("facility_rate", sql`${t.annual_rate} >= 0 and ((${t.rate_type} = 'fixed' and ${t.variable_terms} is null) or (${t.rate_type} = 'variable' and nullif(trim(${t.variable_terms}), '') is not null))`),
  check("frequency_valid", sql`${t.frequency} in ('weekly','monthly','quarterly','yearly','custom','once')`),
  check("facility_draw", sql`(${t.state} = 'planned' and ${t.drawn} is null) or (${t.state} in ('active','closed') and ${t.drawn} is not null and ${t.basis} = 'fact')`),
]).enableRLS();

export const modelInstallment = pgTable("model_installment", {
  ...base(), facility: text().notNull(), due: date().notNull(), ...allocations(),
}, t => [
  ...constraints(t), allocationCheck(t),
  foreignKey({ columns: [t.org_id, t.facility], foreignColumns: [modelFacility.org_id, modelFacility.code] }),
  index().on(t.org_id, t.facility),
]).enableRLS();

export const modelRepayment = pgTable("model_repayment", {
  ...base(), installment: text().notNull(), paid: date().notNull(), ...allocations(),
}, t => [
  ...constraints(t), allocationCheck(t), check("actual_repayment", sql`${t.basis} = 'fact'`),
  foreignKey({ columns: [t.org_id, t.installment], foreignColumns: [modelInstallment.org_id, modelInstallment.code] }),
  index().on(t.org_id, t.installment),
]).enableRLS();
