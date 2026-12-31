import "server-only";
import { normalizeNumber } from "@/i18n/format";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { authorized, type Transaction } from "@/server/auth/access";
import { modelBatch, modelRevision } from "@/server/db/model";
import { rolePermission } from "@/server/db/schema";
import { catalog, columns, definition, type Batch, type Entity, type Kind, type RecordView,
  type Revision, type Values, type Workspace } from "../domain/catalog";
import { quality, relationships, validate } from "../domain/validation";
import { fileSource } from "../infrastructure/files";
import { fieldSources, type FieldSources } from "../domain/lineage";
import { financingChange } from "../domain/financing";

export class Invalid extends Error {}
type Scope = { orgId: string; userId: string };
const id = sql.identifier;
const table = (e: Entity) => id("model_" + e.key);
const hash = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

function recordQuery(e:Entity,org:string) {
    const pairs = columns(e).map(f =>
      sql`${f.id}::text, case when ${f.id} = any("unknown") then '?' else coalesce(${id(f.id)}::text,'') end`);
    return sql`select ${e.key}::text as kind, jsonb_build_object(${sql.join(pairs,sql`,`)}) as values,
      version, status='archived' as archived, created, updated, batch, source_row as "sourceRow"
      from ${table(e)} where org_id=${org}`;
}
function normalizeRecord(row:RecordView):RecordView {
    for (const f of definition(row.kind)!.fields) {
      if (["money","positive"].includes(f.type) && row.values[f.id].includes("."))
        row.values[f.id] = row.values[f.id].replace(/0+$/, "").replace(/\.$/, "");
    }
    return { ...row, created:new Date(row.created).toISOString(), updated:new Date(row.updated).toISOString() };
}
async function records(tx: Transaction, org: string): Promise<RecordView[]> {
  // A single statement reads one consistent snapshot. Cast numbers before JSON conversion.
  const result=await tx.execute(sql.join(catalog.map(e=>recordQuery(e,org)),sql` union all `));
  return result.rows.map(raw=>normalizeRecord(raw as RecordView));
}

export async function activeFacts(tx: Transaction, org: string) {
  const rows = await records(tx,org);
  return rows.filter(r=>!r.archived && r.values.basis==="fact")
    .sort((a,b)=>a.kind===b.kind ? (a.values.code<b.values.code?-1:1) : a.kind<b.kind?-1:1);
}

export function factualLookup(org:string,kind?:Kind,code?:string) {
  return authorized(org,"workspace.read",async tx=>{
    await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${org},0))`);
    const queries=catalog.filter(e=>!kind || e.key===kind).map(e=>sql`(${recordQuery(e,org)} and status='active' and basis='fact'
      ${code?sql`and code=${code}`:sql.empty()} order by code limit 13)`);
    const {rows}=await tx.execute(sql`select * from (${sql.join(queries,sql` union all `)}) r order by kind, r.values->>'code' limit 13`);
    const records=rows.slice(0,12).map(r=>normalizeRecord(r as RecordView));
    if(records.length===1 && records[0].kind==='facility') {
      const result=await tx.execute(sql`${recordQuery(definition('installment')!,org)} and status='active' and basis='fact' and facility=${records[0].values.code} order by due,code limit 13`);
      return {records,more:false,schedule:{rows:result.rows.slice(0,12).map(r=>normalizeRecord(r as RecordView)),more:result.rows.length>12}};
    }
    return {records,more:rows.length>12};
  });
}

export function readWorkspace(org: string): Promise<Workspace> {
  return authorized(org, "workspace.read", async (tx, ctx) => {
    const rows = await records(tx, org);
    const permission = await tx.select().from(rolePermission).where(and(eq(rolePermission.roleId,ctx.role),eq(rolePermission.permissionId,"model.write")));
    const batches = await tx.select().from(modelBatch).where(eq(modelBatch.org_id,org)).orderBy(desc(modelBatch.created));
    return { records:rows, ...quality(rows), editable:!!permission.length,
      batches:batches.map(b => ({ ...b,created:b.created.toISOString() })) as Batch[] };
  });
}

// Persist these exact revision keys in a run manifest. Never resolve a replay against current values.
export type RevisionKey = { kind: Kind; code: string; version: number };
export function readRevisions(org: string, keys: RevisionKey[]): Promise<RecordView[]> {
  return authorized(org, "workspace.read", async tx => {
    if (!keys.length) return [];
    const keyList = sql.join(keys.map(k => sql`(${k.kind}::text,${k.code}::text,${k.version}::integer)`),sql`,`);
    const rows = await tx.select().from(modelRevision).where(and(eq(modelRevision.org_id,org),
      sql`(kind,code,version) in (${keyList})`));
    const byKey = new Map(rows.map(r => [r.kind+":"+r.code+":"+r.version,r.record]));
    return keys.map(k => {
      const row = byKey.get(k.kind+":"+k.code+":"+k.version);
      if (!row) throw new Invalid("Unknown revision");
      return row as RecordView;
    });
  });
}

function candidate(e: Entity, values: Values, rows: RecordView[], previous?: RecordView, archive = false) {
  if (previous && e.key==="entry") throw new Invalid("Posted entries cannot be changed; create a compensating entry");
  if (e.key==="line" && !values.line_number && !previous) {
    const last=rows.reduce((n,r)=>r.kind==="line" && r.values.order_ref===values.order_ref?Math.max(n,Number(r.values.line_number)||0):n,0);
    if (last>=999999999) throw new Invalid("Order has no remaining line numbers");
    values={...values,line_number:String(last+1)};
  }
  const prior = rows.find(r => r.kind === e.key && (r.values.code === values.code || e.key === "profile"));
  if (e.key==="line" && previous?.values.line_number && !values.line_number) values={...values,line_number:previous.values.line_number};
  if (!previous && prior) {
    const same = columns(e).every(f => prior.values[f.id] === values[f.id]);
    throw new Invalid(same ? "Duplicate record" : "Conflicting code or existing business profile");
  }
  const now = new Date().toISOString();
  const next: RecordView = { kind:e.key,values,version:(previous?.version ?? 0)+1,archived:archive,
    created:previous?.created ?? now,updated:now,batch:previous?.batch ?? null,sourceRow:previous?.sourceRow ?? null };
  if (!archive) {
    const errors = relationships(e,values,rows);
    if (errors.length) throw new Invalid(errors.join(". "));
  }
  const integrity = financingChange(previous, next, rows);
  if (integrity.length) throw new Invalid(integrity.join(". "));
  if (previous) {
    const proposed = rows.map(r => r === previous ? next : r);
    for (const row of rows) {
      if (row.archived || row === previous) continue;
      const entity = definition(row.kind)!;
      if (entity.fields.some(f => f.type === "@" + e.key && row.values[f.id] === values.code)) {
        const errors = relationships(entity,row.values,proposed);
        if (errors.length) throw new Invalid("Referenced by " + row.values.code + ": " + errors.join(". "));
      }
    }
  }
  return next;
}

async function persist(tx: Transaction, ctx: Scope, e: Entity, row: RecordView, action: string, lineage: FieldSources) {
  const data: Record<string,unknown> = { org_id:ctx.orgId,version:row.version,status:row.archived?"archived":"active",
    created:row.created, updated:row.updated, batch:row.batch,source_row:row.sourceRow };
  const unknown: string[] = [];
  for (const [key,value] of Object.entries(row.values)) {
    if (value === "?") unknown.push(key);
    data[key] = value === "?" || value === "" ? null : value;
  }
  data.unknown = sql`ARRAY[${sql.join(unknown.map(v=>sql`${v}`),sql`,`)}]::text[]`;
  const keys = Object.keys(data);
  if (row.version === 1) {
    await tx.execute(sql`insert into ${table(e)} (${sql.join(keys.map(k=>id(k)),sql`,`)})
      values (${sql.join(keys.map(k=>sql`${data[k]}`),sql`,`)})`);
  } else {
    const assignments = keys.filter(k=>!["org_id","code","created"].includes(k)).map(k=>sql`${id(k)}=${data[k]}`);
    const result = await tx.execute(sql`update ${table(e)} set ${sql.join(assignments,sql`,`)}
      where org_id=${ctx.orgId} and code=${row.values.code} and version=${row.version-1}`);
    if (result.rowCount !== 1) throw new Invalid("Record changed. Reload before editing.");
  }
  await tx.insert(modelRevision).values({ org_id:ctx.orgId, actor:ctx.userId, kind:e.key,
    code:row.values.code,version:row.version,action,record:row,lineage });
}

const mapping = z.record(z.string(),z.number().int().min(0).max(63));
const command = z.discriminatedUnion("action",[
  z.strictObject({ action:z.literal("history"),kind:z.string(),code:z.string() }),
  z.strictObject({ action:z.enum(["create","edit","archive","restore"]),kind:z.string(),
    values:z.record(z.string(),z.string()),version:z.number().int().nonnegative() }),
  z.strictObject({ action:z.enum(["inspect","preview","commit"]),kind:z.string(),
    mapping,confirmation:z.string().optional() }),
]);

export function runCommand(org: string, body: unknown, file?: File) {
  const parsed = command.safeParse(body);
  if (!parsed.success) throw new Invalid("Invalid request fields");
  const input = parsed.data;
  const e = definition(input.kind);
  if (!e) throw new Invalid("Unknown entity");
  return authorized(org,input.action === "history" ? "workspace.read":"model.write",async (tx,ctx) => {
    if (input.action === "history") {
      const history = await tx.select().from(modelRevision).where(and(eq(modelRevision.org_id,org),
        eq(modelRevision.kind,e.key),eq(modelRevision.code,input.code))).orderBy(desc(modelRevision.version));
      return { history:history.map(({action,actor,record,lineage})=>({action,actor,record,lineage})) as Revision[] };
    }
    // Serialize writes per tenant, including import retries and aggregate payment checks.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org},0))`);
    if ("values" in input) {
      const rows = await records(tx,org);
      const old = rows.find(r=>r.kind===e.key && r.values.code===input.values.code);
      if (input.action !== "create" && (!old || old.version !== input.version || old.archived !== (input.action==="restore")))
        throw new Invalid("Record changed or unavailable. Reload the workspace.");
      const checked = validate(e,["archive","restore"].includes(input.action) ? old!.values : input.values);
      if (checked.errors.length) throw new Invalid(checked.errors.join(". "));
      const row = candidate(e,checked.values,rows,input.action==="create"?undefined:old,input.action==="archive");
      await persist(tx,ctx,e,row,input.action,fieldSources(e,row,input.values,old));
      return { saved:row };
    }
    if (!file || file.size > 1000000) throw new Invalid("Select a CSV or XLSX up to 1 MB");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let sheet;
    try { sheet = fileSource.inspect(bytes,file.name); }
    catch (error) { throw new Invalid(error instanceof Error ? error.message.slice(0,200) : "Invalid file"); }
    if (input.action==="inspect") return { headers:sheet.headers,sample:sheet.rows.slice(0,5),count:sheet.rows.length };
    const mapped = columns(e).filter(f => Object.hasOwn(input.mapping,f.id));
    if (columns(e).some(f=>!f.optional && f.id!=="basis" && !mapped.includes(f)) ||
        mapped.some(f=>input.mapping[f.id]>=sheet.headers.length) ||
        new Set(Object.values(input.mapping)).size!==mapped.length) throw new Invalid("Map each required field to a different source column");
    const artifactDigest = hash(bytes);
    const digest = hash(JSON.stringify([artifactDigest,e.key,mapped.map(f=>[f.id,input.mapping[f.id]])]));
    const [existing] = await tx.select().from(modelBatch).where(and(eq(modelBatch.org_id,org),eq(modelBatch.digest,digest)));
    if (existing) return { replay:true,imported:existing.imported,errors:existing.errors };
    const rows = await records(tx,org);
    const batch = randomUUID();
    const accepted: RecordView[] = [];
    const sources = new Map<RecordView,FieldSources>();
    const errors: string[] = [];
    sheet.rows.forEach((source,index)=>{
      const raw = Object.fromEntries(mapped.map(f=>[f.id,source[input.mapping[f.id]]]));
      const canonical = {...raw};
      for(const field of mapped) {
        if(["positive","money","days","month","ordinal"].includes(field.type)){
          canonical[field.id]=normalizeNumber(raw[field.id] ?? "");
        }
      }
      const checked = validate(e,canonical);
      try {
        if (checked.errors.length) throw new Invalid(checked.errors.join(". "));
        const row = candidate(e,checked.values,rows);
        row.batch=batch;
        row.sourceRow=sheet.lines[index];
        sources.set(row,fieldSources(e,row,raw,undefined,{adapter:/xlsx$/i.test(file.name)?"xlsx-sheet1/v1":"csv-utf8/v1",
          digest:artifactDigest,mapping:input.mapping}));
        accepted.push(row);
        rows.push(row);
      } catch(error) {
        if (!(error instanceof Invalid)) throw error;
        errors.push("Row " + sheet.lines[index] + ": " + error.message);
      }
    });
    const confirmation = hash(JSON.stringify([digest,errors,accepted.map(r=>r.sourceRow)]));
    if (input.action==="preview") return { confirmation,errors,valid:accepted.length,preview:accepted.slice(0,5).map(r=>r.values) };
    if (input.confirmation!==confirmation || !accepted.length) throw new Invalid("Review a fresh validation preview first");
    await tx.insert(modelBatch).values({org_id:org,id:batch,kind:e.key,file:file.name,actor:ctx.userId,
      digest,mapping:input.mapping,imported:accepted.length,errors});
    for (const row of accepted) await persist(tx,ctx,e,row,"import",sources.get(row)!);
    return { imported:accepted.length, errors };
  });
}
