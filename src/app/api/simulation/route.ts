import { after } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { authOrigin } from "@/server/auth";
import { Denied, selection } from "@/server/auth/access";
import { command, library, Problem, readSimulation, versionFacts } from "@/modules/sim/application/service";
import { dispatch } from "@/worker/simulation";

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(request:Request) {
  try {
    const org=(await cookies()).get(selection)?.value;
    if(!org) throw new Denied(401);
    if(request.headers.get("x-workspace")!==org) throw new Denied(403);
    if(request.method==="GET") {
      const params=new URL(request.url).searchParams;
      const id=params.get("run")??params.get("version");
      if(id===null) return reply(await library(org));
      if(!z.uuid().safeParse(id).success) throw new Problem("Invalid identifier");
      return reply(params.has("run")?await readSimulation(org,id):await versionFacts(org,id));
    }
    if(request.headers.get("origin")!==authOrigin()) throw new Denied(403);
    const length=Number(request.headers.get("content-length"));
    if(!length || length>100000) throw new Problem("Invalid request size");
    const {dispatch:ticket,...result}=await command(org,await request.json());
    if(ticket) after(()=>dispatch(ticket));
    return reply(result,ticket?202:200);
  } catch(error) {
    if(error instanceof Denied) return reply({error:"Check your session and organization access"},error.status);
    if(error instanceof Problem || error instanceof SyntaxError) return reply({error:error.message},400);
    console.error("Simulation request failed",error instanceof Error?error.name:"Unknown");
    return reply({error:"Unable to process the simulation request."},500);
  }
}
export {handle as GET,handle as POST};
