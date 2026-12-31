import { headers } from "next/headers";
import { eq,sql } from "drizzle-orm";
import { Shell } from "@/components/shell";
import { Guide } from "@/components/demo/guide";
import { authorized, choices, currentWorkspace } from "@/server/auth/access";
import { organization } from "@/server/db/schema";
import { demoEnabled } from "@/modules/demo/gate";
import { reportFilters } from "@/modules/demo/data";

export default async function GuidePage(){
  const ctx=await currentWorkspace();
  const enabled=demoEnabled(await headers());
  const exists=ctx.demo || enabled && (await choices()).some(c=>c.demo);
  const info=ctx.demo?await authorized(ctx.orgId,"workspace.read",async(tx,actor)=>{
    const [org]=await tx.select().from(organization).where(eq(organization.id,actor.orgId));
    const {rows:[stats]}=await tx.execute<{records:number;runs:number;decisions:number;baseline:string|null}>(sql`
      select (select coalesce(sum(imported),0)::int from model_batch where org_id=${ctx.orgId} and file like 'DEMO-harbor-v1-%') records,
        (select count(*)::int from sim_run where org=${ctx.orgId} and status='complete') runs,
        (select count(distinct id)::int from decision_revision where org=${ctx.orgId}) decisions,
        (select j.id from sim_run j join sim_revision r on r.id=j.revision and r.org=j.org
          where j.org=${ctx.orgId} and j.status='complete' and r.baseline is null order by j.created limit 1) baseline`);
    return {id:org.id,owner:actor.role==="owner" && org.demoOwner===actor.userId,created:org.createdAt.toISOString(),
      seed:org.demoSeed,previous:org.replaces,...stats};
  }):null;
  const params=new URLSearchParams(reportFilters);
  if(info?.baseline)params.set("run",info.baseline);
  return <Shell organization={ctx.name} demo={ctx.demo}>
    <Guide enabled={enabled} exists={exists} info={info} report={"/bi?"+params.toString()}/>
  </Shell>;
}
