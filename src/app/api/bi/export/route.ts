import { cookies } from "next/headers";
import { Denied, selection } from "@/server/auth/access";
import { downloadReport } from "@/modules/bi/application/service";
import { ReportProblem } from "@/modules/bi/domain/report";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const org = (await cookies()).get(selection)?.value;
    if (!org) throw new Denied(401);
    const params = new URL(request.url).searchParams;
    if (params.has("workspace") && params.get("workspace") !== org) throw new Denied(403);
    const { body, auditId, filename } = await downloadReport(org, params);
    return new Response(body, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "X-Export-Id": auditId,
      "Content-Disposition": `attachment; filename="${filename}"` } });
  } catch (error) {
    if (error instanceof Denied) return Response.json({ error: "Check your session and organization access" }, { status: error.status, headers });
    if (error instanceof ReportProblem) return Response.json({ error: error.message }, { status: 400, headers });
    console.error("BI export failed", error instanceof Error ? error.name : "Unknown");
    return Response.json({ error: "Unable to export business intelligence." }, { status: 500, headers });
  }
}
