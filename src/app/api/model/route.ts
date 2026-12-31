import { cookies } from "next/headers";
import { authOrigin } from "@/server/auth";
import { Denied, selection } from "@/server/auth/access";
import { Invalid, readWorkspace, runCommand } from "@/modules/model/application/business";

async function handle(request: Request) {
  try {
    const org = (await cookies()).get(selection)?.value;
    if (!org) throw new Denied(401);
    if (request.headers.get("x-workspace") !== org) throw new Denied(403);
    if (request.method === "GET") return Response.json(await readWorkspace(org), {headers:{"Cache-Control":"private, no-store"}});
    if (request.headers.get("origin") !== authOrigin()) throw new Denied(403);
    const size = Number(request.headers.get("content-length"));
    if (!size || size > 1100000) throw new Invalid("Invalid request size");
    const form = await request.formData();
    const file = form.get("file");
    const result = await runCommand(org,JSON.parse(String(form.get("command"))),file instanceof File ? file : undefined);
    return Response.json(result);
  } catch (error) {
    if (error instanceof Denied) return Response.json({ error:"Access denied. Check your organization and session." },{status:error.status});
    if (error instanceof Invalid || error instanceof SyntaxError)
      return Response.json({error:error instanceof Invalid ? error.message : "Invalid command"},{status:400});
    console.error("Business model request failed", error instanceof Error ? error.name : "Error");
    return Response.json({error:"Unable to process this request. Reload and retry."},{status:500});
  }
}

export { handle as GET, handle as POST };
