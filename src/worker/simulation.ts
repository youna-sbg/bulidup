import "server-only";
import { randomUUID } from "node:crypto";
import { and,eq,sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import type { Transaction } from "@/server/auth/access";
import { run } from "@/server/db/simulation";
import { savedInputs, Problem } from "@/modules/sim/application/service";
import { engines } from "@/modules/sim/domain/engines";
type Ticket={org:string;actor:string;id:string};

export async function dispatch({org,actor,id}:Ticket, setup?:Transaction) {
  const token=randomUUID();
  const matches=and(eq(run.org,org),eq(run.id,id));
  const owned=and(matches,eq(run.lease,token),eq(run.status,"running"));
  const expires=sql`clock_timestamp()+interval '60 seconds'`;
  // Every short transaction re-enters the actor's forced RLS policies.
  function scoped<T>(fn:(tx:Transaction)=>Promise<T>) {
    if(setup) return fn(setup);
    return getDb().transaction(async tx=>{
      await tx.execute(sql`select set_config('app.org',${org},true),set_config('app.actor',${actor},true),set_config('app.simulation_only','yes',true)`);
      return fn(tx);
    });
  }
  try {
    const claimed=await scoped(tx=>tx.update(run).set({lease:token,expires,status:"running",started:new Date(),progress:0})
      .where(and(matches,sql`(${run.status}='queued' or (${run.status}='running' and ${run.expires}<now()))`))
      .returning({id:run.id}));
    if(!claimed.length) return;
    const {inputs,job}=await scoped(tx=>savedInputs(tx,org,id));
    const calculate=engines.get(job.engine);
    if(!calculate) throw new Problem("Pinned engine unavailable. Restore its implementation before replay.");
    const result=await calculate(inputs,async progress=>{
      await new Promise<void>(resolve=>setImmediate(resolve));
      const rows=await scoped(tx=>tx.update(run).set({progress,expires}).where(owned).returning({id:run.id}));
      if(!rows.length) throw new Error("Lease lost");
    });
    await scoped(tx=>tx.update(run).set({result,status:result.gaps.length?"incomplete":"complete",
      finished:new Date(),lease:null,expires:null,progress:100}).where(owned));
  } catch(error) {
    await scoped(tx=>tx.update(run).set({status:"failed",finished:new Date(),lease:null,expires:null,
      error:error instanceof Problem?error.message:"Calculation failed. Check the saved inputs and retry."}).where(owned));
  }
}
