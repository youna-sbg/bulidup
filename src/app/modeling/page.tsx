import { currentWorkspace } from "@/server/auth/access";
import { Shell } from "@/components/shell";
import { Modeling } from "@/components/modeling/workspace";

export const metadata = { title:"Business Modeling" };

export default async function ModelingPage() {
  const workspace = await currentWorkspace();
  return <Shell organization={workspace.name} demo={workspace.demo}><Modeling key={workspace.orgId} org={workspace.orgId}/></Shell>;
}
