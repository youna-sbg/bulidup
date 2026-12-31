"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { useText } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/fa";

export function DemoAction({resetId,exists=false}:{resetId?:string;exists?:boolean}){
  const tr=useText();
  const modal=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<MessageKey>();
  const [confirmation,setConfirmation]=useState("");

  async function open(){
    if(busy || (resetId && confirmation!=="RESET"))return;
    setError(undefined);
    setBusy(true);
    try{
      const response=await fetch("/api/demo",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(resetId?{action:"reset",target:resetId,confirm:confirmation+" "+resetId}:{action:"open"})});
      if(response.ok){
        window.location.replace("/demo-guide");
        return;
      }
      setError(response.status===403?"This demo is no longer available to your account.":
        response.status===503 || response.status===404?"Local setup is unavailable. Check the development configuration.":
        "Demo setup failed. No changes were applied.");
    }catch{setError("Unable to reach the server.");}
    setBusy(false);
  }
  const feedback=<>{busy && <p role="status">{tr.t("Preparing the workspace…")}</p>}
    {error && <p role="alert">{tr.t(error)}</p>}</>;
  if(!resetId)return <div className="demo-start">
    <p>{tr.t("Demo data is separate from your business. Setup imports a full year of synthetic records and runs the simulations.")}</p>
    <button type="button" className="primary" disabled={busy} aria-busy={busy} onClick={open}>
      {tr.t(exists?"Open demo workspace":"Create demo workspace")} <ArrowUpRight size={17}/>
    </button>{feedback}
  </div>;
  return <>
    <button className="demo-reset" type="button" onClick={()=>{setConfirmation("");setError(undefined);modal.current?.showModal();}}>
      <RotateCcw size={16}/>{tr.t("Reset demo workspace")}</button>
    <dialog ref={modal} className="demo-dialog" aria-labelledby="reset-label" onCancel={e=>{if(busy)e.preventDefault();}}>
      <h2 id="reset-label">{tr.t("Reset demo workspace")}</h2>
      <strong>LAST PIECE Demo Workspace</strong><code>{resetId}</code>
      <p>{tr.t("This closes your access to this demo and its edits. A fresh demo will replace it. The old records are retained for audit. Other workspaces are unchanged.")}</p>
      <label>{tr.t("Type RESET to confirm")}<input dir="ltr" disabled={busy} autoComplete="off" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
      {feedback}
      <button type="button" className="primary" aria-busy={busy} disabled={busy || confirmation!=="RESET"} onClick={open}>{tr.t("Archive and rebuild")}</button>
      <button type="button" disabled={busy} className="back" onClick={()=>modal.current?.close()}>{tr.t("Cancel")}</button>
    </dialog>
  </>;
}
