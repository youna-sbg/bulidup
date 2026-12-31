import { NextResponse } from "next/server";
import { z } from "zod";
import { authOrigin } from "@/server/auth";
import { Denied, selection } from "@/server/auth/access";
import { demoEnabled } from "@/modules/demo/gate";
import { setupDemo } from "@/modules/demo/service";

const input=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("open")}),
  z.strictObject({action:z.literal("reset"),target:z.uuid(),confirm:z.string()})
]);
export async function POST(request:Request){
  const headers=request.headers;
  if(!demoEnabled(headers))return new Response(null,{status:404});
  if(headers.get("origin")!==authOrigin() || !headers.get("content-type")?.startsWith("application/json"))
    return new Response(null,{status:403});
  const parsed=input.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const cmd=parsed.data;
  if(cmd.action==="reset" && cmd.confirm!=="RESET "+cmd.target)return new Response(null,{status:400});
  try{
    const result=await setupDemo(headers,cmd.action==="reset"?cmd.target:null);
    const response=NextResponse.json(result,{headers:{"Cache-Control":"private,no-store"}});
    response.cookies.set(selection,result.orgId,{path:"/",httpOnly:true,sameSite:"lax",secure:authOrigin().startsWith("https:")});
    return response;
  }catch(error){
    if(error instanceof Denied)return new Response(null,{status:error.status});
    const code=(error as {cause?:{code?:string}})?.cause?.code;
    if(code==="42501")return new Response(null,{status:403});
    console.error("Local demo rolled back",code??(error instanceof Error?error.message.slice(0,180):"unknown"));
    return new Response(null,{status:code==="42883"?503:500});
  }
}
