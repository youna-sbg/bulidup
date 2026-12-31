"use client";

import Link from "next/link";
import { useEffect,useState } from "react";
import { ArrowRight,ArrowLeft,Check,Download,ArrowUpRight,Database } from "lucide-react";
import { useText } from "@/i18n/provider";
import { DemoAction } from "./actions";
import { exercises,lessons,prompts } from "./content";

type Info={id:string;owner:boolean;created:string;seed:string|null;previous:string|null;
  records:number;runs:number;decisions:number};
type Props={enabled:boolean;exists:boolean;info:Info|null;report:string};

export function Guide({enabled,exists,info,report}:Props){
  const tr=useText();
  const [step,pick]=useState(0);
  const [done,mark]=useState<number[]>([]);
  const storage="harbor-progress-"+(info?.id??"preview");
  useEffect(()=>{
    function restore(){
      try{
        const saved=JSON.parse(localStorage.getItem(storage)??"null");
        if(saved && Number.isInteger(saved.step) && lessons[saved.step] && Array.isArray(saved.done)){
          pick(saved.step);mark(saved.done.filter((n:number)=>Number.isInteger(n)&&lessons[n]));
        }
      }catch{}
    }
    const frame=requestAnimationFrame(restore);
    window.addEventListener("storage",restore);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener("storage",restore);};
  },[storage]);
  function update(next:number,completed=done){
    pick(next);mark(completed);
    try{localStorage.setItem(storage,JSON.stringify({step:next,done:completed}));}catch{}
  }
  const lesson=lessons[step];
  const routes=["/modeling","/simulation",report,"/decisions","/assistant"];
  const finished=done.includes(step);
  const number=(n:number)=>tr.format(String(n).padStart(2,"0"));
  return <div className="guide">
    <section className="guide-cover">
      <div><span>{tr.t("Guided practice")} · Harbor &amp; Pine</span>
        <h1>{tr.t("From order to decision")}</h1>
        <p>{tr.t("Synthetic records only. No real financial information.")}</p>
        <p>{tr.t("Historical activity")} · <bdi dir="ltr">{tr.format("2025-01-01")} – {tr.format("2025-12-31")}</bdi> · USD</p>
      </div>
      {info && <div className="guide-stats">
        {([[info.records,"Original records"],[info.runs,"Completed runs"],[info.decisions,"Saved decisions"]] as const).map(([count,key])=>
          <div key={key}><strong>{tr.format(count)}</strong>{tr.t(key)}</div>)}
      </div>}
    </section>
    {!info && <section className="guide-panel demo-welcome">
      <h2>{tr.t("Use the sample workspace")}</h2>
      <p>{tr.t("Use a separate demo before trying these steps. Your current organization will stay unchanged.")}</p>
      {enabled?<DemoAction exists={exists}/>:<p>{tr.t("Local demo provisioning is disabled.")}</p>}
    </section>}
    <div className="guide-body">
      <section className="guide-panel path">
        <div className="guide-line"><h2>{tr.t("Learning path")}</h2><bdi dir="ltr">{tr.format(done.length)} / {tr.format(lessons.length)}</bdi></div>
        <progress max={lessons.length} value={done.length} aria-label={tr.t("Completed")}/>
        {lessons.map(({title},i)=><button type="button" key={title} aria-current={step===i?"step":undefined}
          onClick={()=>update(i)}><b>{done.includes(i)?<Check size={16} aria-label={tr.t("Completed")}/>:number(i+1)}</b>{tr.t(title)}</button>)}
      </section>
      <section className="guide-panel lesson" aria-labelledby="lesson">
        <div className="guide-line"><span>{tr.t("Step")} {number(step+1)}</span>
          {info && step<5 && <Link href={routes[step]}>{tr.t("Open module")} <ArrowUpRight size={17}/></Link>}</div>
        <h2 id="lesson" aria-live="polite">{tr.t(lesson.title)}</h2>
        <p>{tr.t(lesson.lines[0])}</p>
        {lesson.lines.slice(1).map((line,i)=><div className="guide-instruction" key={line}>
          <b>{number(i+1)}</b><p>{tr.t(line)}</p></div>)}
        {step===4 && <div className="prompt-list"><h3>{tr.t("Suggested questions")}</h3>
          {prompts.map(([en,fa])=><div key={en}><p dir="ltr" lang="en">{en}</p><p dir="rtl" lang="fa">{fa}</p></div>)}</div>}
        {step===5 && exercises.map(([title,action,result,evidence],i)=><details key={title} open={i===0}>
          <summary>{tr.t(title)}</summary><p>{tr.t(action)}</p>
          <h3>{tr.t("How to interpret")}</h3><p>{tr.t(result)}</p>
          <h3>{tr.t("Evidence to check")}</h3><p>{tr.t(evidence)}</p>
          {info && <Link href={i===2?"/decisions":"/simulation"}>{tr.t("Open module")} <ArrowUpRight size={16}/></Link>}
        </details>)}
        <div className="guide-pager">
          <button type="button" disabled={!step} onClick={()=>update(step-1)} aria-label={tr.t("Previous step")}><ArrowLeft size={17}/></button>
          <button type="button" aria-pressed={finished} onClick={()=>update(step,finished?done.filter(n=>n!==step):[...done,step])}>
            <Check size={15}/>{tr.t(finished?"Completed":"Mark complete")}</button>
          {step<5 && <button type="button" onClick={()=>update(step+1)}>{tr.t("Next step")}<ArrowRight size={17}/></button>}
        </div>
      </section>
    </div>
    {info && <section className="guide-panel">
      <h2>{tr.t("Sample imports")}</h2>
      <p>{tr.t("Import only in the demo. In Business Modeling select the matching record type → Import file → Manual import. Upload the CSV, check each mapped column, validate rows and import only valid rows. Import items before movements. The locations PORT and RIDGE already exist.")}</p>
      <div className="guide-files">{([["items","Products & services"],["parties","Customers & suppliers"],["movements","Stock movements"]] as const).map(([file,label])=>
        <a key={file} href={"/demo-samples/"+file+".csv"} download><Download size={16}/>{tr.t(label)}</a>)}</div>
      <details><summary><Database size={16}/> {tr.t("Demo provenance")}</summary>
        <p>{tr.t("Synthetic records only. No real financial information.")}</p>
        <dl>{([[tr.t("Workspace ID"),info.id],[tr.t("Seed version"),info.seed],[tr.t("Created on"),tr.format(info.created)],
          [tr.t("Previous demo"),info.previous]]).map(([key,value])=>value?<div key={key}><dt>{key}</dt><dd><bdi>{value}</bdi></dd></div>:null)}</dl>
        <Link href="/modeling">{tr.t("Import history")} <ArrowUpRight size={16}/></Link>
      </details>
      <div className="guide-line"><Link href="/organizations">{tr.t("Change workspace")}</Link>
        {enabled && info.owner && <DemoAction resetId={info.id}/>}</div>
    </section>}
  </div>;
}
