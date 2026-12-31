import { T } from "@/i18n/provider";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { findModule } from "@/application/catalog";
import { currentWorkspace } from "@/server/auth/access";
import { Shell } from "@/components/shell";
import { Hero } from "@/components/hero";

type Props = { params: Promise<{ module: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: findModule((await params).module)?.title };
}

export default async function ModulePage({ params }: Props) {
  const entry = findModule((await params).module);
  if (!entry) notFound();
  const workspace = await currentWorkspace();
  return <Shell organization={workspace.name} demo={workspace.demo}>
    <Hero label="Module preview" title={entry.title} description={entry.description}/>
    <div className="section-title"><h2>{<T id={"Planned capabilities"}/>}</h2></div>
    <p>{<T id={"These features are in development and unavailable in this build."}/>}</p>
    <ol>{entry.planned.map(name => <li key={name}>{name}</li>)}</ol>
    <Link className="back" href="/"><ArrowLeft size={17}/>{<T id={"Back to overview"}/>}</Link>
  </Shell>;
}
