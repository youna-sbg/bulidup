"use client";
import { useId, useState } from "react";
import { useText } from "@/i18n/provider";

export function Explanation({text}:{text:string}) {
  const {t}=useText();
  const id=useId();
  const [open,setOpen]=useState(false);
  if(text.length<=210) return <p>{text}</p>;
  return <div className="explanation">
    <p id={id} data-expanded={open}>{text}</p>
    <button type="button" aria-controls={id} aria-expanded={open} onClick={()=>setOpen(!open)}>
      {open?t("Show less"):t("Show more")}
    </button>
  </div>;
}
