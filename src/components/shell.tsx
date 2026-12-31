"use client";
import { LanguageSwitch, Preferences, useText } from "@/i18n/provider";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, LayoutGrid, BookOpen, Menu, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { findModule, modules } from "@/application/catalog";
import { icons } from "./icons";

import { Logout } from "./logout";

export function Shell({ children, organization, demo=false }: { children: ReactNode; organization: string; demo?: boolean }) {
  const tr = useText();
  const path = usePathname();
  const current = findModule(path.slice(1));
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className="shell" onKeyDown={e => { if (e.key === "Escape") close(); }}>
      <a className="skip" href="#main">{tr.t("Skip to content")}</a>
      <aside>
        <Link className="brand" href="/" onClick={close}>
          <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
            <path fill="#224fea" d="M1 4Q1 1 4 1H16V16H1ZM1 20H16V35H4Q1 35 1 32ZM20 20H35V32Q35 35 32 35H20Z"/>
            <path fill="#79a2ff" d="M23 0L36 4L32 17L19 13Z"/>
          </svg>
          {tr.t("LAST PIECE")}
        </Link>
        <button className="toggle" aria-expanded={open} aria-controls="nav" aria-label={tr.t("Toggle navigation")} onClick={() => setOpen(!open)}>
          {open ? <X/> : <Menu/>}
        </button>
        <nav id="nav" aria-label={tr.t("Workspace")} className={open ? "open" : ""}>
          <Link href="/" aria-current={path === "/" ? "page" : undefined} onClick={close}><LayoutGrid/>{tr.t("Overview")}</Link>
          <div className="label">{tr.t("Modules")}</div>
          {modules.map(entry => {
            const Icon = icons[entry.slug];
            return <Link key={entry.slug} href={"/" + entry.slug} aria-current={current === entry ? "page" : undefined} onClick={close}><Icon/>{tr.ui(entry.title)}</Link>;
          })}
          <Link href="/demo-guide" aria-current={path==="/demo-guide"?"page":undefined} onClick={close}><BookOpen/>{tr.t("Learning center")}</Link>
        </nav>
        <footer><Preferences/></footer>
      </aside>
      <div className="workspace">
        <header>
          <Link className="org" href="/organizations" title={tr.t("Switch organization")}><bdi>{organization}</bdi></Link><ChevronRight size={15}/>
          <strong>{tr.ui(current?.title ?? (path === "/" ? "Overview" : path==="/demo-guide"?"Learning center":"Unavailable"))}</strong>
          <LanguageSwitch/><Logout/>
        </header>
        {demo && <div className="demo-ribbon"><b dir="ltr">DEMO</b><span>{tr.t("Synthetic records only. No real financial information.")}</span><Link href="/demo-guide">{tr.t("Learning center")}</Link></div>}
        <main id="main">{children}</main>
      </div>
    </div>
  );
}
