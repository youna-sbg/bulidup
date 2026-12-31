import { AssistantWorkspace } from "@/components/assistant/workspace";
import { Shell } from "@/components/shell";
import { assistantHome } from "@/modules/assistant/service";
import { currentWorkspace } from "@/server/auth/access";

export const metadata = { title: "AI Decision Assistant" };

export default async function AssistantPage() {
  const { name, orgId } = await currentWorkspace();
  const home = await assistantHome(orgId);
  return <Shell organization={name}><AssistantWorkspace key={orgId} org={orgId} {...home} /></Shell>;
}
