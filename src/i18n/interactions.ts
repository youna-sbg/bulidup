import { useEffect } from "react";
import type { translator } from "./text";

export function useInteractions(tr: ReturnType<typeof translator>) {
  useEffect(()=>{
    const root=document.documentElement;
    try { if(localStorage.getItem("lp-motion")==="reduced") root.dataset.motion="reduced"; } catch {}
    const desktop=matchMedia("(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)");
    let active:HTMLElement|null=null;
    function clear(){
      active?.style.removeProperty("translate");
      active=null;
    }
    function pointer(e:PointerEvent){
      if(!desktop.matches || root.dataset.motion==="reduced" || e.pointerType==="touch") return clear();
      const target=e.target instanceof Element?e.target:null;
      const button=target?.closest<HTMLElement>("button:is(.primary,.solid,.accent,.dw-primary):enabled");
      if(button!==active) clear();
      if(button){
        active=button;
        const box=button.getBoundingClientRect();
        button.style.translate=Math.max(-4,Math.min(4,(e.clientX-box.x-box.width/2)*.055))+"px "+((e.clientY-box.y-box.height/2)*.1)+"px";
      }
      if(e.type!=="pointerover") return;
      const card=target?.closest<HTMLElement>(".card");
      if(!card || (e.relatedTarget instanceof Node && card.contains(e.relatedTarget))) return;
      const rect=card.getBoundingClientRect();
      const x=(e.clientX-rect.x)/rect.width-.5,y=(e.clientY-rect.y)/rect.height-.5;
      const edge=Math.abs(x)>Math.abs(y)?(x<0?"left":"right"):(y<0?"top":"bottom");
      card.style.setProperty("--edge",edge);
    }
    document.addEventListener("pointermove",pointer,{passive:true});
    document.addEventListener("pointerover",pointer,{passive:true});
    document.addEventListener("pointerleave",clear);
    return ()=>{
      clear();
      document.removeEventListener("pointermove",pointer);
      document.removeEventListener("pointerover",pointer);
      document.removeEventListener("pointerleave",clear);
    };
  },[]);
  useEffect(()=>{
    function reset(e:Event){
      const el=e.target;
      if(!(el instanceof HTMLElement)) return;
      const id=el.dataset.feedback;
      if(!id) return;
      document.getElementById(id)?.remove();
      el.removeAttribute("aria-errormessage");
      el.removeAttribute("aria-invalid");
      delete el.dataset.feedback;
    }
    function invalid(e:Event){
      const el=e.target;
      if(!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
      e.preventDefault();
      const first=!el.form?.querySelector("[data-feedback]") || el===el.form?.querySelector(":invalid");
      reset(e);
      const message=document.createElement("small");
      message.id="validation-"+crypto.randomUUID();
      message.className="validation";
      message.role="alert";
      message.textContent=el.validity.valueMissing ? tr.t("Please complete this field.") :
        el.validity.typeMismatch && el.type==="email"?tr.t("Enter a valid email.") :
        el.validity.tooShort && el.type==="password"?tr.t("Enter at least 12 characters.") :
        el.dataset.solar?tr.t("Enter a valid Solar Hijri date."):tr.t("Check this value.");
      el.dataset.feedback=message.id;
      el.setAttribute("aria-errormessage",message.id);
      el.setAttribute("aria-invalid","true");
      el.after(message);
      if(first) el.focus();
    }
    document.addEventListener("invalid",invalid,true);
    document.addEventListener("input",reset,true);
    const fields=document.querySelectorAll("[data-feedback]");
    fields.forEach(field=>field.dispatchEvent(new Event("invalid")));
    return ()=>{
      document.removeEventListener("invalid",invalid,true);
      document.removeEventListener("input",reset,true);
    };
  },[tr]);
}
