import { currentWorkspace } from "@/server/auth/access";
import { Shell } from "@/components/shell";
import { Simulation } from "@/components/simulation/workspace";

export const metadata = { title:"Simulation Engine" };

export default async function SimulationPage() {
  const workspace=await currentWorkspace();
  return <Shell organization={workspace.name} demo={workspace.demo}><Simulation key={workspace.orgId} org={workspace.orgId}/></Shell>;
}
