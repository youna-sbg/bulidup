import { D, fmt } from "./calendar";
import { project } from "./project";
import { integral, type Inputs, type Result, type Stats, type Variable } from "./types";

export function generator(seed:number) {
  let state=seed>>>0;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let n=state;
    n=Math.imul(n^(n>>>15),n|1);
    n^=n+Math.imul(n^(n>>>7),n|61);
    return (((n^(n>>>14))>>>0)+0.5)/4294967296;
  };
}

export function sample(v:Variable,random:()=>number) {
  const u=random(),low=new D(v.min),high=new D(v.max),span=high.minus(low);
  let draw=low.plus(span.times(u));
  if(v.distribution==="triangular") {
    const left=new D(v.center).minus(low);
    draw=draw.lt(v.center)?low.plus(span.times(left).times(u).sqrt())
      :high.minus(span.times(span.minus(left)).times(1-u).sqrt());
  } else if(v.distribution==="normal") {
    const standard=Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*random());
    draw=new D(v.center).plus(new D(v.deviation).times(standard)).clamp(low,high);
  }
  return draw.toDecimalPlaces(integral.has(v.key)?0:6).toFixed();
}

export function statistics(samples:string[]):Stats {
  const sorted=samples.map(v=>new D(v)).sort((a,b)=>a.cmp(b));
  const percentile=(p:number)=>{
    const rank=new D(sorted.length-1).times(p).div(100);
    const i=rank.floor().toNumber(),f=rank.minus(i);
    return fmt(sorted[i].plus((sorted[i+1]??sorted[i]).minus(sorted[i]).times(f)));
  };
  return {samples,mean:fmt(sorted.reduce((sum,n)=>sum.plus(n),new D(0)).div(sorted.length)),
    median:percentile(50),p05:percentile(5),p95:percentile(95)};
}

export async function execute(input:Inputs,checkpoint:(percent:number)=>Promise<void>,calculate=project):Promise<Result> {
  const reference=calculate(input);
  const {plan}=input;
  if(reference.gaps.length || !plan.variables.length) return reference;
  const random=generator(plan.seed);
  const revenue:string[]=[],operating:string[]=[],cash:string[]=[],minimum:string[]=[];
  let breaches=0, last=Date.now();
  for(let i=0;i<plan.trials;i++) {
    const changes=[...plan.changes,...plan.variables.map(v=>({
      key:v.key,from:v.from,to:v.to,value:sample(v,random),
    }))];
    const trial=calculate({facts:input.facts,plan:{...plan,changes}});
    if(trial.gaps.length) return {...reference,gaps:trial.gaps.map(g=>"Trial "+(i+1)+" · "+g)};
    revenue.push(trial.summary.revenue); operating.push(trial.summary.operating);
    cash.push(trial.summary.cash!); minimum.push(trial.summary.minimum!);
    if(trial.summary.pressure) breaches++;
    if((i+1)%50===0 || Date.now()-last>250) {
      await checkpoint(Math.floor((i+1)*99/plan.trials));
      last=Date.now();
    }
  }
  return {...reference,uncertainty:{trials:plan.trials,revenue:statistics(revenue),operating:statistics(operating),
    cash:statistics(cash),minimum:statistics(minimum),breachPercent:fmt(new D(breaches).times(100).div(plan.trials))}};
}
