import { z } from "zod";
import { D, fmt } from "@/modules/sim/domain/v1/calendar";
import { project } from "@/modules/sim/domain/v1/project";
import { drivers, integral, schema, type Driver, type Inputs, type Projection, type Result } from "@/modules/sim/domain/v1/types";

export class AnalysisProblem extends Error {}
export const metricKeys = ["operating", "revenue", "cash", "minimum", "volume", "lost", "outflow", "netFlow", "workingCapital", "utilization", "shortfall", "growth", "lossProbability", "shortfallProbability", "fulfillmentPeriod"] as const;
export type Metric = typeof metricKeys[number];
export const directions: Record<Metric, "max" | "min"> = {
  operating:"max", revenue:"max", cash:"max", minimum:"max", volume:"max", lost:"min", outflow:"min",
  netFlow:"max", workingCapital:"max", utilization:"max", shortfall:"min",growth:"max",lossProbability:"min",shortfallProbability:"min",fulfillmentPeriod:"min",
};
const metric = z.enum(metricKeys);
const driver = z.enum(drivers as [Driver, ...Driver[]]);
const name = z.string().trim().min(1).max(100);
const decimal = z.string().regex(/^-?\d{1,30}(\.\d{1,6})?$/);
const value = z.string().regex(/^\d{1,15}(\.\d{1,6})?$/);
const overrides = z.partialRecord(driver,value).refine(o=>Object.keys(o).length>=1 && Object.keys(o).length<=8,"Provide one to eight driver overrides");
const intervention = z.strictObject({name,overrides});
const rule = z.strictObject({metric,op:z.enum([">=","<="]),value:decimal});
const weight = z.number().min(0).max(1_000_000);
const unique = (a:readonly string[])=>new Set(a).size===a.length;
export const specSchema = z.strictObject({
  title:name, category:name, objective:metric.default("operating"), alternatives:z.array(z.strictObject({name,run:z.uuid()})).min(2).max(8),
  funding:z.strictObject({facility:z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),discountRate:z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).refine(v=>Number(v)<=100,"Maximum opportunity rate is 100%")}).optional(),
  baseWeight:weight.default(1), conditions:z.array(intervention.extend({weight:weight.optional()})).max(6).default([]),
  constraints:z.array(rule).max(8).default([]), thresholds:z.array(rule).max(8).default([]),
  pareto:z.array(metric).min(1).max(metricKeys.length).default(["operating","minimum","lost"]),
  directions:z.partialRecord(metric,z.enum(["max","min"])).default({}),
  criterion:z.enum(["minimaxRegret","maximin","maximax","laplace","weighted"]).default("minimaxRegret"),
  sensitivity:z.array(z.strictObject({key:driver,low:value,high:value})).max(3).default([]),
  breakEvenTarget:decimal.default("0"), recovery:z.array(intervention).max(4).default([]),
}).superRefine((s,ctx)=>{
  const issue=(message:string)=>ctx.addIssue({code:"custom",message});
  if(!unique(s.alternatives.map(a=>a.run)) || !unique(s.alternatives.map(a=>a.name))) issue("Choose distinct alternative names and runs");
  if(!unique(["Base",...s.conditions.map(c=>c.name)]) || !unique(["No action",...s.recovery.map(r=>r.name)])) issue("Condition and recovery names must be distinct, including built-in names");
  if(!unique(s.sensitivity.map(a=>a.key)) || !unique(s.pareto)) issue("Choose distinct sensitivity drivers and Pareto metrics");
  if(s.criterion==="weighted" && (s.conditions.some(c=>c.weight===undefined) || (!s.baseWeight && !s.conditions.some(c=>c.weight)))) issue("Weighted criterion needs explicit weights with a positive total");
  if(s.recovery.length && !s.conditions.length) issue("Choose a condition for recovery analysis");
  const check=(key:Driver,v:string)=>{
    if(!value.safeParse(v).success) return;
    const d=new D(v);
    if((key==="discount" && d.gt(100)) || (key==="resourceUse" && d.isZero()) || (integral.has(key) && (!d.isInteger() || d.gt(36500)))) issue(`Invalid ${key} driver value`);
  };
  for(const c of [...s.conditions,...s.recovery]) for(const [k,v] of Object.entries(c.overrides)) check(k as Driver,v);
  for(const r of s.sensitivity){
    check(r.key,r.low);check(r.key,r.high);
    if(value.safeParse(r.low).success && value.safeParse(r.high).success && new D(r.low).gte(r.high)) issue("Sensitivity low must be below high");
  }
});
type Spec = z.infer<typeof specSchema>;
type Rule = Spec["constraints"][number];
type Changes = Partial<Record<Driver,string>>;
type Source = {inputs:Inputs; result:Result};
type Metrics = Record<Metric,string|null>;
type Row = {name:string;run:string;metrics:Metrics;complete:boolean;feasible:boolean;reasons:string[];regret:string|null};
const satisfies=(v:string,r:Rule)=>r.op===">="?new D(v).gte(r.value):new D(v).lte(r.value);
function summarize(p:Projection,reserve:string):Metrics {
  const periods=p.periods;
  const sum=(k:"volume"|"lost"|"inflow"|"outflow")=>periods.reduce((s,v)=>s.plus(v[k]),new D(0));
  const capacity=periods.every(r=>r.capacity!==null)?periods.reduce((s,r)=>s.plus(r.capacity!),new D(0)):null;
  const volume=sum("volume"), out=sum("outflow");
  return {revenue:p.summary.revenue,operating:p.summary.operating,cash:p.summary.cash,minimum:p.summary.minimum,
    volume:volume.toFixed(),lost:sum("lost").toFixed(),outflow:fmt(out),netFlow:fmt(sum("inflow").minus(out)),
    fulfillmentPeriod:volume.gt(0)?periods.reduce((total,p,i)=>total.plus(new D(p.volume).times(i+1)),new D(0)).div(volume).toFixed():null,
    workingCapital:periods.at(-1)?.workingCapital??null,utilization:capacity?.gt(0)?fmt(volume.div(capacity).times(100)):null,
    shortfall:p.summary.minimum===null?null:fmt(D.max(0,new D(reserve).minus(p.summary.minimum))),lossProbability:null,shortfallProbability:null,
    growth:periods.length>=2 && new D(periods[0].revenue).gt(0)?fmt(new D(periods.at(-1)!.revenue).div(periods[0].revenue).minus(1).times(100)):null};
}

export function riskFor(a:Spec["alternatives"][number],source:Source,rules:Rule[],direction:Record<Metric,"max"|"min">) {
  const {plan}=source.inputs, u=source.result.uncertainty;
  const keys=["operating","revenue","cash","minimum"] as const;
  const valid=!!u && !source.result.gaps.length && plan.variables.length>0 && u.trials===plan.trials && Number.isInteger(u.trials) && u.trials>=2 && u.trials<=5000 && keys.every(k=>u[k]?.samples.length===u.trials);
  const probability=(count:number)=>fmt(new D(count).times(100).div(u!.trials));
  const distributions=valid?keys.map(metric=>{
    const stats=u[metric],sorted=stats.samples.map(v=>new D(v)).sort((a,b)=>a.cmp(b));
    const low=sorted[0], high=sorted.at(-1)!,bins=low.eq(high)?1:10, width=high.minus(low).div(bins);
    const histogram=Array.from({length:bins},(_,i)=>({from:low.plus(width.times(i)).toFixed(),to:low.plus(width.times(i+1)).toFixed(),count:0}));
    for(const x of sorted) histogram[width.isZero()?0:Math.min(bins-1,x.minus(low).div(width).floor().toNumber())].count++;
    const n=Math.floor(sorted.length*0.05);
    const tail=direction[metric]==="max"?sorted.slice(0,n):sorted.slice(-n);
    return {metric,p05:stats.p05,p50:stats.median,p95:stats.p95,samples:sorted.length,histogram,
      tailMean:n>=5?fmt(tail.reduce((s,v)=>s.plus(v),new D(0)).div(n)):null};
  }):[];
  return {...a,trials:valid?u.trials:0,seed:plan.seed,
    lossPercent:valid?probability(u.operating.samples.filter(v=>new D(v).lt(0)).length):null,
    shortfallPercent:valid?probability(u.minimum.samples.filter(v=>new D(v).lt(plan.reserve)).length):null,
    thresholds:rules.map(r=>{
      const key=keys.find(k=>k===r.metric);
      const samples=!valid?null:key?u[key].samples:r.metric==="shortfall"?u.minimum.samples.map(v=>D.max(0,new D(plan.reserve).minus(v)).toFixed()):
        r.metric==="netFlow" && plan.opening!==""?u.cash.samples.map(v=>new D(v).minus(plan.opening).toFixed()):null;
      const hits=samples?samples.filter(v=>satisfies(v,r)).length:null;
      return {...r,hits,percent:hits===null?null:probability(hits)};
    }),distributions,note:valid?"Saved base-run trials only; thresholds are inclusive. Tail mean uses the worst 5% (at least five draws). Changed conditions have no estimated probabilities.":"No complete saved Monte Carlo sample; probabilities unavailable."};
}

export function projectionWork({facts,plan}:Inputs) {
  const counts=new Map<string,number>();
  for(const f of facts) counts.set(f.kind,(counts.get(f.kind)??0)+1);
  const n=(k:string)=>counts.get(k)??0, p=plan.periods;
  return (1+facts.length)*p+n("invoice")*n("payment")+n("line")*(n("order")+n("party"))+n("expense")*n("invoice")+p*p*(8+5*n("commitment"))+n("installment")*(plan.earlyRepayments?.length??0);
}

export function analyze(spec:Spec,sources:Map<string,Source>,reproject=project) {
  const s=specSchema.parse(spec), obj=s.objective, dir={...directions,...s.directions};
  const list=s.alternatives.map(a=>{
    const source=sources.get(a.run);
    if(!source) throw new AnalysisProblem(`Missing saved run: ${a.name}`);
    return {...a,...source};
  });
  const first=list[0].inputs.plan;
  for(const a of list){
    const p=schema.parse(a.inputs.plan);
    if(!(["start","periods","frequency","currency","item","variant","opening"] as const).every(k=>p[k]===first[k])) throw new AnalysisProblem("Incompatible horizons, currency, item/variant or opening cash");
    if(a.result.periods.length!==p.periods) throw new AnalysisProblem("Incomplete saved projection");
  }
  const risk=list.map(a=>riskFor({name:a.name,run:a.run},a,s.thresholds,dir));
  const costs=new Map(list.map(a=>[a.run,projectionWork(a.inputs)] as const));
  let evaluations=0,periods=0,work=0;
  const cache=new Map<string,Row>();
  const row=(a:typeof list[number],changes:Changes):Row=>{
    const keys=Object.keys(changes).sort() as Driver[];
    const id=a.run+JSON.stringify(keys.map(k=>[k,changes[k]]));
    const cached=cache.get(id); if(cached) return {...cached};
    const p=a.inputs.plan;
    let result:Projection=a.result;
    if(keys.length){
      evaluations++; periods+=p.periods; work+=costs.get(a.run)!;
      if(evaluations>256 || periods>12000 || work>2_000_000) throw new AnalysisProblem("Analysis evaluation budget exceeded; reduce ranges, alternatives, horizon or conditions");
      const plan=schema.parse({...p,base:{...p.base,...changes},changes:p.changes.filter(c=>!keys.includes(c.key))});
      result=reproject({plan,facts:a.inputs.facts});
    }
    const metrics=summarize(result,p.reserve),reasons=result.gaps.slice(0,10);
    if(result.gaps.length>10) reasons.push(`${result.gaps.length-10} additional source gaps`);
    if(!keys.length){const saved=risk.find(r=>r.run===a.run)!;metrics.lossProbability=saved.lossPercent;metrics.shortfallProbability=saved.shortfallPercent;}
    if(metrics[obj]===null) reasons.push(`Missing objective: ${obj}`);
    for(const r of s.constraints) if(metrics[r.metric]===null || !satisfies(metrics[r.metric]!,r)) reasons.push(`Requires ${r.metric} ${r.op} ${r.value}`);
    const out={name:a.name,run:a.run,metrics,reasons,complete:result.gaps.length===0,feasible:!reasons.length,regret:null};
    cache.set(id,out);return {...out};
  };
  const compare=(a:string,b:string,k:Metric=obj)=>new D(a).cmp(b)*(dir[k]==="max"?1:-1);
  const rank=(rows:Row[])=>{
    const feasible=rows.filter(r=>r.feasible);
    const best=feasible.reduce<string|null>((v,r)=>v===null || compare(r.metrics[obj]!,v)>0?r.metrics[obj]!:v,null);
    for(const r of feasible) r.regret=new D(best!).minus(r.metrics[obj]!).abs().toFixed();
    return {best,winners:feasible.filter(r=>new D(r.regret!).isZero()).map(r=>r.name)};
  };
  const worlds=[{name:"Base",overrides:{},weight:s.baseWeight},...s.conditions].map(c=>{
    const rows=list.map(a=>row(a,c.overrides)),res=rank(rows);
    const complete=rows.filter(r=>r.feasible && s.pareto.every(k=>r.metrics[k]!==null));
    const dominates=(other:Row,r:Row)=>s.pareto.every(k=>compare(other.metrics[k]!,r.metrics[k]!,k)>=0) && s.pareto.some(k=>compare(other.metrics[k]!,r.metrics[k]!,k)>0);
    const frontier=complete.filter(r=>!complete.some(other=>dominates(other,r))).map(r=>r.name);
    const paretoMissing=rows.filter(r=>r.feasible && !complete.includes(r)).map(r=>({name:r.name,metrics:s.pareto.filter(k=>r.metrics[k]===null)}));
    return {name:c.name,weight:c.weight??null,rows,...res,frontier,paretoMissing};
  });
  const criteria=list.map((a,i)=>{
    const rows=worlds.map(w=>w.rows[i]),eligible=rows.every(r=>r.feasible);
    if(!eligible) return {name:a.name,eligible,minimaxRegret:null,maximin:null,maximax:null,laplace:null,weighted:null};
    const values=rows.map(r=>new D(r.metrics[obj]!));
    const sum=values.reduce((v,n)=>v.plus(n),new D(0)),weights=worlds.reduce((v,w)=>v.plus(w.weight??0),new D(0));
    return {name:a.name,eligible,minimaxRegret:D.max(...rows.map(r=>r.regret!)).toFixed(),
      maximin:(dir[obj]==="max"?D.min(...values):D.max(...values)).toFixed(),maximax:(dir[obj]==="max"?D.max(...values):D.min(...values)).toFixed(),
      laplace:sum.div(values.length).toFixed(),weighted:weights.gt(0) && worlds.every(w=>w.weight!==null)?values.reduce((v,n,i)=>v.plus(n.times(worlds[i].weight!)),new D(0)).div(weights).toFixed():null};
  });
  const eligible=criteria.filter(c=>c[s.criterion]!==null);
  const scores=eligible.map(c=>c[s.criterion]!);
  const bestScore=scores.length?(s.criterion==="minimaxRegret" || dir[obj]==="min"?D.min(...scores):D.max(...scores)):null;
  const recommended=eligible.filter(c=>bestScore?.eq(c[s.criterion]!)).map(c=>c.name);

  const scenarios:Array<{overrides:Changes;rows:Row[];winners:string[];reversals:string[];interactions:Record<string,string|null>}>=[];
  const sweep=(overrides:Changes)=>{
    const rows=list.map(a=>row(a,overrides)),{winners}=rank(rows),reversals:string[]=[];
    const base=worlds[0].rows;
    for(let i=0;i<rows.length;i++) for(let j=0;j<i;j++) if([rows[i],rows[j],base[i],base[j]].every(r=>r.feasible) && compare(base[i].metrics[obj]!,base[j].metrics[obj]!)*compare(rows[i].metrics[obj]!,rows[j].metrics[obj]!)<0) reversals.push(`${base[j].name} / ${base[i].name}`);
    const keys=Object.keys(overrides) as Driver[];
    const interactions=Object.fromEntries(list.map((a,i)=>{
      const separate=keys.map(k=>row(a,{[k]:overrides[k]}));
      if(keys.length<2 || [base[i],rows[i],...separate].some(r=>r.reasons.length)) return [a.name,null];
      const b=new D(base[i].metrics[obj]!);
      return [a.name,new D(rows[i].metrics[obj]!).minus(b).minus(separate.reduce((v,r)=>v.plus(new D(r.metrics[obj]!).minus(b)),new D(0))).toFixed()];
    }));
    scenarios.push({overrides,rows,winners,reversals,interactions});
  };
  const tornado=s.sensitivity.flatMap(range=>{
    const {key,low,high}=range;
    sweep({[key]:low});sweep({[key]:high});
    return list.map(a=>{
      const outcome=(value:string)=>{const r=row(a,{[key]:value});return r.feasible?r.metrics[obj]:null;};
      const lowOutcome=outcome(low),highOutcome=outcome(high);
      let breakEven:{low:string;high:string}|null=null,impact:string|null=null,slope:string|null=null;
      if(lowOutcome!==null && highOutcome!==null){
        const diff=new D(highOutcome).minus(lowOutcome),target=new D(s.breakEvenTarget);
        impact=diff.abs().toFixed();slope=diff.div(new D(high).minus(low)).toFixed();
        let lo=new D(low),hi=new D(high);const sign=new D(lowOutcome).cmp(target),endSign=new D(highOutcome).cmp(target);
        if(!sign || !endSign){const hit=!sign?low:high;breakEven={low:hit,high:hit};}
        else if(sign!==endSign){
          breakEven={low,high};
          for(let i=0;i<8;i++){
            const mid=lo.plus(hi).div(2).toDecimalPlaces(integral.has(key)?0:6);
            if(mid.eq(lo) || mid.eq(hi)) break;
            const v=outcome(mid.toFixed()); if(v===null){breakEven=null;break;}
            const side=new D(v).cmp(target);
            if(side===sign) lo=mid;else hi=mid;
            if(!side) lo=mid;
            breakEven={low:lo.toFixed(),high:hi.toFixed()};if(!side) break;
          }
        }
      }
      return {name:a.name,key,low,high,lowOutcome,highOutcome,impact,slope,breakEven};
    });
  }).sort((a,b)=>a.impact===null?Number(b.impact!==null):b.impact===null?-1:new D(b.impact).cmp(a.impact));
  if(s.sensitivity.length>=2) for(let mask=0;mask<2**s.sensitivity.length;mask++) sweep(Object.fromEntries(s.sensitivity.map((v,i)=>[v.key,mask&(1<<i)?v.high:v.low])));
  const recovery=s.conditions.map((c,i)=>{
    const actions=[{name:"No action",overrides:{}},...s.recovery];
    const rows=actions.flatMap(action=>list.map((a,j)=>{
      const r=row(a,{...c.overrides,...action.overrides}),original=worlds[i+1].rows[j];
      const value=r.metrics[obj],before=original.metrics[obj];
      return {...r,name:JSON.stringify([a.name,action.name]),alternative:a.name,action:action.name,
        delta:value!==null && before!==null && r.complete && original.complete?new D(value).minus(before).toFixed():null};
    }));
    const {winners}=rank(rows);
    return {condition:c.name,original:worlds[i+1].winners,winners,rows};
  });
  return {worlds,criteria,recommended,risk,sensitivity:{tornado,scenarios},recovery,
    directions:dir,objective:obj,criterion:s.criterion,currency:first.currency,evaluations,baseline:list[0].name};
}
