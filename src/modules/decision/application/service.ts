import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { authorized, type Transaction } from "@/server/auth/access";
import { decisionRevision, decisionSource } from "@/server/db/decision";
import { rolePermission } from "@/server/db/schema";
import { shift, today } from "@/modules/bi/domain/report";
import { runChoices } from "@/modules/bi/application/service";
import { digest, savedInputs } from "@/modules/sim/application/service";
import { operatingProjection } from "@/modules/sim/domain/v1/operating";
import { engineVersion, type Inputs, type Result } from "@/modules/sim/domain/v1/types";
import { analyze, specSchema } from "../domain/analysis";
import { calculateEconomics, economicsSchema } from "../domain/economics";
import { compareFacility, fundingOptions } from "../domain/funding";
import { observe, type ActualMetric, type ComparisonWindow } from "./observations";

export class DecisionProblem extends Error {
  constructor(message:string, readonly status = 400) { super(message); }
}
const engine = "decision/1";
const command = z.strictObject({action:z.enum(["evaluate","save"]),spec:specSchema,economics:economicsSchema.nullish(),
  metric:z.enum(["revenue","operating","inventory"]).default("revenue"),id:z.uuid().optional(),expectedVersion:z.number().int().positive().optional(),
  review:z.string().regex(/^[a-f0-9]{64}$/).optional(), selected:z.string().max(120).optional(),rationale:z.string().trim().max(3000).optional()});
type Spec = z.infer<typeof specSchema>;
type Economics = z.infer<typeof economicsSchema>;
type Source = {name:string;run:string;revision:string;snapshot:string;snapshotDigest:string;inputDigest:string;engine:string;runtime:string;
  finished:string; facts:number;seed:number;plan:Inputs["plan"];scope:ComparisonWindow};
export type DecisionEvidence = {spec:Spec;metric:ActualMetric; economics:Economics|null;economicResults:ReturnType<typeof calculateEconomics>|null;
  funding?:ReturnType<typeof compareFacility>;
  analysis:ReturnType<typeof analyze>;sources:Source[];actuals:Awaited<ReturnType<typeof observe>>;selected:string|null;rationale:string;
  calculated:string;actor:string;engine:string};

export function decisionLibrary(org:string) {
  return authorized(org,"workspace.read",async(tx,ctx)=>{
    const permissions=await tx.select({id:rolePermission.permissionId}).from(rolePermission).where(and(eq(rolePermission.roleId,ctx.role),eq(rolePermission.permissionId,"decision.write")));
    const history=await tx.select({id:decisionRevision.id,version:decisionRevision.version,title:decisionRevision.title,created:decisionRevision.created})
      .from(decisionRevision).where(eq(decisionRevision.org,org)).orderBy(desc(decisionRevision.created)).limit(200);
    return {editable:!!permissions.length,history:history.map(r=>({...r,created:r.created.toISOString()})),
      runs:(await runChoices(tx,org)).filter(r=>r.status==="complete").map(r=>({id:r.id,name:`${r.name} · v${r.version} · ${r.finished}`,baseline:r.baseline}))};
  });
}

export function decisionFundingOptions(org:string,base:string) {
  return authorized(org,"workspace.read",async tx=>{
    const {inputs,job,version}=await savedInputs(tx,org,base);
    if(version.baseline!==null || job.status!=="complete" || job.engine!==engineVersion) throw new DecisionProblem("Select a completed baseline run using the supported engine.");
    return {facilities:fundingOptions(inputs)};
  });
}

async function calculate(tx:Transaction,org:string,spec:Spec,economics:Economics|null,metric:ActualMetric,pinnedEngine:string=engineVersion) {
  const sources:Source[]=[];
  const loaded=new Map<string,{inputs:Inputs;result:Result}>();
  for(const alt of spec.alternatives) {
    const {job,inputs,record,version}=await savedInputs(tx,org,alt.run);
    if(job.status!=="complete" || !job.result || !job.finished || job.engine!==pinnedEngine || ![engineVersion,"period-ledger/1"].includes(pinnedEngine)) throw new DecisionProblem("Select a complete run using the supported simulation engine.");
    if(!alt.name || job.result.gaps.length) throw new DecisionProblem("Each alternative needs a complete result without unresolved data gaps.");
    if(!sources.length && version.baseline!==null) throw new DecisionProblem("The first alternative must be a baseline run.");
    if(sources.length && sources[0].snapshot!==record.id) throw new DecisionProblem("Select scenarios branched from the same frozen baseline snapshot.");
    if(sources.some(s=>s.revision===version.id)) throw new DecisionProblem("A replay is not a distinct decision alternative. Choose distinct scenario revisions.");
    const {plan}=inputs, last=job.result.periods.at(-1);
    if(!last) throw new DecisionProblem("The selected run has no projected periods.");
    const unit=inputs.facts.find(r=>r.kind==="item" && r.values.code===plan.item)?.values.unit_of_measure;
    if(!unit) throw new DecisionProblem("The frozen catalog item has no quantity unit.");
    loaded.set(alt.run,{inputs,result:job.result});
    sources.push({name:alt.name,run:alt.run,revision:version.id,snapshot:record.id,snapshotDigest:record.digest,inputDigest:job.digest,
      engine:job.engine,runtime:job.runtime,finished:job.finished.toISOString(),facts:record.facts.length,seed:plan.seed,plan,
      scope:{from:plan.start,to:last.end,item:plan.item,variant:plan.variant,unit,currency:plan.currency,
        forecast:metric==="inventory" ? last.inventory : job.result.summary[metric]}});
  }
  return {sources,analysis:analyze(spec,loaded,pinnedEngine==="period-ledger/1"?operatingProjection:undefined),economicResults:economics ? calculateEconomics(economics) : null,
    ...(spec.funding && {funding:compareFacility(spec.funding,spec.alternatives,loaded)})};
}

function reviewKey(e:DecisionEvidence) {
  return digest({spec:e.spec,metric:e.metric,economics:e.economics,results:e.economicResults,analysis:e.analysis,sources:e.sources,actuals:e.actuals,engine:e.engine,...(e.funding && {funding:e.funding})});
}

export function decide(org:string,body:unknown,creationKey?:string) {
  const save=z.object({action:z.literal("save")}).safeParse(body).success;
  return authorized(org,save?"decision.write":"workspace.read",async(tx,ctx)=>{
    const c=command.parse(body);
    if(c.economics?.financing) throw new DecisionProblem("For financing decisions, select a frozen facility instead of supplying a hypothetical loan worksheet.");
    await tx.execute(sql`select set_config('app.simulation_only','yes',true)`);
    if(!!c.id!==!!c.expectedVersion) throw new DecisionProblem("Supply both the decision and its expected revision.");
    if(c.selected && !c.spec.alternatives.some(a=>a.name===c.selected)) throw new DecisionProblem("Choose an alternative in this decision.");
    if(c.selected && !c.rationale) throw new DecisionProblem("Record the rationale for your selection.");
    if(creationKey){
      if(!save || c.id || !z.uuid().safeParse(creationKey).success) throw new DecisionProblem("Invalid decision creation key");
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org+creationKey},2))`);
      const [prior]=await tx.select().from(decisionRevision).where(and(eq(decisionRevision.org,org),eq(decisionRevision.id,creationKey),eq(decisionRevision.version,1)));
      if(prior){
        if(prior.actor!==ctx.userId || prior.digest!==digest(prior.evidence) || reviewKey(prior.evidence)!==c.review ||
          prior.evidence.selected!==(c.selected??null) || prior.evidence.rationale!==(c.rationale??"") || digest(prior.evidence.spec)!==digest(c.spec) ||
          prior.evidence.metric!==c.metric || digest(prior.evidence.economics)!==digest(c.economics??null)) throw new DecisionProblem("Decision key already used.",409);
        return {id:creationKey,version:1,evidence:prior.evidence,review:c.review};
      }
    }
    const computed=await calculate(tx,org,c.spec,c.economics??null,c.metric);
    const baseline=computed.sources[0].scope;
    const end=shift(baseline.from,-1)<today()?shift(baseline.from,-1):today();
    const actuals=await observe(tx,org,{...baseline,from:shift(end,-29),to:end,forecast:null},c.metric);
    const evidence:DecisionEvidence={...computed,spec:c.spec,economics:c.economics??null,metric:c.metric,actuals,
      selected:c.selected||null,rationale:c.rationale??"",engine,calculated:new Date().toISOString(),actor:ctx.userId};
    const review=reviewKey(evidence);
    if(!save) return {evidence,review};
    if(c.review!==review) throw new DecisionProblem("Inputs, actuals or calculations differ from the reviewed result. Evaluate again before saving.",409);
    const id=c.id??creationKey??randomUUID();
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org+id},2))`);
    const [head]=await tx.select({version:decisionRevision.version}).from(decisionRevision).where(and(eq(decisionRevision.org,org),eq(decisionRevision.id,id))).orderBy(desc(decisionRevision.version)).limit(1);
    if(c.id && (!head || head.version!==c.expectedVersion)) throw new DecisionProblem("Revision unavailable or superseded. Open the latest revision.",409);
    const version=(head?.version??0)+1;
    await tx.insert(decisionRevision).values({org,id,version,actor:ctx.userId,title:c.spec.title,evidence,digest:digest(evidence)});
    await tx.insert(decisionSource).values(computed.sources.map(s=>({org,id,version,run:s.run})));
    return {id,version,evidence,review};
  });
}

export function readDecision(org:string,id:string,version:number,mode:"history"|"observed"|"replay") {
  return authorized(org,"workspace.read",async tx=>{
    const [row]=await tx.select().from(decisionRevision).where(and(eq(decisionRevision.org,org),eq(decisionRevision.id,id),eq(decisionRevision.version,version)));
    if(!row) throw new DecisionProblem("Decision revision unavailable in this workspace.",404);
    const e=row.evidence;
    if(digest(e)!==row.digest) throw new DecisionProblem("Decision evidence failed integrity verification.",409);
    const response={id,version,evidence:e,review:reviewKey(e)};
    if(mode==="replay") {
      if(e.engine!==engine) throw new DecisionProblem("Pinned decision engine unavailable.",409);
      const fresh=await calculate(tx,org,e.spec,e.economics,e.metric,e.sources[0].engine);
      return {...response,replayed:response.review===reviewKey({...e,...fresh})};
    }

    if(mode!=="observed") return response;
    const source=e.sources.find(s=>s.name===e.selected);
    if(!source) throw new DecisionProblem("Save a selected alternative before checking observed outcomes.");
    return {...response,observed:await observe(tx,org,source.scope,e.metric)};
  });
}

export function decisionLineage(org:string,id:string,version:number,offset:number) {
  return authorized(org,"workspace.read",async tx=>{
    const {rows:[row]}=await tx.execute<{records:{kind:string;code:string;version:number;batch:string|null;sourceRow:number|null}[];total:number}>(sql`
      with frozen as (select s.facts from decision_source d join sim_run j on (j.org,j.id)=(d.org,d.run)
        join sim_revision r on (r.org,r.id)=(j.org,j.revision) join sim_snapshot s on (s.org,s.id)=(r.org,r.snapshot)
        where d.org=${org} and d.id=${id} and d.version=${version} limit 1)
      select jsonb_array_length(facts) as total, coalesce((select jsonb_agg(jsonb_build_object('kind',v->>'kind',
        'code',v->'values'->>'code','version',v->'version','batch',v->'batch','sourceRow',v->'sourceRow') order by i)
        from generate_series(${offset}::int,least(${offset+49}::int,jsonb_array_length(facts)-1)) i
        cross join lateral (select facts->i as v) src),'[]'::jsonb) as records from frozen`);
    if(!row) throw new DecisionProblem("Decision revision unavailable in this workspace.",404);
    return {...row,offset};
  });
}
