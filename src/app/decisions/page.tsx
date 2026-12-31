import { currentWorkspace } from "@/server/auth/access";
import { Shell } from "@/components/shell";
import { DecisionWorkspace } from "@/components/decision/workspace";
import { decisionLibrary } from "@/modules/decision/application/service";

export const metadata={title:"Risk & Decision Analysis"};
export default async function DecisionsPage() {
  const ctx=await currentWorkspace();
  return <Shell organization={ctx.name} demo={ctx.demo}><DecisionWorkspace org={ctx.orgId} {...await decisionLibrary(ctx.orgId)}/></Shell>;
}
