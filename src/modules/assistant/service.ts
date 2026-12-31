import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { authorized, Denied, type Transaction } from "@/server/auth/access";
import { assistantEvent as events, assistantThread as threads } from "@/server/db/assistant";
import { DecisionProblem } from "@/modules/decision/application/service";
import { AnalysisProblem } from "@/modules/decision/domain/analysis";
import { ReportProblem } from "@/modules/bi/domain/report";
import { Problem, RunUnavailable } from "@/modules/sim/application/service";
import { planIntent, providerState, ProviderProblem } from "./provider";
import { executeTool } from "./tools";
import { type Intent } from "./intents";
import { resolveReference } from "./context";
import { isPersian } from "./language";
import { persianAnswer } from "./persian-answer";

export class AssistantProblem extends Error {constructor(message:string,readonly status=400){super(message);}}
const input=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("ask"),thread:z.uuid().optional(),message:z.string().trim().min(1).max(4000)}),
  z.strictObject({action:z.enum(["confirm","continue"]),thread:z.uuid(),event:z.uuid()}),
]);
export type AssistantEvent={id:string;kind:"user"|"evidence"|"clarification"|"preview"|"error"|"audit";title:string;data:unknown;created:string;next:"confirm"|"continue"|null};
function scoped(org:string,actor:string,thread:string){return and(eq(events.org,org),eq(events.actor,actor),eq(events.thread,thread));}
async function requireThread(tx:Transaction,org:string,actor:string,id:string){
  const [found]=await tx.select({id:threads.id}).from(threads).where(and(eq(threads.org,org),eq(threads.actor,actor),eq(threads.id,id)));
  if(!found)throw new AssistantProblem("Conversation unavailable in this workspace.",404);
}
export function assistantHome(org:string){return authorized(org,"workspace.read",async(tx,{userId})=>({provider:providerState(),threads:await tx.select({id:threads.id,title:threads.title}).from(threads)
  .where(and(eq(threads.org,org),eq(threads.actor,userId))).orderBy(desc(threads.created)).limit(100)}));}

export function history(org:string,thread:string){return authorized(org,"workspace.read",async(tx,{userId})=>{
  await requireThread(tx,org,userId,thread);
  const rows=await tx.select({id:events.id,kind:events.kind,title:events.title,data:events.data,next:events.next,created:events.created}).from(events)
    .where(scoped(org,userId,thread)).orderBy(desc(events.created),desc(events.id)).limit(60);
  return {thread,events:rows.reverse().map((r,i)=>({...r,created:r.created.toISOString(),next:i===rows.length-1?r.next:null}))};
});}
type Append={kind:AssistantEvent['kind'];title:string;data?:unknown;next?:AssistantEvent['next'];proposal?:unknown};
async function append(tx:Transaction,org:string,actor:string,thread:string,v:Append){
  await tx.insert(events).values({...v,id:randomUUID(),actor,org,thread,created:sql`clock_timestamp()`});
}
function hourlyLimit(){const v=Number(process.env.ASSISTANT_REQUESTS_PER_HOUR??30);if(!Number.isInteger(v)||v<1||v>1000)throw new AssistantProblem("Invalid assistant request-limit configuration.",503);return v;}
function messageFor(error:unknown){
  if(error instanceof Denied)return "Workspace permission denied for this operation.";
  if(error instanceof RunUnavailable)return "Run unavailable in this workspace.";
  if(error instanceof ProviderProblem||error instanceof Problem||error instanceof DecisionProblem||error instanceof AnalysisProblem||error instanceof ReportProblem||error instanceof AssistantProblem)return error.message;
  if(error instanceof z.ZodError)return "The proposed tool arguments did not pass validation. Specify the required inputs and try again.";
  console.error("Assistant operation failed",error instanceof Error?error.name:"Unknown");return "The operation could not be completed. Inspect the source workspace before retrying a change.";
}
export async function converse(org:string,raw:unknown){
  const c=input.parse(raw),thread=c.thread??randomUUID();
  // Commit the claim before doing I/O. Duplicate confirmations cannot execute, even across processes.
  const started=await authorized(org,"workspace.read",async(tx,{userId})=>{
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org+userId},7))`);
    if(c.thread)await requireThread(tx,org,userId,thread);
    const [usage]=await tx.select({count:sql<number>`count(*)::int`}).from(events).where(and(eq(events.org,org),eq(events.actor,userId),eq(events.kind,"audit"),sql`${events.title}='Request accepted' and ${events.created}>now()-interval '1 hour'`));
    if(usage.count>=hourlyLimit())throw new AssistantProblem("Hourly assistant request limit reached.",429);
    if(!c.thread)await tx.insert(threads).values({org,actor:userId,id:thread,title:c.action==="ask"?c.message.slice(0,100):"Conversation"});
    const [head]=await tx.select().from(events).where(scoped(org,userId,thread)).orderBy(desc(events.created),desc(events.id)).limit(1);
    if(head?.kind==="audit" && Date.now()-head.created.getTime()<120000)throw new AssistantProblem("This conversation already has an operation in progress.",409);
    let proposal:unknown=null,question="";
    if(c.action!=="ask"){
      if(!head||head.id!==c.event||head.next!==c.action||!head.proposal)throw new AssistantProblem("This step is stale or already used. Open the latest evidence.",409);
      if(c.action==="confirm" && Date.now()-head.created.getTime()>15*60_000)throw new AssistantProblem("The preview expired. Review a fresh preview before confirming.",409);
      proposal=head.proposal;
    }else{
      question=c.message;
      if(head?.kind==="clarification" && !c.message.startsWith("{")){
        const [previous]=await tx.select({title:events.title,data:events.data}).from(events).where(and(scoped(org,userId,thread),eq(events.kind,"user"))).orderBy(desc(events.created)).limit(1);
        const context=z.object({request:z.string().max(16000)}).safeParse(previous?.data);
        if(previous)question=`Previous request: ${context.success?context.data.request:previous.title}\nClarification: ${head.title}\nUser reply: ${c.message}`;
      }
      const request=question.replace(/^Previous request: ([\s\S]*?)\nClarification: [\s\S]*?\nUser reply: ([\s\S]+)$/,"$1 $2");
      if(request.length>16000)throw new AssistantProblem("This clarification chain is too long. Restate the request with its required inputs.");
      await append(tx,org,userId,thread,{kind:"user",title:c.message,...(question!==c.message?{data:{request}}:{})});
    }
    await append(tx,org,userId,thread,{kind:"audit",title:"Request accepted",data:{action:c.action,reviewedEvent:c.action==="ask"?null:c.event}});
    const priorFa=z.object({language:z.literal("fa")}).safeParse(head?.data).success;
    return {question,proposal,fa:isPersian(question)||((c.action!=="ask"||c.message.startsWith("{"))&&priorFa),evidence:head?.kind==="evidence"?head.data:null};
  });
  const record=(v:Append)=>authorized(org,"workspace.read",(tx,{userId})=>append(tx,org,userId,thread,v));
  try{
    let intent:Intent;
    if(c.action==="ask"){
      const plan=await planIntent(started.question);intent=resolveReference(plan.intent,c.message,started.evidence);
      await record({kind:"audit",title:"Validated plan",data:{intent,usage:plan.usage,model:providerState().model}});
    }else intent=started.proposal as Intent; // Server-authored proposal; executeTool revalidates the operation.
    const result=await executeTool(org,intent,c.action==="confirm");
    await record({kind:result.kind,title:started.fa?persianAnswer(intent,result):result.title,data:started.fa?{...Object.fromEntries(Object.entries(result.data??{})),language:"fa",operation:result.title}:result.data,next:result.followup?(result.kind==="preview"?"confirm":"continue"):null,proposal:result.followup});
  }catch(error){await record({kind:"error",title:messageFor(error),data:{operation:c.action}});}
  return history(org,thread);
}
