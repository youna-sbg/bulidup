import "server-only";
import Decimal from "decimal.js";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { authorized } from "@/server/auth/access";
import { readForecast, readMetricEvidence } from "@/modules/bi/application/service";
import { displayUnit, metricNames, ReportProblem } from "@/modules/bi/domain/report";
import { decide, decisionLibrary, DecisionProblem, readDecision, type DecisionEvidence } from "@/modules/decision/application/service";
import { AnalysisProblem, directions, riskFor } from "@/modules/decision/domain/analysis";
import { calculateEconomics } from "@/modules/decision/domain/economics";
import { factualLookup } from "@/modules/model/application/business";
import { catalog } from "@/modules/model/domain/catalog";
import { branchAndRun, digest, Problem, runOptions, savedInputs, scenarioChoices, scenarioInputs } from "@/modules/sim/application/service";
import { compatible, difference } from "@/modules/sim/domain/compare";
import { project } from "@/modules/sim/domain/v1/project";
import { engineVersion, schema } from "@/modules/sim/domain/v1/types";
import { dispatch } from "@/worker/simulation";
import { intentSchema, type Intent } from "./intents";

export type ToolResult = { kind:"evidence"|"clarification"|"preview"; title:string; data:unknown; followup?:Intent };
const ask = (title:string, data:unknown = {}):ToolResult => ({kind:"clarification",title,data});
const fact = (title:string,data:unknown):ToolResult => ({kind:"evidence",title,data});
const preview = (title:string,data:unknown,followup:Intent):ToolResult => ({kind:"preview",title,data,followup});
const page = <T,>(rows:T[], limit=12) => ({rows:rows.slice(0,limit), total:rows.length, more:rows.length>limit});

function sign(org:string,actor:string,payload:unknown) {
  const secret=process.env.BETTER_AUTH_SECRET;
  if(!secret || secret.length<32) throw new Error("Missing confirmation signing key");
  return createHmac("sha256",secret).update("assistant-reviewed-v1:"+digest({org,actor,payload})).digest("hex");
}

async function loadRun(org:string,id:string) {
  const {job,inputs,record,version}=await authorized(org,"workspace.read",tx=>savedInputs(tx,org,id));
  const source={run:job.id,revision:version.id,snapshot:record.id,snapshotDigest:record.digest,inputDigest:job.digest,
    baseline:version.baseline??version.id,engine:job.engine,finished:job.finished?.toISOString()??null};
  return {source,plan:inputs.plan,inputs,result:job.result,status:job.status,isBaseline:version.baseline===null};
}
function worksheet(r:ReturnType<typeof calculateEconomics>) {
  const {expedite:e,negotiation:n,financing:f}=r;
  return {
    ...(e && {expedite:{currency:e.currency,benchmark:e.benchmark,ceiling:e.accelerated.ceiling,limitingFactors:e.accelerated.limitingFactors,
      downsideCeiling:e.downside?.ceiling??null,limitation:e.limitation}}),
    ...(n && {negotiation:{currency:n.currency,side:n.side,reservation:n.reservation,meaning:n.reservationMeaning,feasibleFrom:n.feasibleFrom,feasibleTo:n.feasibleTo,
      alternatives:[n.initial,n.target,...n.alternatives].map(({name,quote,profit,feasible,reasons})=>({name,quote,profit,feasible,reasons})),limitation:n.limitation}}),
    ...(f && {financing:{currency:f.currency,totalInterest:f.totalInterest,totalFinancingCost:f.totalFinancingCost,expected:f.expected.preferred,downside:f.downside.preferred,
      incrementalFinancingPV:f.expected.incrementalFinancingPV,workingCapitalReleasedAtTrough:f.expected.workingCapitalReleasedAtTrough,limitation:f.limitation}}),
  };
}
function fundingFacts(f:NonNullable<DecisionEvidence["funding"]>){
  const ref=(r:typeof f.facility)=>({kind:r.kind,code:r.values.code,version:r.version,batch:r.batch,sourceRow:r.sourceRow});
  const path=(cash:typeof f.scenarios[number]["self"])=>({minimum:cash.minimum,ending:cash.ending,firstReserveBreach:cash.firstReserveBreach});
  return {method:f.method,discountRate:f.discountRate,currency:f.facility.values.currency,facility:ref(f.facility),installments:page(f.installments.map(ref)),repayments:page(f.repayments.map(ref)),
    scenarios:f.scenarios.map(s=>({run:s.run,name:s.name,start:s.start,end:s.end,reserve:s.reserve,schedule:page(s.schedule),interest:s.interest,fees:s.fees,
      financingCost:s.financingCost,financingPVAdvantage:s.financingPVAdvantage,preferred:s.preferred,self:path(s.self),financed:path(s.financed)}))};
}
function decisionFacts(e:DecisionEvidence) {
  const a=e.analysis;
  return {title:e.spec.title,selected:e.selected,rationale:e.rationale,calculated:e.calculated,engine:e.engine,objective:a.objective,criterion:a.criterion,
    currency:a.currency,criteria:a.criteria,recommended:a.recommended,actuals:e.actuals,
    worlds:a.worlds.map(w=>({name:w.name,frontier:w.frontier,winners:w.winners,paretoMissing:w.paretoMissing,
      alternatives:w.rows.map(r=>({name:r.name,run:r.run,value:r.metrics[a.objective],regret:r.regret,feasible:r.feasible,reasons:r.reasons.slice(0,5)}))})),
    sensitivity:page(a.sensitivity.tornado),scenarioTests:page(a.sensitivity.scenarios.map(s=>({overrides:s.overrides,winners:s.winners,reversals:s.reversals,interactions:s.interactions}))),
    risk:a.risk.map(({run,seed,trials,lossPercent,shortfallPercent,thresholds,note})=>({run,seed,trials,lossPercent,shortfallPercent,thresholds,note})),
    recovery:a.recovery.map(r=>({condition:r.condition,winners:r.winners})),
    sources:e.sources.map(({name,run,revision,snapshot,snapshotDigest,inputDigest,scope})=>({name,run,revision,snapshot,snapshotDigest,inputDigest,scope})),
    economics:e.economicResults?worksheet(e.economicResults):null,...(e.funding && {funding:fundingFacts(e.funding)})};
}

async function perform(org:string,i:Intent,confirmed:boolean):Promise<ToolResult> {
  switch(i.tool){
    case "confirmScenario": case "confirmDecision": {
      if(!confirmed) return ask("Review the proposed action and explicitly confirm it first.");
      const {seal,...payload}=i;
      const actor=await authorized(org,"workspace.read",async(_,ctx)=>ctx.userId);
      if(payload.expires<=Date.now() || !timingSafeEqual(Buffer.from(seal,"hex"),Buffer.from(sign(org,actor,payload),"hex"))) return ask("The review expired or the reviewed inputs changed. Request a new preview.");
      if(i.tool==="confirmScenario"){
        const r=await branchAndRun(org,i.revision,i.snapshotDigest,i.engine,i.plan,i.job);
        if(r.dispatch){const ticket=r.dispatch; after(()=>dispatch(ticket));}
        return {...fact("Scenario branch and simulation request",{status:r.status,source:{run:r.job,revision:r.revision,parent:i.revision,snapshotDigest:i.snapshotDigest,engine:i.engine}}),followup:{tool:"forecast",run:r.job}};
      }
      const r=await decide(org,{action:"save",spec:i.spec,economics:i.economics,metric:i.metric,selected:i.selected,rationale:i.rationale,review:i.review},i.id);
      return fact("Decision revision saved",{source:{id:r.id,version:r.version,review:r.review},...decisionFacts(r.evidence)});
    }
    case "clarify": return ask("Which business record, metric, simulation or decision should be examined?");
    case "model": {
      if(!i.entity && !i.code) return ask("Choose a business record type or exact code.",{entities:catalog.map(e=>e.key)});
      const {records:rows,more,schedule}=await factualLookup(org,i.entity,i.code);
      const refs=rows.map(r=>({kind:r.kind,code:r.values.code,version:r.version,batch:r.batch,sourceRow:r.sourceRow}));
      if(rows.length!==1) return ask(rows.length?"Choose an exact factual record.":"No matching active factual record.",{choices:refs,more});
      const r=rows[0];
      return fact("Business model record",{source:refs[0],updated:r.updated,values:Object.fromEntries(Object.entries(r.values).filter(([key])=>!["address","phone","email","website"].includes(key))),
        ...(schedule && {recordedSchedule:{currency:r.values.currency,more:schedule.more,rows:schedule.rows.map(({version,values:{code,due,principal,interest,fee}})=>({code,version,due,principal,interest,fee}))}})});
    }
    case "metric": {
      const {metric,from,to,currency,unit,cash}=i;
      if(!metric || !from || !to || !currency) return ask("Specify the metric, historical start and end dates, and currency.",{required:["metric","from","to","currency"].filter(k=>!i[k as keyof typeof i])});
      if((metric==="cashFlow" || metric==="closingCash") && !cash) return ask("Specify the factual cash asset account code.");
      const r=await readMetricEvidence(org,{metric,from,to,currency,unit,cash});
      const source={metric,from,to,currency,cash:cash??null};
      if(r.rows.length!==1) return ask(r.rows.length?"Choose one recorded unit.":"No recorded metric matches this scope.",{source,units:page(r.rows.map(x=>x.unit))});
      const row=r.rows[0];
      if(i.displayToman && (currency!=="IRR"||displayUnit(metric,row.unit)!=="IRR"))return ask("Toman display requires a monetary metric recorded in IRR.");
      const data={source:{...source,unit:row.unit},definition:metricNames[metric][1],value:row.amount,unit:displayUnit(metric,row.unit),latest:row.latest,updated:row.updated,
        assumptions:"Active factual records only, in the stated scope. Missing evidence does not establish zero or feed completeness.",
        comparison:r.comparison,alerts:r.alerts.filter(a=>a.row.unit===row.unit).map(({previous,reason})=>({previous,reason})),
        ...(i.displayToman && row.amount!==null?{toman:new (Decimal.clone({precision:64}))(row.amount).div(10).toFixed()}:{}),missing:row.missing,contributions:row.sources,sources:r.detail?.rows.slice(0,12)??[],moreSources:!!r.detail && (r.detail.more || r.detail.rows.length>12)};
      return row.amount===null?ask("The recorded inputs do not support a value for this metric.",data):fact(metricNames[metric][0],data);
    }
    case "forecast": case "risk": case "calendar": {
      if(!i.run) return ask("Choose a saved simulation run.",{choices:await runOptions(org)});
      const r=await loadRun(org,i.run),{source,plan,result,status}=r;
      if(!result) return {...fact("Simulation status",{source,status}),...((status==="queued" || status==="running") && {followup:{tool:i.tool,run:i.run}})};
      if(i.tool==="calendar") return fact("Projected commitment calendar",{source,currency:plan.currency,events:page(result.events,24),gaps:page(result.gaps)});
      if(i.tool==="risk"){
        if(!result.uncertainty || result.gaps.length) return ask("No complete saved uncertainty trials. Select a complete stochastic run.",{source,gaps:page(result.gaps)});
        const risk=riskFor({name:plan.name,run:i.run},{inputs:r.inputs,result},[],directions);
        return risk.trials?fact("Saved simulation risk",{source,currency:plan.currency,reserve:plan.reserve,...risk}):ask(risk.note,{source});
      }
      const f=await readForecast(org,i.run), {rows,...scores}=f.evaluation;
      return fact("Saved forecast and observed outcome evaluation",{source,status,currency:plan.currency,item:plan.item,variant:plan.variant,
        assumptions:{opening:plan.opening||null,reserve:plan.reserve,base:plan.base,changes:page(plan.changes),variables:page(plan.variables),frequency:plan.frequency,seed:plan.seed},
        method:"Simulation projection from the referenced frozen facts and assumptions, not a realized financial result. Gaps limit interpretation; intervals describe saved trial outcomes only.",
        from:plan.start,to:f.periods.at(-1)?.end??null,summary:f.summary,periods:page(f.periods),gaps:page(f.gaps),intervals:f.intervals,
        evaluation:{...scores,observations:page(rows)},metricEvaluation:{asOf:f.metricEvaluation.asOf,metrics:f.metricEvaluation.metrics.map(({rows,...metric})=>({...metric,observations:page(rows,3)}))},cutoff:f.inputs.cutoff,captured:f.inputs.captured});
    }
    case "compare": {
      if(!i.baseline || !i.candidate) return ask("Choose a baseline and a distinct scenario run.",{choices:await runOptions(org)});
      const [a,b]=await Promise.all([loadRun(org,i.baseline),loadRun(org,i.candidate)]),sources=[a.source,b.source];
      if(!a.result || !b.result || a.result.gaps.length || b.result.gaps.length) return ask("Both runs must be complete without unresolved gaps.",{sources,status:[a.status,b.status]});
      const left={...a.source,plan:a.plan,summary:a.result.summary},right={...b.source,plan:b.plan,summary:b.result.summary};
      if(!a.isBaseline || b.isBaseline || left.revision===right.revision || !compatible(left,right)) return ask("Select a baseline and compatible branch with matching frozen scope.",{sources});
      return fact("Scenario minus baseline",{sources,currency:a.plan.currency,from:a.plan.start,to:a.result.periods.at(-1)?.end??null,baseline:left.summary,candidate:right.summary,delta:difference(left,right)});
    }
    case "whatIf": {
      if(!i.revision) return ask("Choose a frozen scenario revision to branch.",{choices:await scenarioChoices(org)});
      if(!i.overrides) return ask("Specify one to eight absolute driver values for the new scenario.",{revision:i.revision});
      const base=await scenarioInputs(org,i.revision),keys=new Set(Object.keys(i.overrides));
      if(i.priceUnit && (!keys.has("price") || (i.priceUnit==="toman"?"IRR":i.priceUnit)!==base.plan.currency))return ask("The proposed price unit does not match the saved scenario currency.",{currency:base.plan.currency});
      const overrides=i.priceUnit==="toman"?{...i.overrides,price:new (Decimal.clone({precision:64}))(i.overrides.price!).times(10).toFixed()}:i.overrides;
      const plan=schema.parse({...base.plan,name:i.name??(base.plan.name.slice(0,90)+" what-if"),base:{...base.plan.base,...overrides},
        changes:base.plan.changes.filter(v=>!keys.has(v.key)),variables:base.plan.variables.filter(v=>!keys.has(v.key))});
      const n=(kind:string)=>base.facts.filter(f=>f.kind===kind).length,p=plan.periods;
      const workload=((base.facts.length+1)*p+n("invoice")*n("payment")+n("line")*(n("order")+n("party"))+n("expense")*n("invoice")+p*p*(8+5*n("commitment")))*(plan.variables.length?plan.trials+1:1);
      if(workload>8_000_000) return ask("This branch exceeds the assistant simulation budget. Shorten the plan or use Simulation Engine.");
      const projected=project({plan,facts:base.facts});
      const source={revision:i.revision,snapshot:base.snapshot,snapshotDigest:base.snapshotDigest,engine:engineVersion};
      if(projected.gaps.length) return ask("The proposed scenario has unresolved inputs.",{source,gaps:page(projected.gaps)});
      const actor=await authorized(org,"simulation.write",async(_,ctx)=>ctx.userId);
      const payload={tool:"confirmScenario" as const,revision:i.revision,snapshotDigest:base.snapshotDigest,engine:engineVersion,job:randomUUID(),plan,expires:Date.now()+15*60_000};
      return preview("Review new scenario branch and run",{source,plan,overrides,enteredPriceUnit:i.priceUnit,summary:projected.summary,
        method:"Deterministic preview only. For changed drivers, these absolute values replace all period changes and distributions. Confirmation creates a new branch and queues a run; the base is unchanged."},
      {...payload,seal:sign(org,actor,payload)});
    }
    case "decision": {
      if(!i.spec) return ask("Specify the decision, policy and at least two named alternatives with a baseline run first.",{choices:await runOptions(org)});
      if(i.selected && !i.rationale) return ask("Provide a rationale for the selected alternative.");
      if(i.rationale && !i.selected) return ask("Choose the alternative for this rationale.");
      const fields={spec:i.spec,economics:i.economics,metric:i.metric,selected:i.selected,rationale:i.rationale};
      const r=await decide(org,{action:"evaluate",...fields}),data={review:r.review,...decisionFacts(r.evidence)};
      if(!(i.save??!!i.selected)) return fact("Decision evaluation",{...data,reviewedInputs:fields});
      const actor=await authorized(org,"decision.write",async(_,ctx)=>ctx.userId);
      const payload={tool:"confirmDecision" as const,...fields,id:randomUUID(),review:r.review,expires:Date.now()+15*60_000};
      return preview("Review decision before saving",{...data,spec:i.spec,worksheetInputs:i.economics??null}, {...payload,seal:sign(org,actor,payload)});
    }
    case "economics": {
      if(!i.inputs) return ask("Provide an explicit expedite, negotiation or financing worksheet. No missing terms are assumed.");
      await authorized(org,"workspace.read",async()=>true);
      return fact("Decision economics worksheet",{source:{type:"user-supplied assumptions",inputDigest:digest(i.inputs),engine:"decision/1"},...worksheet(calculateEconomics(i.inputs))});
    }
    case "history": case "observed": {
      if(!i.id || !i.version){
        const rows=(await decisionLibrary(org)).history.filter(r=>!i.id || i.id===r.id);
        return i.tool==="history" && !i.id && !i.version?fact("Saved decision revisions",{revisions:page(rows)}):ask("Choose an exact saved decision and revision.",{choices:page(rows)});
      }
      const r=await readDecision(org,i.id,i.version,i.tool),source={id:i.id,version:i.version,review:r.review};
      if("observed" in r) return fact("Observed outcome for the selected alternative",{source,selected:r.evidence.selected,observed:r.observed,sources:decisionFacts(r.evidence).sources.filter(s=>s.name===r.evidence.selected)});
      return fact("Saved decision evidence",{source,...decisionFacts(r.evidence)});
    }
  }
}

export async function executeTool(org:string,intent:Intent,confirmed:boolean):Promise<ToolResult> {
  const parsed=intentSchema.safeParse(intent);
  if(!parsed.success) return ask("Invalid or unsupported tool inputs.",{fields:parsed.error.issues.slice(0,8).map(e=>e.path.join(".").slice(0,120))});
  try {return await perform(org,parsed.data,confirmed);}
  catch(error){
    if(error instanceof Problem || error instanceof ReportProblem || error instanceof DecisionProblem || error instanceof AnalysisProblem) return ask(error.message.slice(0,350));
    if(error instanceof z.ZodError) return ask("The proposed inputs are invalid.",{issues:error.issues.slice(0,6).map(e=>e.message.slice(0,100))});
    throw error;
  }
}
