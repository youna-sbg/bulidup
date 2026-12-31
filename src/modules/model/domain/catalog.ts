import { operationsCatalog } from "./operations-catalog";
import type { FieldSources } from "./lineage";

export type Field = { id: string; type: string; optional: boolean };
const field = (id: string, type: string, optional = false): Field => ({ id, type, optional });

export const catalog = [
  { key: "profile", title: "Business profile", group: "Company", fields: [
    field("industry", "text"),
    field("country", "text"),
    field("currency", "currency"),
    field("timezone", "zone"),
    field("fiscal_month", "month"),
    field("operating_days", "text", true),
    field("website", "text", true),
  ] },
  { key: "branch", title: "Branches", group: "Company", fields: [
    field("address", "text"),
    field("country", "text"),
    field("timezone", "zone", true),
  ] },
  { key: "unit", title: "Business units", group: "Company", fields: [
    field("branch", "@branch"),
    field("department", "text", true),
  ] },
  { key: "period", title: "Accounting periods", group: "Company", fields: [
    field("starts", "date"),
    field("ends", "date"),
    field("state", "open/closed"),
  ] },
  { key: "category", title: "Categories", group: "Catalog", fields: [
    field("description", "text", true),
  ] },
  { key: "item", title: "Products & services", group: "Catalog", fields: [
    field("kind", "product/service/material"),
    field("category", "@category", true),
    field("unit_of_measure", "text"),
    field("unit_cost", "money", true),
    field("currency", "currency", true),
  ] },
  { key: "variant", title: "Variants", group: "Catalog", fields: [
    field("item", "@item"),
    field("attributes", "text"),
  ] },
  { key: "price", title: "Pricing", group: "Catalog", fields: [
    field("item", "@item"),
    field("variant", "@variant", true),
    field("amount", "money"),
    field("currency", "currency"),
    field("starts", "date"),
    field("ends", "date", true),
  ] },
  { key: "party", title: "Customers & suppliers", group: "People", fields: [
    field("source_connection", "text", true),
    field("external_id", "text", true),
    field("kind", "customer/supplier/both"),
    field("email", "email", true),
    field("phone", "text", true),
    field("payment_days", "days", true),
    field("address", "text", true),
  ] },
  { key: "employee", title: "Employees", group: "People", fields: [
    field("business_unit", "@unit", true),
    field("job_title", "text"),
    field("hire_date", "date"),
    field("end_date", "date", true),
    field("hourly_cost", "money", true),
    field("currency", "currency", true),
  ] },
  { key: "location", title: "Inventory locations", group: "Operations", fields: [
    field("branch", "@branch", true),
    field("address", "text", true),
  ] },
  { key: "stock", title: "Inventory balances", group: "Operations", fields: [
    field("location", "@location"),
    field("item", "@item"),
    field("variant", "@variant", true),
    field("as_of", "date"),
    field("quantity", "money"),
    field("reorder_level", "money", true),
  ] },
  { key: "resource", title: "Resources", group: "Operations", fields: [
    field("kind", "labor/machine/facility"),
    field("business_unit", "@unit", true),
    field("employee", "@employee", true),
    field("capacity_unit", "text"),
  ] },
  { key: "capacity", title: "Capacity schedules", group: "Operations", fields: [
    field("resource", "@resource"),
    field("starts", "date"),
    field("ends", "date"),
    field("available", "money"),
    field("reserved", "money", true),
  ] },
  { key: "order", title: "Sales & purchase orders", group: "Trade", fields: [
    field("direction", "sale/purchase"),
    field("party", "@party"),
    field("ordered", "date"),
    field("delivery", "date", true),
    field("currency", "currency"),
    field("state", "draft/confirmed/fulfilled/cancelled"),
    field("project", "text", true),
    field("project_ref", "@project", true),
    field("contract_ref", "@contract", true),
  ] },
  { key: "line", title: "Order lines", group: "Trade", fields: [
    field("line_number", "ordinal", true),
    field("order_ref", "@order"),
    field("item", "@item"),
    field("variant", "@variant", true),
    field("quantity", "positive"),
    field("unit_price", "money"),
  ] },
  { key: "invoice", title: "Invoices", group: "Trade", fields: [
    field("direction", "sale/purchase"),
    field("party", "@party"),
    field("order_ref", "@order", true),
    field("issued", "date"),
    field("due", "date"),
    field("amount", "positive"),
    field("currency", "currency"),
    field("period", "@period", true),
    field("state", "draft/issued/void"),
  ] },
  { key: "payment", title: "Payments", group: "Trade", fields: [
    field("invoice", "@invoice"),
    field("paid", "date"),
    field("amount", "positive"),
    field("currency", "currency"),
    field("reference", "text", true),
  ] },
  { key: "expense", title: "Expenses & costs", group: "Finance", fields: [
    field("kind", "fixed/variable/direct/indirect"),
    field("incurred", "date"),
    field("amount", "money"),
    field("currency", "currency"),
    field("invoice", "@invoice", true),
    field("item", "@item", true),
    field("business_unit", "@unit", true),
    field("period", "@period", true),
  ] },
  { key: "account", title: "Financial accounts", group: "Finance", fields: [
    field("kind", "asset/liability/equity/revenue/expense"),
    field("currency", "currency"),
  ] },
  { key: "entry", title: "Financial journal", group: "Finance", fields: [
    field("reverses", "@entry", true),
    field("debit", "@account"),
    field("credit", "@account"),
    field("amount", "positive"),
    field("currency", "currency"),
    field("posted", "date"),
    field("period", "@period"),
    field("payment", "@payment", true),
    field("expense", "@expense", true),
  ] },
  { key: "commitment", title: "Recurring commitments", group: "Finance", fields: [
    field("direction", "inflow/outflow"),
    field("party", "@party", true),
    field("amount", "positive"),
    field("currency", "currency"),
    field("frequency", "weekly/monthly/quarterly/yearly"),
    field("starts", "date"),
    field("ends", "date", true),
  ] },
  { key: "facility", title: "Financing facilities", group: "Finance", fields: [
    field("principal", "positive"), field("currency", "currency"), field("starts", "date"), field("maturity", "date"),
    field("rate_type", "fixed/variable"), field("annual_rate", "money"), field("variable_terms", "text", true),
    field("frequency", "weekly/monthly/quarterly/yearly/custom/once"), field("grace_end", "date", true),
    field("balloon", "money", true), field("state", "planned/active/closed"), field("drawn", "date", true),
  ] },
  { key: "installment", title: "Contractual installments", group: "Finance", fields: [
    field("facility", "@facility"), field("due", "date"), field("principal", "money"), field("interest", "money"), field("fee", "money"),
  ] },
  { key: "repayment", title: "Actual repayments", group: "Finance", fields: [
    field("installment", "@installment"), field("paid", "date"), field("principal", "money"), field("interest", "money"), field("fee", "money"),
  ] },
  ...operationsCatalog,
] as const;

export type Entity = typeof catalog[number];
export type Kind = Entity["key"];
export const common = [field("code", "code"), field("name", "text"), field("basis", "fact/assumption/forecast/calculated")];
export const columns = (entity: Entity) => [...common, ...entity.fields];
export function definition(key: string) {
  return catalog.find(entry => entry.key === key);
}
export function label(id: string) {
  if (id === "annual_rate") return "Annual rate (%)";
  if (id === "drawn") return "Actual draw date";
  return id.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
}
export type Values = Record<string, string>;
export type RecordView = {
  kind: Kind; values: Values; version: number; archived: boolean;
  created: string; updated: string; batch: string | null; sourceRow: number | null;
};
export type Issue = { kind: Kind; code: string; message: string };
export type Batch = {
  id: string; kind: Kind; file: string; created: string; actor: string;
  digest: string; mapping: Record<string,number>; imported: number; errors: string[];
};
export type Workspace = {
  records: RecordView[]; issues: Issue[]; batches: Batch[]; editable: boolean;
  profile: { complete: number; total: number };
};
export type Revision = { record: RecordView; actor: string; action: string; lineage?: FieldSources | null };
