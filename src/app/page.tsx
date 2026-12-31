import { T, Ui } from "@/i18n/provider";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { modules } from "@/application/catalog";
import { Hero } from "@/components/hero";
import { icons } from "@/components/icons";

import { currentWorkspace } from "@/server/auth/access";
import { Shell } from "@/components/shell";

export default async function Overview() {
  const workspace = await currentWorkspace();
  return <Shell organization={workspace.name} demo={workspace.demo}>
    <Hero label="Last Piece" title="Business Simulation & Decision Intelligence" description="Model your business, run scenarios and track actual performance alongside forecasts."/>
    <div className="section-title"><h2>{<T id={"Workspace modules"}/>}</h2><span>{<T id={"5 modules"}/>}</span></div>
    <div className="cards">
      {modules.map(entry => {
        const Icon = icons[entry.slug];
        return (
          <Link className="card" key={entry.slug} href={"/" + entry.slug}>
            <div className="card-head"><span className={"icon " + entry.slug}><Icon/></span><ArrowUpRight size={20}/></div>
            <h3>{<Ui value={entry.title}/>}</h3>
            <p>{<Ui value={entry.description}/>}</p>
          </Link>
        );
      })}
    </div>
  </Shell>;
}
