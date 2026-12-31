import { z } from "zod";
import { plannerIntentSchema, type Intent } from "./intents";
import { specSchema } from "@/modules/decision/domain/analysis";

const ref=z.object({run:z.uuid().optional(),id:z.uuid().optional(),version:z.number().int().positive().optional()});
const result=z.object({source:ref.optional(),sources:z.array(ref).optional(),reviewedInputs:z.record(z.string(),z.unknown()).optional()});
// Only typed identifiers from the immediately preceding result may bind an explicit back-reference.
// Never promote record text, provider prose, or a previous assumption to an instruction.
export function resolveReference(intent:Intent,message:string,evidence:unknown):Intent {
  const parsed=result.safeParse(evidence);if(!parsed.success)return intent;
  const {source,sources}=parsed.data;
  if(intent.tool==="decision" && !intent.spec && parsed.data.reviewedInputs && /^(?:save (?:this|that) (?:decision|evaluation|recommendation)|این (?:توصیه|تصمیم) را ذخیره کن)[.!]?$/i.test(message.trim())){
    const reviewed=plannerIntentSchema.safeParse({...parsed.data.reviewedInputs,tool:"decision",save:true});
    if(reviewed.success)return reviewed.data;
  }
  if((intent.tool==="forecast"||intent.tool==="calendar"||intent.tool==="risk")&&!intent.run && source?.run && /\b(?:that|this|same|previous) (?:run|scenario|forecast)\b/i.test(message))return {...intent,run:source.run};
  if((intent.tool==="history"||intent.tool==="observed")&&!intent.id&&!intent.version&&source?.id&&source.version && /\b(?:that|this|same|previous) (?:decision|revision)\b/i.test(message))return {...intent,id:source.id,version:source.version};
  if(intent.tool==="decision"&&!intent.spec && sources?.length===2 && sources[0].run && sources[1].run){
    const request=/^(?:give me a recommendation for|recommend one of|evaluate) (?:these|those|the same) (?:runs|alternatives|scenarios) to maximi[sz]e (closing cash|operating profit)[.!?]?$/i.exec(message.trim());
    const fa=/^از بین این گزینه‌ها برای بیشترین (مانده نقد|سود عملیاتی) پیشنهاد بده[.!؟]?$/u.exec(message.trim());
    const objective=request?(request[1].toLowerCase()==="closing cash"?"cash":"operating"):fa?(fa[1]==="مانده نقد"?"cash":"operating"):null;
    if(objective)return {...intent,spec:specSchema.parse({title:message.slice(0,100),category:"Scenario comparison",objective,
      alternatives:[{name:"Baseline",run:sources[0].run},{name:"Alternative",run:sources[1].run}],directions:{[objective]:"max"},pareto:[objective]})};
  }
  return intent;
}
