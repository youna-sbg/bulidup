import "server-only";
import { createHash } from "node:crypto";
import { and,desc,eq,inArray,sql } from "drizzle-orm";
import { z } from "zod";
import { authorized, type Transaction } from "@/server/auth/access";
import { rolePermission } from "@/server/db/schema";
import { revision,run,scenario,snapshot } from "@/server/db/simulation";
import { activeFacts } from "@/modules/model/application/business";
import { engineVersion,schema,type Summary } from "../domain/v1/types";
import type { Evidence,Library } from "./contracts";

export class Problem extends Error {}
export class RunUnavailable extends Problem {}
export function digest(data:unknown) {
  return createHash("sha256").update(JSON.stringify(data,(_,value)=>
    value && typeof value==="object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])) : value)).digest("hex");
}
export function runDigest(snapshotDigest:string,plan:unknown,engine:string) {
  return digest({snapshotDigest,plan,engine});
}

export function library(org:string):Promise<Library> {
  return authorized(org,"workspace.read",async (tx,ctx)=>{
    const permission=await tx.select().from(rolePermission).where(and(eq(rolePermission.roleId,ctx.role),eq(rolePermission.permissionId,"simulation.write")));
    const versions=await tx.select({revision,head:scenario.head,archived:scenario.archived}).from(revision)
      .innerJoin(scenario,and(eq(scenario.org,org),eq(scenario.id,revision.scenario)))
      .where(eq(revision.org,org)).orderBy(desc(revision.created));
    const jobs=await tx.select({
      id:run.id,revision:run.revision,replay:run.replay,engine:run.engine,runtime:run.runtime,digest:run.digest,
      actor:run.actor,status:run.status,progress:run.progress,error:run.error,created:run.created,started:run.started,finished:run.finished,
      summary:sql<Summary|null>`${run.result}->'summary'`,
      recoverable:sql<boolean>`coalesce(${run.expires}<now(),${run.status}='queued' and ${run.created}<now()-interval '10 seconds')`,
    }).from(run).where(eq(run.org,org)).orderBy(desc(run.created));
    return {editable:!!permission.length,facts:await activeFacts(tx,org),
      versions:versions.map(({revision:r,head,archived})=>({
        ...r,created:r.created.toISOString(),archived:!!archived,current:head===r.number,
      })),
      jobs:jobs.map(j=>({...j,created:j.created.toISOString(),started:j.started?.toISOString()??null,finished:j.finished?.toISOString()??null})),
    };
  });
}

async function source(tx:Transaction,org:string,id:string) {
  const [row]=await tx.select({version:revision,source:snapshot}).from(revision)
    .innerJoin(snapshot,and(eq(snapshot.org,org),eq(snapshot.id,revision.snapshot)))
    .where(and(eq(revision.org,org),eq(revision.id,id)));
  if(!row) throw new Problem("Version unavailable");
  return row;
}
export async function savedInputs(tx:Transaction,org:string,id:string) {
  const [job]=await tx.select().from(run).where(and(eq(run.org,org),eq(run.id,id)));
  if(!job) throw new RunUnavailable("Run unavailable");
  const {version,source:record}=await source(tx,org,job.revision);
  if(digest(record.facts)!==record.digest || runDigest(record.digest,version.plan,job.engine)!==job.digest)
    throw new Problem("Input verification failed");
  return {job,inputs:{plan:version.plan,facts:record.facts},record,version};
}

export function readSimulation(org:string,id:string):Promise<Evidence> {
  return authorized(org,"workspace.read",async tx=>{
    const {inputs,job,record}=await savedInputs(tx,org,id);
    return {...inputs,captured:record.created.toISOString(),snapshotDigest:record.digest,result:job.result};
  });
}
export function versionFacts(org:string,id:string) {
  return authorized(org,"workspace.read",async tx=>(await source(tx,org,id)).source.facts);
}

export function scenarioInputs(org:string,id:string) {
  return authorized(org,"workspace.read",async tx=>{
    const {version,source:record}=await source(tx,org,id);
    if(digest(record.facts)!==record.digest) throw new Problem("Snapshot verification failed");
    return {revision:version.id,snapshot:record.id,snapshotDigest:record.digest,plan:version.plan,facts:record.facts};
  });
}

export function scenarioChoices(org:string) {
  return authorized(org,"workspace.read",tx=>tx.select({revision:revision.id,name:sql<string>`${revision.plan}->>'name'`,number:revision.number})
    .from(revision).innerJoin(scenario,and(eq(scenario.org,revision.org),eq(scenario.id,revision.scenario)))
    .where(and(eq(revision.org,org),sql`${scenario.archived} is null`)).orderBy(desc(revision.created),desc(revision.id)).limit(12));
}

export function runOptions(org:string) {
  return authorized(org,"workspace.read",tx=>tx.select({run:run.id,status:run.status,revision:revision.id,name:sql<string>`${revision.plan}->>'name'`})
    .from(run).innerJoin(revision,and(eq(revision.org,run.org),eq(revision.id,run.revision)))
    .where(eq(run.org,org)).orderBy(desc(run.created),desc(run.id)).limit(12));
}

// Branch and enqueue together. A lost response can be retried with the same reviewed job key.
export function branchAndRun(org:string,base:string,expectedSnapshot:string,expectedEngine:string,input:unknown,job:string) {
  const plan=schema.parse(input);
  return authorized(org,"simulation.write",async(tx,{userId:actor})=>{
    await tx.execute(sql`select set_config('app.simulation_only','yes',true)`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org},1))`);
    const previous=await source(tx,org,base);
    if(expectedEngine!==engineVersion || expectedSnapshot!==previous.source.digest || digest(previous.source.facts)!==expectedSnapshot)
      throw new Problem("The reviewed snapshot or engine changed; preview again");
    const fingerprint=runDigest(expectedSnapshot,plan,engineVersion);
    const [retry]=await tx.select({revision:run.revision,digest:run.digest,actor:run.actor,parent:revision.parent,status:run.status}).from(run)
      .innerJoin(revision,and(eq(revision.id,run.revision),eq(revision.org,org))).where(and(eq(run.org,org),eq(run.id,job)));
    if(retry){
      if(retry.parent!==base || retry.actor!==actor || retry.digest!==fingerprint) throw new Problem("Run key already used");
      return {revision:retry.revision,job,status:retry.status,dispatch:retry.status==="queued"?{org,actor,id:job}:null};
    }
    const [parent]=await tx.select({archived:scenario.archived}).from(scenario).where(and(eq(scenario.org,org),eq(scenario.id,previous.version.scenario)));
    if(!parent || parent.archived) throw new Problem("Restore this scenario before branching");
    if(plan.item!==previous.version.plan.item) throw new Problem("The reviewed item differs from the base version");
    const [s]=await tx.insert(scenario).values({org,actor}).returning({id:scenario.id});
    const [r]=await tx.insert(revision).values({org,actor,scenario:s.id,number:1,snapshot:previous.source.id,parent:base,
      baseline:previous.version.baseline??base,operation:"branch",plan}).returning({id:revision.id});
    await tx.insert(run).values({org,actor,id:job,revision:r.id,engine:engineVersion,runtime:process.version+" / "+process.platform+" / "+process.arch,digest:fingerprint});
    return {revision:r.id,job,status:"queued",dispatch:{org,actor,id:job}};
  });
}

const commands=z.discriminatedUnion("action",[
  z.strictObject({action:z.enum(["baseline","edit","branch","duplicate"]),version:z.uuid().optional(),plan:schema}),
  z.strictObject({action:z.enum(["archive","restore"]),version:z.uuid()}),
  z.strictObject({action:z.literal("rebase"),version:z.uuid(),onto:z.uuid()}),
  z.strictObject({action:z.literal("run"),version:z.uuid(),id:z.uuid(),replay:z.uuid().optional()}),
  z.strictObject({action:z.enum(["cancel","resume"]),id:z.uuid()}),
]);
type Outcome = {version?:string; job?:string; dispatch?:{org:string; actor:string; id:string}};

export function command(org:string,body:unknown):Promise<Outcome> {
  const parsed=commands.safeParse(body);
  if(!parsed.success) throw new Problem(parsed.error.issues.map(i=>i.path.join(".")+" "+i.message).join(" · "));
  const input=parsed.data;
  return authorized(org,"simulation.write",async(tx,{userId:actor})=>{
    await tx.execute(sql`select set_config('app.simulation_only','yes',true)`);
    if(input.action==="cancel" || input.action==="resume") {
      const match=and(eq(run.org,org),eq(run.id,input.id),inArray(run.status,["queued","running"]));
      if(input.action==="cancel") {
        const rows=await tx.update(run).set({status:"cancelled",finished:new Date(),lease:null,expires:null})
          .where(match).returning({id:run.id});
        if(!rows.length) throw new Problem("Run already finished or unavailable");
        return {job:input.id};
      }
      const [job]=await tx.select({id:run.id}).from(run).where(match);
      if(!job) throw new Problem("Run unavailable");
      return {job:job.id,dispatch:{org,actor,id:job.id}};
    }
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org},1))`);
    const previous="version" in input && input.version ? await source(tx,org,input.version):null;
    const prior=previous?.version;
    const [existing]=prior?await tx.select().from(scenario).where(and(eq(scenario.org,org),eq(scenario.id,prior.scenario))):[];
    if(input.action!=="baseline" && !existing) throw new Problem("Select an existing version");
    if(input.action==="rebase") {
      if(existing!.archived || existing!.head!==prior!.number || !prior!.baseline) throw new Problem("Select the current active branch before rebasing.");
      const {version:base}=await source(tx,org,prior!.baseline);
      const {version:target}=await source(tx,org,input.onto);
      const [head]=await tx.select().from(scenario).where(and(eq(scenario.org,org),eq(scenario.id,target.scenario)));
      if(!head || head.archived || head.head!==target.number || target.scenario!==base.scenario || target.number<=base.number || target.snapshot!==prior!.snapshot)
        throw new Problem("Select the newer current revision of the pinned baseline.");
      const merged:Record<string,unknown>={...target.plan};
      const branch=prior!.plan;
      for(const key of Object.keys({...base.plan,...branch,...target.plan}) as (keyof typeof base.plan)[]) {
        if(key==="name") { merged.name=branch.name;continue; }
        const value=(plan:typeof base.plan)=>digest([plan[key]]);
        if(value(branch)===value(base.plan)) continue;
        if(value(target.plan)!==value(base.plan) && value(target.plan)!==value(branch)) throw new Problem("Rebase conflict in "+key+". No revision saved.");
        if(branch[key]===undefined) delete merged[key]; else merged[key]=branch[key];
      }
      const checked=schema.safeParse(merged);
      if(!checked.success) throw new Problem("The merged assumptions conflict. No revision saved.");
      const number=existing!.head+1;
      await tx.update(scenario).set({head:number}).where(and(eq(scenario.org,org),eq(scenario.id,existing!.id)));
      const [saved]=await tx.insert(revision).values({org,actor,scenario:existing!.id,number,snapshot:prior!.snapshot,parent:prior!.id,
        baseline:target.id,operation:"rebase",plan:checked.data}).returning({id:revision.id});
      return {version:saved.id};
    }
    if(input.action==="archive" || input.action==="restore") {
      if(existing!.head!==prior!.number) throw new Problem("Refresh the scenario list");
      await tx.update(scenario).set({archived:input.action==="archive"?new Date():null})
        .where(and(eq(scenario.org,org),eq(scenario.id,existing!.id)));
      return {version:prior!.id};
    }
    if(input.action==="run") {
      const [retry]=await tx.select().from(run).where(and(eq(run.org,org),eq(run.id,input.id)));
      if(retry) {
        if(retry.revision!==input.version || retry.replay!==(input.replay??null)) throw new Problem("Run key already used");
        return {job:retry.id};
      }
      if(existing!.archived && !input.replay) throw new Problem("Restore before running");
      let engine=engineVersion;
      if(input.replay) {
        const original=await savedInputs(tx,org,input.replay);
        if(original.job.revision!==input.version) throw new Problem("Replay must use original version");
        engine=original.job.engine;
      }
      const [live]=await tx.select({id:run.id,engine:run.engine,replay:run.replay}).from(run).where(and(eq(run.org,org),eq(run.revision,input.version),inArray(run.status,["queued","running"])));
      if(live && (live.engine!==engine || live.replay!==(input.replay??null))) throw new Problem("Wait for the active run before launching another replay or engine version");
      if(live) return {job:live.id};
      const fingerprint=runDigest(previous!.source.digest,prior!.plan,engine);
      await tx.insert(run).values({org,actor,id:input.id,revision:input.version,engine,
        runtime:process.version+" / "+process.platform+" / "+process.arch,digest:fingerprint,replay:input.replay});
      return {job:input.id,dispatch:{org,actor,id:input.id}};
    }
    if(!("plan" in input)) throw new Problem("Unknown command");
    if(existing?.archived) throw new Problem("Restore this scenario first");
    let snapshotId:string;
    const plan=input.plan;
    if(input.action==="baseline") {
      if(prior) throw new Problem("A fresh baseline cannot have a parent");
      const facts=await activeFacts(tx,org);
      if(!facts.some(r=>r.kind==="item" && r.values.code===plan.item)) throw new Problem("Choose a current factual item");
      const [created]=await tx.insert(snapshot).values({org,actor,facts,digest:digest(facts)}).returning({id:snapshot.id});
      snapshotId=created.id;
    } else {
      snapshotId=prior!.snapshot;
      if(!previous!.source.facts.some(r=>r.kind==="item" && r.values.code===plan.item)) throw new Problem("Item is outside the pinned snapshot");
    }
    let scenarioId:string,number=1;
    if(input.action==="edit") {
      if(existing!.head!==prior!.number) throw new Problem("A newer version exists. Reload or branch.");
      number=existing!.head+1;
      scenarioId=existing!.id;
      await tx.update(scenario).set({head:number}).where(and(eq(scenario.org,org),eq(scenario.id,scenarioId)));
    } else {
      const [created]=await tx.insert(scenario).values({org,actor}).returning({id:scenario.id});
      scenarioId=created.id;
    }
    const [saved]=await tx.insert(revision).values({org,actor,scenario:scenarioId,number,snapshot:snapshotId,
      parent:prior?.id,baseline:input.action==="edit"?prior?.baseline:prior?.baseline??prior?.id,
      operation:input.action,plan:input.action==="duplicate"?{...prior!.plan,name:plan.name}:plan}).returning({id:revision.id});
    return {version:saved.id};
  });
}
