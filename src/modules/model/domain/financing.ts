import Decimal from "decimal.js";
import type { Kind, RecordView, Values } from "./catalog";

const Exact = Decimal.clone({ precision: 60 });
const parts = ["principal", "interest", "fee"] as const;
const present = (v: string | undefined) => !!v && v !== "?";
type Allocation = Pick<RecordView, "values">;
const sum = (rows: Allocation[], part: typeof parts[number]) => rows.reduce((total, r) => total.plus(r.values[part]), new Exact(0));
const schedules = (facility: Values, rows: RecordView[]) => rows.filter(r => !r.archived && r.kind === "installment" &&
  r.values.facility === facility.code && r.values.basis === facility.basis);

export function installmentRemaining(installment: Values, rows: RecordView[], asOf?: string) {
  const paid = rows.filter(r => !r.archived && r.kind === "repayment" && r.values.installment === installment.code &&
    r.values.basis === installment.basis && (!asOf || r.values.paid <= asOf));
  const remaining = (part: typeof parts[number]) => new Exact(installment[part]).minus(sum(paid, part)).toFixed();
  return { principal: remaining("principal"), interest: remaining("interest"), fee: remaining("fee") };
}

export function incompleteSchedule(facility: Values, rows: RecordView[]) {
  return sum(schedules(facility, rows), "principal").lt(facility.principal);
}

// Undrawn commitments and non-factual terms contribute no actual principal.
export function outstandingPrincipal(facility: Values, rows: RecordView[], asOf: string) {
  if (facility.basis !== "fact" || !present(facility.drawn) || facility.drawn > asOf) return "0";
  const codes = new Set(schedules(facility, rows).map(i => i.values.code));
  const paid = rows.filter(r => !r.archived && r.kind === "repayment" && r.values.basis === "fact" &&
    codes.has(r.values.installment) && r.values.paid <= asOf);
  return new Exact(facility.principal).minus(sum(paid, "principal")).toFixed();
}

export function financingFields(kind: Kind, v: Values): string[] {
  const errors: string[] = [];
  if (kind === "facility") {
    if (v.maturity < v.starts || [v.grace_end, v.drawn].some(date => present(date) && (date < v.starts || date > v.maturity)))
      errors.push("Facility dates must fall between start and maturity");
    if (present(v.balloon) && new Exact(v.balloon).gt(v.principal)) errors.push("Balloon exceeds principal");
    if (v.rate_type === "variable" && !present(v.variable_terms)) errors.push("Variable rate requires explicit variable terms");
    if (v.rate_type === "fixed" && present(v.variable_terms)) errors.push("Fixed rate cannot have variable terms");
    if (v.state === "planned" ? !!v.drawn : (!present(v.drawn) || v.basis !== "fact")) errors.push("Only active or closed factual facilities have an actual draw date");
  }
  if ((kind === "installment" || kind === "repayment") && parts.every(p => new Exact(v[p]).isZero())) errors.push("At least one allocation must be positive");
  if (kind === "repayment" && v.basis !== "fact") errors.push("Repayments must be actual facts");
  return errors;
}

function contractErrors(facility: Values, entries: Allocation[]) {
  const principal = sum(entries, "principal");
  if (principal.gt(facility.principal)) return ["Scheduled principal exceeds facility principal"];
  if (present(facility.balloon) && sum(entries.filter(r => r.values.due < facility.maturity), "principal").plus(facility.balloon).gt(facility.principal))
    return ["Schedule must reserve the balloon principal for maturity"];
  return [];
}

export function financingRelations(kind: Kind, v: Values, active: RecordView[], related: Record<string, Values>): string[] {
  if (kind === "facility") {
    const entries = schedules(v, active);
    const errors = contractErrors(v, entries);
    if (v.state === "closed" && (sum(entries, "principal").lt(v.principal) || entries.some(r =>
      Object.values(installmentRemaining(r.values, active)).some(amount => amount !== "0")))) errors.push("Closing requires a fully scheduled and fully repaid facility");
    return errors;
  }
  if (kind === "installment") {
    const facility = related.facility;
    if (facility.basis !== v.basis) return ["Installment must match facility basis"];
    if (v.due < facility.starts || (present(facility.drawn) && v.due < facility.drawn) || v.due > facility.maturity) return ["Installment due outside facility term"];
    if (present(facility.grace_end) && v.due < facility.grace_end && !new Exact(v.principal).isZero()) return ["Principal is not due before grace ends"];
    const siblings = schedules(facility, active).filter(r => r.values.code !== v.code);
    const errors = contractErrors(facility, [...siblings, { values: v }]);
    const payments = active.filter(r => r.kind === "repayment" && r.values.installment === v.code);
    if (payments.some(r => !present(facility.drawn) || r.values.paid < facility.drawn)) errors.push("Recorded repayment predates actual draw");
    if (parts.some(p => sum(payments, p).gt(v[p]))) errors.push("Schedule cannot be reduced below recorded allocations");
    return errors;
  }
  if (kind === "repayment") {
    const installment = related.installment;
    const facility = active.find(r => r.kind === "facility" && r.values.code === installment.facility)?.values;
    if (v.basis !== "fact" || installment.basis !== "fact" || facility?.basis !== "fact" || !present(facility?.drawn)) return ["Actual repayment requires a drawn factual facility and installment"];
    if (v.paid < facility.drawn) return ["Repayment predates actual draw"];
    const remaining = installmentRemaining(installment, active.filter(r => r.kind !== "repayment" || r.values.code !== v.code));
    return parts.filter(p => new Exact(v[p]).gt(remaining[p])).map(p => "Repayment exceeds scheduled " + p);
  }
  return [];
}

// Closed facilities cannot lose payments or schedules through edits, archive, restore or import.
export function financingChange(previous: RecordView | undefined, next: RecordView, rows: RecordView[]): string[] {
  if (next.kind === "facility") {
    if (previous && previous.values.currency !== next.values.currency && rows.some(r => r.kind === "installment" && r.values.facility === next.values.code))
      return ["Cannot change currency of a referenced facility"];
    return [];
  }
  if (next.kind !== "installment" && next.kind !== "repayment") return [];
  if (next.kind === "installment" && previous && previous.values.facility !== next.values.facility && rows.some(r => r.kind === "repayment" && r.values.installment === next.values.code))
    return ["Cannot move an installment with recorded repayments"];
  const facilityOf = (r: RecordView) => r.kind === "installment" ? r.values.facility : rows.find(i => i.kind === "installment" && i.values.code === r.values.installment)?.values.facility;
  const facilities = new Set([facilityOf(next), previous && facilityOf(previous)]);
  const closed = rows.filter(r => !r.archived && r.kind === "facility" && r.values.state === "closed" && facilities.has(r.values.code));
  if (!closed.length) return [];
  const active = [...rows.filter(r => !r.archived && r !== previous), ...(next.archived ? [] : [next])];
  return closed.flatMap(f => financingRelations("facility", f.values, active, {}));
}
