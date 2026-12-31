import Decimal from "decimal.js";
import type { Kind, RecordView, Values } from "./catalog";

const Exact = Decimal.clone({precision:60});
const present = (v?: string) => !!v && v !== "?";

export function operationalErrors(kind:Kind,v:Values,rows:RecordView[],links:Record<string,Values>):string[] {
  if (!["party","order","line","entry","movement","reservation","recipe","item"].includes(kind)) return [];
  if (kind==="item" && v.kind==="service") {
    const lines=new Set(rows.filter(r=>!r.archived && r.kind==="line" && r.values.item===v.code).map(r=>r.values.code));
    if (rows.some(r=>!r.archived && r.kind==="reservation" && lines.has(r.values.line_ref))) return ["Services cannot hold stock reservations"];
  }
  const others = rows.filter(r=>r.kind===kind && r.values.code!==v.code);
  if (kind==="party") {
    if (present(v.external_id)!==present(v.source_connection)) return ["Provide both source connection and external ID"];
    if (present(v.external_id) && others.some(({values:p})=>p.external_id===v.external_id && p.source_connection===v.source_connection))
      return ["Duplicate party source identity"];
  }

  if (kind==="order" && links.contract_ref && links.contract_ref.party!==v.party) return ["Contract belongs to a different party"];
  if (kind==="line" && present(v.line_number) && others.some(({values:p})=>p.order_ref===v.order_ref && p.line_number===v.line_number))
    return ["Duplicate line number on order"];
  if (kind==="entry" && links.reverses) {
    const original=links.reverses;
    if (original.code===v.code || present(original.reverses) || original.debit!==v.credit || original.credit!==v.debit ||
      original.amount!==v.amount || original.currency!==v.currency || original.basis!==v.basis || original.posted>v.posted)
      return ["Reversal must compensate the original entry in full"];
    if (others.some(r=>r.values.reverses===v.reverses)) return ["Entry is already reversed"];
  }
  if (kind==="movement") {
    if (links.item.kind==="service") return ["Services cannot hold stock"];
    if (present(v.origin)!==(v.kind!=="receipt") || present(v.destination)!==(v.kind!=="issue") || v.origin===v.destination)
      return ["Movement sites do not match its direction"];
  }
  if (kind==="reservation" && rows.some(r=>r.kind==="item" && r.values.code===links.line_ref.item && r.values.kind==="service"))
    return ["Services cannot hold stock reservations"];
  if (kind==="recipe") {
    const graph = new Map<string,string[]>();
    for (const {values:p,archived} of others) if (!archived && p.basis===v.basis) {
      const inputs=graph.get(p.output)??[]; inputs.push(p.input); graph.set(p.output,inputs);
    }
    const pending=[v.input], visited=new Set<string>();
    while (pending.length) {
      const item=pending.pop()!;
      if (item===v.output) return ["Recipe would create a cycle"];
      if (!visited.has(item)) { visited.add(item); for (const input of graph.get(item)??[]) pending.push(input); }
    }
  }
  return [];
}

export function capacityAt(rows:RecordView[],resource:string,basis:string,day:string) {
  const slot=rows.find(r=>!r.archived && r.kind==="capacity" && r.values.resource===resource && r.values.basis===basis &&
    r.values.starts<=day && r.values.ends>=day)?.values;
  if (!slot) return null;
  return {supplied:slot.available, free:present(slot.reserved)?new Exact(slot.available).minus(slot.reserved).toFixed():null};
}

// A dated count is closing stock. Movements on that date are already included in it.
export function inventoryPosition(rows:RecordView[],item:string,variant:string,location:string,day:string,basis:string) {
  const live=rows.filter(r=>!r.archived && r.values.basis===basis);
  const matches=(v:Values)=>v.item===item && (v.variant??"")===variant;
  const opening=live.filter(r=>r.kind==="stock" && matches(r.values) && r.values.location===location && r.values.as_of<=day)
    .sort((a,b)=>b.values.as_of.localeCompare(a.values.as_of))[0]?.values;
  let net=new Exact(0), reserved=new Exact(0);
  const lines=new Set(rows.filter(r=>!r.archived && r.kind==="line" && matches(r.values)).map(r=>r.values.code));
  for (const {kind,values:v} of live) {
    if (kind==="movement" && matches(v) && v.occurred<=day && (!opening || v.occurred>opening.as_of)) {
      if (v.destination===location) net=net.plus(v.quantity);
      if (v.origin===location) net=net.minus(v.quantity);
    }
    if (kind==="reservation" && lines.has(v.line_ref) && v.location===location && v.starts<=day && (!present(v.ends)||day<=v.ends))
      reserved=reserved.plus(v.quantity);
  }
  const onHand=opening?net.plus(opening.quantity):null;
  return {net:net.toFixed(), reserved:reserved.toFixed(), onHand:onHand?.toFixed()??null, available:onHand?.minus(reserved).toFixed()??null};
}
