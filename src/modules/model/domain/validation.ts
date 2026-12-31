import Decimal from "decimal.js";
import { operationalErrors } from "./operations";
import { z } from "zod";
import { financingFields, financingRelations, incompleteSchedule } from "./financing";
import { columns, definition, label, type Entity, type Issue, type RecordView, type Values } from "./catalog";

const Exact = Decimal.clone({ precision: 60 });
export const known = (value?: string) => !!value && value !== "?";
const currencies = new Set(Intl.supportedValuesOf("currency"));

export function validate(entity: Entity, input: Values) {
  const values: Values = {};
  const errors: string[] = [];
  if (entity.key==="entry" && Object.keys(input).some(k=>!columns(entity).some(f=>f.id===k)))
    errors.push("Use one balanced amount for the debit and credit; extra posting fields are unsupported");
  for (const { id, type, optional } of columns(entity)) {
    let v = (input[id] || "").trim();
    if (id === "basis" && !v) v = "fact";
    const error = (reason: string) => errors.push(label(id) + " " + reason);
    if (type==="ordinal" && v==="?") error("must be numbered; leave blank to assign automatically");
    else if (!known(v)) {
      if (!optional) error("is required");
    } else if (v.length > 300 || v.includes("\0")) error("is too long or contains invalid characters");
    else if (type === "code" || type.startsWith("@")) {
      v = v.toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(v)) error("must be a code of up to 64 letters, digits, dots, dashes or underscores");
    } else if (type.includes("/") && !type.split("/").includes(v.toLowerCase())) error("must be " + type);
    else if (type.includes("/")) v = v.toLowerCase();
    else if (type === "currency") {
      v = v.toUpperCase();
      if (!currencies.has(v)) error("must be a recognized currency code");
    } else if (type === "zone") {
      try { new Intl.DateTimeFormat("en", { timeZone: v }); } catch { error("must be a valid time zone"); }
    } else if (type === "email" && !z.email().safeParse(v).success) error("is invalid");
    else if (type === "date" && (!z.iso.date().safeParse(v).success || v.startsWith("0000"))) error("must be a real YYYY-MM-DD date");
    else if (type === "money" || type === "positive") {
      if (!/^\d{1,18}(\.\d{1,6})?$/.test(v) || (type === "positive" && new Exact(v).isZero()))
        error(type === "positive" ? "must be positive with up to 6 decimals" : "must be nonnegative with up to 6 decimals");
      else v = new Exact(v).toFixed();
    } else if (type === "ordinal") {
      if (!/^[1-9]\d{0,8}$/.test(v)) error("must be a positive integer up to 9 digits");
    } else if (type === "month" || type === "days") {
      if (!/^\d{1,5}$/.test(v) || (type === "month" ? +v < 1 || +v > 12 : +v > 36500)) error("is out of range");
      else v = String(+v);
    }
    values[id] = v;
  }
  for (const [start, end] of [["starts","ends"],["ordered","delivery"],["issued","due"],["hire_date","end_date"]]) {
    if (known(values[end]) && values[end] < values[start]) errors.push(label(end) + " precedes " + label(start));
  }
  if (!errors.length && known(values.reserved) && new Exact(values.reserved).gt(values.available))
    errors.push("Reserved capacity exceeds available capacity");
  if ((known(values.unit_cost) || known(values.hourly_cost)) && !known(values.currency)) errors.push("Cost requires currency");
  if (entity.key === "entry" && values.debit === values.credit) errors.push("Debit and credit must differ");
  if (!errors.length) errors.push(...financingFields(entity.key, values));
  return { values, errors };
}

export function remaining(invoice: Values, rows: RecordView[]) {
  return rows.filter(r => !r.archived && r.kind === "payment" && r.values.invoice === invoice.code && r.values.basis === invoice.basis)
    .reduce((n, r) => n.minus(r.values.amount), new Exact(invoice.amount)).toFixed();
}

export function relationships(entity: Entity, v: Values, rows: RecordView[]) {
  const active = rows.filter(r => !r.archived);
  const errors: string[] = [];
  const related: Record<string, Values> = {};
  for (const field of entity.fields) {
    if (!field.type.startsWith("@") || !known(v[field.id])) continue;
    const target = active.find(r => r.kind === field.type.slice(1) && r.values.code === v[field.id]);
    if (!target) errors.push(label(field.id) + " references a missing or archived record");
    else {
      related[field.id] = target.values;
      if (v.basis === "fact" && target.values.basis !== "fact") errors.push("Facts must reference facts");
    }
  }
  if (errors.length) return errors;
  errors.push(...operationalErrors(entity.key,v,rows,related));
  errors.push(...financingRelations(entity.key, v, active, related));
  const peers = active.filter(r => r.kind === entity.key && r.values.code !== v.code && r.values.basis === v.basis);
  if (related.variant && related.variant.item !== v.item) errors.push("Variant belongs to another item");
  if (entity.key === "stock" && related.item.kind === "service") errors.push("Services cannot hold stock");
  if (related.party && v.direction && ["sale","purchase"].includes(v.direction) &&
      !["both", v.direction === "sale" ? "customer" : "supplier"].includes(related.party.kind))
    errors.push("Counterparty role does not match trade direction");
  for (const key of ["debit","credit","invoice","order_ref","payment","expense"]) {
    if (related[key] && v.currency && related[key].currency !== v.currency) errors.push(label(key) + " currency mismatch");
  }
  if (entity.key === "invoice") {
    if (related.order_ref && (related.order_ref.party !== v.party || related.order_ref.direction !== v.direction))
      errors.push("Invoice does not match the order");
    if (new Exact(remaining(v, active)).isNegative()) errors.push("Payments exceed invoice amount");
  }
  if (entity.key === "expense" && related.invoice && related.invoice.direction !== "purchase") errors.push("Expense requires a purchase invoice");
  if (entity.key === "payment") {
    if (related.invoice.state !== "issued" || related.invoice.basis !== v.basis) errors.push("Payment requires an issued invoice of the same basis");
    if (new Exact(remaining(related.invoice, peers)).lt(v.amount)) errors.push("Payment exceeds outstanding balance");
    if (v.paid < related.invoice.issued) errors.push("Payment predates invoice");
  }
  if (related.period) {
    const day = v.issued || v.incurred || v.posted;
    if (day < related.period.starts || day > related.period.ends) errors.push("Date is outside the accounting period");
  }
  if (entity.key === "stock" && peers.some(({values:p}) => p.item === v.item && p.variant === v.variant && p.location === v.location && p.as_of === v.as_of))
    errors.push("Duplicate inventory balance for this date");
  if (["period","capacity","price"].includes(entity.key) && peers.some(({values:p}) =>
    p.resource === v.resource && p.item === v.item && p.variant === v.variant && p.currency === v.currency &&
    (!known(v.ends) || p.starts <= v.ends) && (!known(p.ends) || v.starts <= p.ends)))
    errors.push("Overlapping date range");
  return errors;
}

export function quality(rows: RecordView[], today = new Date()) {
  const active = rows.filter(r => !r.archived);
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const row of active) {
    const entity = definition(row.kind)!;
    const v = row.values;
    const add = (message: string) => issues.push({ kind: row.kind, code: v.code, message });
    const checked = validate(entity, v);
    checked.errors.forEach(add);
    if (!checked.errors.length) relationships(entity, v, active).forEach(add);
    if (!checked.errors.length && row.kind === "facility" && incompleteSchedule(v, active)) add("Contractual principal schedule is incomplete");
    const signature = [row.kind, v.basis, v.name.toLowerCase(), v.email || ""].join("|");
    if (seen.has(signature) && ["party","employee","item","category"].includes(row.kind)) add("Possible duplicate name or contact");
    seen.add(signature);
    const unknown = entity.fields.filter(f => v[f.id] === "?");
    if (unknown.length) add("Unknown: " + unknown.map(f => label(f.id)).join(", "));
    if (row.kind === "party" && !known(v.email) && !known(v.phone)) add("No contact information");
    if (row.kind === "item" && !known(v.unit_cost)) add("Missing unit cost");
    if (row.kind === "stock" && +today - Date.parse(v.as_of) > 90 * 86400000 &&
      !active.some(r => r.kind === "stock" && r.values.item === v.item && r.values.variant === v.variant &&
        r.values.location === v.location && r.values.basis === v.basis && r.values.as_of > v.as_of)) add("Latest inventory balance is over 90 days old");
    if (row.kind === "invoice" && v.state === "issued" && v.due < today.toISOString().slice(0,10) &&
        new Exact(remaining(v, active)).gt(0)) add("Overdue open balance");
  }
  const profile = active.find(r => r.kind === "profile" && r.values.basis === "fact");
  const fields = columns(definition("profile")!).filter(f => !["basis","code"].includes(f.id));
  const complete = fields.filter(f => known(profile?.values[f.id])).length;
  if (complete < fields.length) issues.push({kind:"profile",code:profile?.values.code || "", message:"Complete the business profile"});
  return { issues, profile: { complete, total: fields.length } };
}
