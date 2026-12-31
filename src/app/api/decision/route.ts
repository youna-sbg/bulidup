import { cookies } from "next/headers";
import { z } from "zod";
import { authOrigin } from "@/server/auth";
import { Denied, selection } from "@/server/auth/access";
import { RunUnavailable } from "@/modules/sim/application/service";
import { AnalysisProblem } from "@/modules/decision/domain/analysis";
import { decide, decisionFundingOptions, decisionLineage, DecisionProblem, readDecision } from "@/modules/decision/application/service";

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(request:Request) {
  try {
    const org=(await cookies()).get(selection)?.value;
    if(!org) throw new Denied(401);
    if(request.headers.get("x-workspace")!==org) throw new Denied(403);
    if(request.method==="GET") {
      const p=new URL(request.url).searchParams;
      if(p.has("fundingRun")) return reply(await decisionFundingOptions(org,z.uuid().parse(p.get("fundingRun"))));
      const id=z.uuid().parse(p.get("id")),version=z.coerce.number().int().positive().parse(p.get("version"));
      if(p.get("lineage")==="1") return reply(await decisionLineage(org,id,version,z.coerce.number().int().min(0).max(10000000).parse(p.get("offset")??0)));
      return reply(await readDecision(org,id,version,
        p.get("observed")==="1"?"observed":p.get("replay")==="1"?"replay":"history"));
    }
    if(request.headers.get("origin")!==authOrigin()) throw new Denied(403);
    const size=Number(request.headers.get("content-length"));
    if(!size || size>128000) throw new DecisionProblem("Invalid decision request size.");
    return reply(await decide(org,await request.json()));
  } catch(error) {
    if(error instanceof Denied) return reply({error:"Check your session and workspace permissions."},error.status);
    if(error instanceof DecisionProblem) return reply({error:error.message},error.status);
    if(error instanceof AnalysisProblem) return reply({error:error.message},400);
    if(error instanceof RunUnavailable) return reply({error:"Saved run unavailable in this workspace."},400);
    if(error instanceof z.ZodError) return reply({error:error.issues.map(i=>`${i.path.join(".")}: ${i.message}`).join("; ")},400);
    if(error instanceof SyntaxError) return reply({error:"Invalid decision JSON."},400);
    console.error("Decision request failed",error instanceof Error?error.name:"Unknown");
    return reply({error:"Unable to process this decision."},500);
  }
}
export { handle as GET, handle as POST };
