"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Settings, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { translator } from "./text";
import type { Locale } from "./format";
import type { MessageKey } from "./fa";
import { useInteractions } from "./interactions";

type Tone = "success" | "warning" | "error";
type Notice = {id:number; key:MessageKey; tone:Tone};
type Controls = ReturnType<typeof translator> & {
  switchTo:(language:Locale)=>void;
  notify:(key:MessageKey,tone?:Tone)=>void;
  saving:boolean;
};
const Context = createContext<Controls | null>(null);
export function useText() {
  const value = useContext(Context);
  if(!value) throw new Error("Missing language provider");
  return value;
}
export function T({id}:{id:MessageKey}) { return useText().t(id); }
export function Ui({value, error=false}:{value:string; error?:boolean}) {
  const tr = useText();
  return error ? tr.error(value) : tr.ui(value);
}

function Toast({item, dismiss}:{item:Notice; dismiss:(id:number)=>void}) {
  const {t} = useText();
  useEffect(()=>{
    const timer = setTimeout(()=>dismiss(item.id),5500);
    return ()=>clearTimeout(timer);
  },[item.id,dismiss]);
  return <div className="toast" data-tone={item.tone} role={item.tone==="error"?"alert":"status"}>
    {t(item.key)}<button aria-label={t("Dismiss")} onClick={()=>dismiss(item.id)}><X size={17}/></button>
  </div>;
}

export function LanguageProvider({initial,sync,children}:{initial:Locale;sync:boolean;children:ReactNode}) {
  const path=usePathname();
  const [locale,setLocale]=useState(initial);
  const [saving,setSaving]=useState(false);
  const [notices,setNotices]=useState<Notice[]>([]);
  const id=useRef(0);
  const dismiss=useCallback((id:number)=>setNotices(list=>list.filter(n=>n.id!==id)),[]);
  const notify=useCallback((key:MessageKey,tone:Tone="success")=>{
    const item={key,tone,id:++id.current};
    setNotices(list=>[...list.slice(-2),item]);
  },[]);
  const tr = useMemo(()=>translator(locale),[locale]);
  useInteractions(tr);
  const queue=useRef(Promise.resolve());
  const save=useCallback((language:Locale)=>{
    queue.current=queue.current.then(async()=>{
      const response=await fetch("/api/language",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({locale:language}),keepalive:true});
      if(!response.ok) throw new Error();
    }).catch(()=>notify("Language could not be saved.","error"));
    return queue.current;
  },[notify]);
  const first=useRef(true);
  useEffect(()=>{
    if(first.current && sync) void save(initial);
    first.current=false;
  },[initial,sync,save]);
  const switchTo=useCallback((next:Locale)=>{
    document.documentElement.lang=next;
    document.documentElement.dir=next==="fa"?"rtl":"ltr";
    setLocale(next);
    setSaving(true);
    const request=save(next);
    void request.finally(()=>{if(queue.current===request)setSaving(false);});
  },[save]);
  const context=useMemo(()=>({...tr,switchTo,notify,saving}),[tr,switchTo,notify,saving]);
  return <Context.Provider value={context}>
    {["/login","/organizations","/forbidden"].includes(path) && <div className="public-bar"><LanguageSwitch/><Preferences/></div>}
    {children}
    <div className="toasts">{notices.map(item=><Toast key={item.id} item={item} dismiss={dismiss}/>)}</div>
  </Context.Provider>;
}

export function LanguageSwitch(){
  const {locale,switchTo,saving,t}=useText();
  return <div className="language" dir="ltr" role="group" aria-label={t("Language")} data-active={locale} aria-busy={saving}>
    {(["en","fa"] as const).map(code=><button key={code} type="button" lang={code}
      aria-pressed={locale===code} onClick={()=>{if(code!==locale)switchTo(code);}}>
      {code==="en"?"English":"فارسی"}</button>)}
  </div>;
}

export function Preferences(){
  const ref=useRef<HTMLDialogElement>(null);
  const {t}=useText();
  const [reduced,setReduced]=useState(false);
  return <>
    <button className="settings" type="button" aria-label={t("Settings")} onClick={()=>{
      setReduced(document.documentElement.dataset.motion==="reduced");
      ref.current?.showModal();
    }}><Settings size={18}/><span>{t("Settings")}</span></button>
    <dialog className="preferences" aria-label={t("Settings")} ref={ref}>
      <div><h2>{t("Settings")}</h2><button aria-label={t("Close")} onClick={()=>ref.current?.close()}><X/></button></div>
      <div>{t("Language")}<LanguageSwitch/></div>
      <div><label htmlFor="motion">{t("Reduce motion")}</label>
        <button id="motion" type="button" role="switch" aria-checked={reduced} onClick={()=>{
          const motion=reduced?"standard":"reduced";
          document.documentElement.dataset.motion=motion;
          setReduced(!reduced);
          try{localStorage.setItem("lp-motion",motion);}catch{}
        }}/></div>
    </dialog>
  </>;
}
