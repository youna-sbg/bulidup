"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, LayoutGrid, Menu, X, Construction } from "lucide-react";
import { useState, type ReactNode } from "react";
import { findModule, modules } from "@/application/catalog";
import { icons } from "./icons";

import { Logout } from "./logout";

export function Shell({ children, organization }: { children: ReactNode; organization: string }) {
  const path = usePathname();
  const current = findModule(path.slice(1));
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <div className="shell" onKeyDown={e => { if (e.key === "Escape") close(); }}>
      <a className="skip" href="#main">Skip to content</a>
      <aside>
        <Link className="brand" href="/" onClick={close}>
          <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
            <path fill="#224fea" d="M1 4Q1 1 4 1H16V16H1ZM1 20H16V35H4Q1 35 1 32ZM20 20H35V32Q35 35 32 35H20Z"/>
            <path fill="#79a2ff" d="M23 0L36 4L32 17L19 13Z"/>
          </svg>
          LAST PIECE
        </Link>
        <button className="toggle" aria-expanded={open} aria-controls="nav" aria-label="Toggle navigation" onClick={() => setOpen(!open)}>
          {open ? <X/> : <Menu/>}
        </button>
        <nav id="nav" aria-label="Workspace" className={open ? "open" : ""}>
          <Link href="/" aria-current={path === "/" ? "page" : undefined} onClick={close}><LayoutGrid/>Overview</Link>
          <div className="label">Modules</div>
          {modules.map(entry => {
            const Icon = icons[entry.slug];
            return <Link key={entry.slug} href={"/" + entry.slug} aria-current={current === entry ? "page" : undefined} onClick={close}><Icon/>{entry.title}</Link>;
          })}
        </nav>
        <footer><Construction size={18}/> Foundation build</footer>
      </aside>
      <div className="workspace">
        <header>
          <Link className="org" href="/organizations" title="Switch organization">{organization}</Link><ChevronRight size={15}/>
          <strong>{current?.title ?? (path === "/" ? "Overview" : "Unavailable")}</strong>
          <Logout/>
        </header>
        <main id="main">{children}</main>
      </div>
    </div>
  );
}
