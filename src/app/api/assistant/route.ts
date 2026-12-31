import { cookies } from "next/headers";
import { z } from "zod";
import { authOrigin } from "@/server/auth";
import { Denied,selection } from "@/server/auth/access";
import { AssistantProblem,converse,history } from "@/modules/assistant/service";

const reply=(v:unknown,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req:Request){try{
  const org=(await cookies()).get(selection)?.value;if(!org)throw new Denied(401);
  if(req.headers.get("x-workspace")!==org)throw new Denied(403);
  if(req.method==="GET")return reply(await history(org,z.uuid().parse(new URL(req.url).searchParams.get("thread"))));
  if(req.headers.get("origin")!==authOrigin())throw new Denied(403);
  const bytes=Number(req.headers.get("content-length"));if(!bytes||bytes>24000)throw new AssistantProblem("Invalid assistant request size.");
  return reply(await converse(org,await req.json()));
}catch(e){
  if(e instanceof AssistantProblem || e instanceof Denied)return reply({error:e.message},e.status);
  if(e instanceof z.ZodError||e instanceof SyntaxError)return reply({error:"Invalid assistant request."},400);
  console.error("Assistant request failed",e instanceof Error?e.name:"Unknown");return reply({error:"Unable to access this conversation."},500);
}}
export {handle as GET,handle as POST};
