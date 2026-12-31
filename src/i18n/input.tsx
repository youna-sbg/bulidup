"use client";

import { useState, type ComponentProps, type ChangeEvent } from "react";
import { useText } from "./provider";
import { digits, displayDate, normalizeNumber, parseSolar } from "./format";

type Props = ComponentProps<"input">;
export function LocalInput(props: Props) {
  const {locale,t}=useText();
  const {value, defaultValue, onChange, name, type, inputMode, min, max, step, ...rest}=props;
  const [saved,setSaved]=useState(String(defaultValue??""));
  const [draft,setDraft]=useState<{text:string; canonical:string}>();
  const date=type==="date";
  const numeric=type==="number" || inputMode==="decimal" || inputMode==="numeric";
  if(!date && !numeric) return <input dir={type==="email"?"ltr":"auto"} {...props}/>;
  const solar=date && locale==="fa";
  const canonical=String(value??saved);
  const draftActive=draft?.canonical===canonical;
  const shown=solar ? draftActive ? draft.text : canonical ? displayDate(canonical,locale) : "" :
    date ? canonical : digits(draftActive?draft.text:canonical,locale);
  function change(event:ChangeEvent<HTMLInputElement>){
    const raw=event.target.value;
    let next=normalizeNumber(raw);
    if(solar) {
      const iso=parseSolar(raw);
      next=iso??"";
      setDraft({text:digits(normalizeNumber(raw),locale),canonical:next});
    } else setDraft(undefined);
    if(type==="number" && next!==""){
      if(!/^[+-]?\d*\.?\d*$/.test(next) || !Number.isFinite(+next)) return;
      setDraft({text:next,canonical:String(+next)});
    }
    if(value==null) setSaved(next);
    // Consumers receive the same canonical value as a native ISO/number control.
    const target=Object.assign(event.target.cloneNode() as HTMLInputElement,{value:next});
    onChange?.({...event,target,currentTarget:target});
  }
  const invalidDate=solar && shown && (!canonical || (min && canonical<min) || (max && canonical>max));
  const invalidNumber=type==="number" && canonical && ((min!=null && +canonical<+min) ||
    (max!=null && +canonical>+max) || (step!=="any" && !Number.isInteger(+canonical)));
  return <>
    <input {...rest} dir="ltr" name={solar?undefined:name} type={solar || numeric?"text":type}
      data-solar={solar || undefined} placeholder={solar?t("Solar Hijri · YYYY/MM/DD"):props.placeholder}
      title={solar?t("Solar Hijri · YYYY/MM/DD"):props.title}
      inputMode={solar?"text":inputMode??(numeric?"decimal":undefined)}
      min={min} max={max} step={step} value={shown} onChange={change}
      ref={el=>{el?.setCustomValidity(invalidDate?t("Enter a valid Solar Hijri date."):invalidNumber?t("Check this value."):"");}}/>
    {solar && name && <input disabled={props.disabled} type="hidden" name={name} value={canonical}/>}
  </>;
}
