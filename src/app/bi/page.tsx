import { T, Ui } from "@/i18n/provider";
import Link from "next/link";
import { currentWorkspace } from "@/server/auth/access";
import { Shell } from "@/components/shell";
import { Intelligence } from "@/components/bi/dashboard";
import { dashboard } from "@/modules/bi/application/service";
import { ReportProblem } from "@/modules/bi/domain/report";

export const metadata = { title: "Business Intelligence" };

export default async function BIPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const workspace = await currentWorkspace();
  let data;
  try {
    data = await dashboard(workspace.orgId, await searchParams);
  } catch (error) {
    if (!(error instanceof ReportProblem)) throw error;
    return <Shell organization={workspace.name}><h1>{<T id={"Business Intelligence"}/>}</h1><p role="alert">{<Ui value={error.message} error/>}</p>
      <Link className="back" href="/bi">{<T id={"Reset report filters"}/>}</Link></Shell>;
  }
  return <Shell organization={workspace.name}><Intelligence data={data}/></Shell>;
}
