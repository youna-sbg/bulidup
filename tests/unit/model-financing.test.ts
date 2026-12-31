import { definition, type Kind, type RecordView, type Values } from "@/modules/model/domain/catalog";
import { installmentRemaining, outstandingPrincipal, financingChange } from "@/modules/model/domain/financing";
import { validate, relationships, quality } from "@/modules/model/domain/validation";

function row(kind:Kind, code:string, fields: Values): RecordView {
  return { kind, values: {code, name:code, basis:"fact", ...fields}, archived:false, version:1, batch:null, sourceRow:null, created:"", updated:"" };
}
const f = row("facility", "LOAN", {principal:"100", currency:"USD", starts:"2026-01-01", maturity:"2026-12-31", drawn:"2026-01-05", state:"active",
  rate_type:"variable", annual_rate:"6.25", variable_terms:"Base + 2.25%, reset quarterly", frequency:"quarterly", grace_end:"2026-03-31", balloon:"40"});
const i = row("installment", "D1", {facility:"LOAN", due:"2026-05-01", principal:"60", interest:"2", fee:"0.000003"});
const p = row("repayment", "P1", {installment:"D1", paid:"2026-03-15", principal:"10", interest:"1.5", fee:"0.000001"});
const update = (r: RecordView, fields: Values) => ({ ...r, values: { ...r.values, ...fields } });
const fields = (r: RecordView) => validate(definition(r.kind)!, r.values).errors;
const refs = (r: RecordView, rows: RecordView[]) => relationships(definition(r.kind)!, r.values, rows);

test("actual draws and variable rate terms are explicit; a planned assumption has neither actual proceeds nor repayment", () => {
  expect(fields(f)).toEqual([]);
  for (const values of [{variable_terms:"?"}, {drawn:""}, {basis:"forecast"}, {drawn:"2025-12-31"}, {state:"planned"}, {grace_end:"2027-01-01"}, {balloon:"101"}] as Values[]) {
    expect(fields(update(f, values))).not.toEqual([]);
  }
  const planned = update(f, {state:"planned", drawn:"", basis:"assumption"});
  expect(fields(planned)).toEqual([]);
  expect(fields(update(p, {basis:"assumption"}))).not.toEqual([]);
  expect(refs(i,[planned])).not.toEqual([]);
  expect(refs(update(i, {basis:"forecast"}),[f])).not.toEqual([]);
  expect(refs(p,[i,update(planned,{basis:"fact"})])).not.toEqual([]);
  expect(fields(update(i,{principal:"0",fee:"0",interest:"0"}))).not.toEqual([]);
});

test("schedule honors principal, grace and balloon bounds; incomplete schedules remain visible", () => {
  expect(refs(i,[f])).toEqual([]);
  expect(refs(update(i,{due:"2026-03-01"}),[f])).not.toEqual([]);
  expect(refs(update(i,{due:"2027-01-01"}),[f])).not.toEqual([]);
  expect(refs(update(i,{code:"D2",principal:"0.000001"}),[f,i])).toContain("Schedule must reserve the balloon principal for maturity");
  const tail=update(i,{code:"D2",due:f.values.maturity,principal:"40"});
  expect(refs(tail,[f,i])).toEqual([]);
  expect(refs(update(f,{principal:"99"}),[f,i,tail])).toContain("Scheduled principal exceeds facility principal");
  expect(quality([f,i]).issues.map(issue=>issue.message)).toContain("Contractual principal schedule is incomplete");
  expect(quality([f,i,tail]).issues.map(issue=>issue.message)).not.toContain("Contractual principal schedule is incomplete");
});

test("early and partial repayment allocation is exact, dated and revision-aware", () => {
  const later=update(p,{code:"P2",paid:"2026-05-15",principal:"40",interest:"0",fee:"0.000002"});
  const rows=[f,i,p,later,{...later,archived:true},update(later,{basis:"assumption"})];
  expect(installmentRemaining(i.values,rows,"2026-04-01")).toEqual({principal:"50",interest:"0.5",fee:"0.000002"});
  expect(installmentRemaining(i.values,rows)).toEqual({principal:"10",interest:"0.5",fee:"0"});
  expect(outstandingPrincipal(f.values,rows,"2026-01-03")).toBe("0");
  expect(outstandingPrincipal(f.values,rows,"2026-04-01")).toBe("90");
  expect(refs(p,[f,i,p,later])).toEqual([]);
  expect(refs(update(p,{paid:"2026-01-04"}),[f,i])).toContain("Repayment predates actual draw");
  expect(refs(update(p,{fee:"0.000002"}),[f,i,p,later])).toContain("Repayment exceeds scheduled fee");
  expect(refs(update(i,{interest:"1"}),[f,i,p])).toContain("Schedule cannot be reduced below recorded allocations");
  expect(refs(i,[update(f,{drawn:"2026-03-20"}),p])).toContain("Recorded repayment predates actual draw");
  expect(refs(p,[f,{...i,archived:true}])).not.toEqual([]);
});

test("closure requires complete settlement and protects it from reverse edits and archiving", () => {
  const end=update(i,{due:f.values.maturity,principal:"100"});
  const paid=update(p,{principal:"100",fee:i.values.fee,interest:"2"});
  const closed=update(f,{state:"closed"});
  expect(refs(closed,[f,end,p])).not.toEqual([]);
  expect(refs(closed,[f,end,paid])).toEqual([]);
  expect(financingChange(paid,{...paid,archived:true},[closed,end,paid])).not.toEqual([]);
  expect(financingChange(paid,update(paid,{principal:"99"}),[closed,end,paid])).not.toEqual([]);
  expect(financingChange(f,update(f,{currency:"EUR"}),[f,end])).not.toEqual([]);
  expect(financingChange(end,update(end,{facility:"OTHER"}),[f,end,paid])).not.toEqual([]);
});
