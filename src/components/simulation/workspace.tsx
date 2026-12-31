"use client";
import { useText } from "@/i18n/provider";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Play, Plus, GitBranch } from "lucide-react";
import { live, type Evidence, type Library, type Version } from "@/modules/sim/application/contracts";
import { blankPlan, type Plan } from "@/modules/sim/domain/v1/types";
import { Editor, type Draft } from "./editor";
import { Comparison, Results } from "./results";
import "./simulation.css";

async function request<T>(org:string,path="",command?:object):Promise<T> {
  const response=await fetch("/api/simulation"+path,{method:command?"POST":"GET",cache:"no-store",
    headers:{"x-workspace":org,"content-type":"application/json"},body:command?JSON.stringify(command):undefined});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error||"Unable to load simulation");
  return result;
}
const describe=(e:unknown)=>e instanceof Error?e.message:"Request failed";
export function Simulation({org}:{org:string}) {
  const tr = useText();
  const [library,setLibrary]=useState<Library>();
  const [id,select]=useState("");
  const [draft,setDraft]=useState<Draft>();
  const [busy,working]=useState(false);
  const [error,fail]=useState("");
  const [focus,show]=useState("");
  const [details,setDetails]=useState<{id:string;data:Evidence}>();
  const [archived,filter]=useState(false);
  const [reload,retry]=useState(0);
  const [allRuns,expand]=useState(false);
  const running=library?.jobs.some(j=>live(j.status));
  const selected=library?.versions.find(v=>v.id===id)??library?.versions.find(v=>v.current && v.archived===archived);
  const job=library?.jobs.find(j=>j.id===focus);
  const ready=job && !live(job.status)?job.id:"";
  const pending=useRef(new Set<string>());
  const {notify}=tr;
  useEffect(()=>{
    for(const run of library?.jobs??[]){
      if(live(run.status)) continue;
      if(!pending.current.delete(run.id)) continue;
      if(run.status==="failed") notify("Run failed.","error");
      else if(run.status==="incomplete") notify("Run completed with gaps.","warning");
      else if(run.status==="complete") notify("Run completed.");
    }
  },[library,notify]);
  useEffect(()=>{
    let cancelled=false;
    const load=()=>request<Library>(org).then(data=>{if(!cancelled) setLibrary(data);})
      .catch(e=>{if(!cancelled) fail(describe(e));});
    if(!running) void load();
    const timer=running?setInterval(load,1500):undefined;
    return ()=>{cancelled=true;clearInterval(timer);};
  },[org,running,reload]);
  useEffect(()=>{
    let cancelled=false;
    if(ready) request<Evidence>(org,"?run="+ready).then(data=>{
      if(!cancelled) setDetails({id:ready,data});
    }).catch(e=>{if(!cancelled) fail(describe(e));});
    return ()=>{cancelled=true;};
  },[ready,org,reload]);
  function choose(v:Version) {
    select(v.id);show("");filter(v.archived);fail("");setDraft(undefined);
  }
  async function act(command:object) {
    working(true);fail("");
    try {
      const result=await request<{version?:string;job?:string}>(org,"",command);
      const data=await request<Library>(org);
      setLibrary(data);
      const version=data.versions.find(v=>v.id===result.version);
      if(version) choose(version);
      if(result.job) {pending.current.add(result.job);show(result.job);tr.notify("queued");}
      else tr.notify("Changes saved.");
    } catch(e) {fail(describe(e));tr.notify("Operation failed.","error");} finally {working(false);}
  }
  async function edit(action:Draft["action"]) {
    if(!library) return;
    working(true);fail("");
    try {
      const version=action==="baseline"?undefined:selected;
      const facts=version?await request<Library["facts"]>(org,"?version="+version.id):library.facts;
      const plan:Plan=version?{...version.plan}:{...blankPlan(),currency:facts.find(r=>r.kind==="profile")?.values.currency??""};
      if(action==="duplicate" || action==="branch") plan.name=(plan.name+(action==="branch"?" · branch":" · copy")).slice(0,100);
      setDraft({action,plan,version:version?.id,facts});
    } catch(e) {fail(describe(e));tr.notify("Operation failed.","error");} finally {working(false);}
  }
  const alert=error && <div role="alert" className="sim-warning">{tr.error(error)} <button onClick={()=>{fail("");retry(n=>n+1);}}>{tr.t("Reload")}</button></div>;
  const heads=library?.versions.filter(v=>v.current && v.archived===archived)??[];
  const activeRun=library?.jobs.find(j=>j.revision===selected?.id && live(j.status));
  const canWrite=library?.editable && !busy;
  const pinned=library?.versions.find(v=>v.id===selected?.baseline);
  const newer=pinned && library?.versions.find(v=>v.scenario===pinned.scenario && v.current && !v.archived && v.number>pinned.number);
  return <div className="sim">
    <Link href="/" className="back"><ArrowLeft size={16}/>{tr.t("Back to overview")}</Link>
    <div className="sim-bar">
      <div><h1>{tr.t("Simulation Engine")}</h1><p>{tr.t("Project operations and cash flow from a frozen business model.")}</p></div>
      {library?.editable && !draft && <button className="accent" disabled={busy || !library.facts.some(r=>r.kind==="item")} onClick={()=>edit("baseline")}><Plus size={17}/>{tr.t("New baseline")}</button>}
    </div>
    {!draft && alert}
    {!library && !error && <p role="status">{tr.t("Loading scenarios…")}<span className="skeleton"/><span className="skeleton"/></p>}
    {library && !library.facts.some(r=>r.kind==="item") && <div className="sim-warning">{tr.t("Add a factual product or service in")} <Link href="/modeling">{tr.t("Business Modeling")}</Link> {tr.t("before capturing a baseline.")}</div>}
    {draft && <><Editor draft={draft} busy={busy} cancel={()=>{setDraft(undefined);fail("");}}
      onSave={plan=>act({action:draft.action,version:draft.version,plan})}/>{alert}</>}
    {library && !draft && <>
      <section className="sim-panel">
        <div className="sim-bar"><h2>{tr.t("Scenarios")}</h2><button onClick={()=>{filter(!archived);select("");show("");}}>{archived?tr.t("Show active"):tr.t("Show archived")}</button></div>
        {!library.editable && <p>{tr.t("Read-only access")}</p>}
        {!heads.length && <p>{archived?tr.t("No archived scenarios."):tr.t("No scenarios yet. Start by capturing a baseline.")}</p>}
        {selected && <>
          <div className="sim-grid">
            <label>{tr.t("Scenario")}<select value={selected.scenario} onChange={e=>choose(heads.find(v=>v.scenario===e.target.value)!)}>
              {heads.map(v=><option key={v.id} value={v.scenario}>{v.plan.name} · {v.baseline?tr.t("Scenario"):tr.t("Baseline")}</option>)}
            </select></label>
            <label>{tr.t("Saved version")}<select value={selected.id} onChange={e=>choose(library.versions.find(v=>v.id===e.target.value)!)}>
              {library.versions.filter(v=>v.scenario===selected.scenario).map(v=><option key={v.id} value={v.id}>{tr.t("v")}{tr.ui(v.number)} · {tr.ui(v.operation)} · {tr.format(v.created)}</option>)}
            </select></label>
          </div>
          <p>{selected.plan.item} · {selected.plan.currency} · {tr.ui(selected.plan.periods)} × {tr.ui(selected.plan.frequency)} {tr.t("from")} {tr.format(selected.plan.start)} · {selected.plan.variables.length?tr.ui(selected.plan.trials+" trials"):tr.t("Deterministic")}</p>
          {selected.baseline && <button onClick={()=>choose(library.versions.find(v=>v.id===selected.baseline)!)}>{tr.t("Open pinned baseline")}</button>}
          {library.editable && <div className="sim-actions">
            {!archived && <>
              <button className="accent" disabled={!canWrite||!!activeRun} onClick={()=>act({action:"run",id:crypto.randomUUID(),version:selected.id})}><Play size={15}/>{tr.t("Run scenario")}</button>
              {selected.current && <button disabled={busy} onClick={()=>edit("edit")}>{tr.t("Edit")}</button>}
              {selected.current && newer && <button disabled={busy} onClick={()=>act({action:"rebase",version:selected.id,onto:newer.id})}>{tr.t("Rebase onto baseline v")}{tr.ui(newer.number)}</button>}
              <button disabled={busy} onClick={()=>edit("branch")}><GitBranch size={16}/>{tr.t("Branch")}</button>
              <button disabled={busy} onClick={()=>edit("duplicate")}>{tr.t("Duplicate")}</button>
            </>}
            {selected.current && <button disabled={busy} onClick={()=>act({action:archived?"restore":"archive",version:selected.id})}>{archived?tr.t("Restore"):tr.t("Archive")}</button>}
          </div>}
          <details><summary>{tr.t("Version inputs and lineage")}</summary><pre>{JSON.stringify(selected,null,2)}</pre></details>
        </>}
      </section>
      {selected && <Comparison library={library} selected={selected}/>}
      <section className="sim-panel">
        <div className="sim-bar"><h2>{tr.t("Run history")}</h2><button onClick={()=>expand(!allRuns)}>{allRuns?tr.t("Selected version"):tr.t("All runs")}</button></div>
        {!library.jobs.some(j=>allRuns||j.revision===selected?.id) && <p>{tr.t("No runs to show.")}</p>}
        {library.jobs.filter(j=>allRuns||j.revision===selected?.id).map(j=>{
          const v=library.versions.find(r=>r.id===j.revision)!;
          return <div className="sim-job" key={j.id}>
            <div><strong>{v.plan.name} {tr.t("· v")}{tr.ui(v.number)}</strong><p>{tr.format(j.created)} · {tr.ui(j.status)}</p>
              {live(j.status) && <progress max={100} value={j.progress} aria-label={tr.t("Run progress")}/>}</div>
            <div>
              {!live(j.status) && <button aria-pressed={focus===j.id} onClick={()=>show(j.id)}>{tr.t("Details")}</button>}
              {canWrite && (live(j.status)?<>
                {j.recoverable && <button onClick={()=>act({action:"resume",id:j.id})}>{tr.t("Resume")}</button>}
                <button onClick={()=>act({action:"cancel",id:j.id})}>{tr.t("Cancel run")}</button>
              </>:<button onClick={()=>act({action:"run",version:j.revision,replay:j.id,id:crypto.randomUUID()})}>{tr.t("Replay")}</button>)}
            </div>
          </div>;
        })}
      </section>
      {job && ready && (details?.id===ready?<Results key={ready} job={job} evidence={details.data}/>:!error && <p>{tr.t("Loading run details…")}</p>)}
    </>}
  </div>;
}
