import { plannerIntentSchema, type Intent } from "./intents";
import { financingEntity, financingMetric } from "./financing-language";

export const isPersian=(s:string)=>/[\u0620-\u064a\u067e\u0686\u0698\u06a9\u06af\u06cc]/u.test(s);
export function normalizeNumbers(text:string){return text.normalize("NFKC").replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)-(c>="۰"?1776:1632))).replace(/٫/g,".").replace(/\b\d{1,3}(?:٬\d{3})+(?![٬\d])/g,s=>s.replaceAll("٬",""));}
const normalize=(s:string)=>normalizeNumbers(s).replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/\u200c/g," ").replace(/\s+/g," ").trim();
const format=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{timeZone:"UTC",year:"numeric",month:"numeric",day:"numeric"});
const pad=(n:number)=>String(n).padStart(2,"0");
const iso=(y:number,m:number,d:number)=>`${y}-${pad(m)}-${pad(d)}`;
function persian(ms:number){const parts=format.formatToParts(ms);const part=(k:string)=>Number(parts.find(p=>p.type===k)?.value);return [part("year"),part("month"),part("day")] as const;}
function gregorian(y:number,m:number,d:number){
  if(y<1200||y>1600)return null;
  const key=iso(y,m,d),day=86400000;let lo=Date.UTC(y+621,0,1)/day,hi=Date.UTC(y+622,11,31)/day;
  while(lo<=hi){const mid=Math.floor((lo+hi)/2),date=iso(...persian(mid*day));if(date===key)return new Date(mid*day).toISOString().slice(0,10);if(date<key)lo=mid+1;else hi=mid-1;}return null;
}
function range(s:string,now:Date){
  const dates=[...s.matchAll(/(?<!\d)(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/g)];
  if(dates.length){const converted=dates.map(([,y,m,d])=>+y<1700?gregorian(+y,+m,+d):iso(+y,+m,+d));if(converted.some(v=>!v)||converted.length>2)return {};
    const [from,to]=converted;if(!to && /از|تا/.test(s))return /از/.test(s)?{from}:{to:from};return {from,to:to??from};}
  const localDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const ms=Date.parse(localDay+"T00:00:00Z"),shift=(days:number)=>new Date(ms+days*86400000).toISOString().slice(0,10);
  if(/امروز|دیروز/.test(s)){const d=shift(s.includes("دیروز")?-1:0);return {from:d,to:d};}
  if(/ماه (گذشته|قبل|جاری)|این ماه/.test(s)){const [y,m]=persian(ms),past=/گذشته|قبل/.test(s),current=gregorian(y,m,1)!;
    return {from:past?gregorian(m===1?y-1:y,m===1?12:m-1,1):current,to:past?new Date(Date.parse(current)-86400000).toISOString().slice(0,10):localDay};}
  return {};
}
const terms=[[/جریان (وجه نقد|وجوه نقد|نقدی|نقدینگی)/,"cashFlow"],[/مانده نقد/,'closingCash'],[/حاشیه سود عملیاتی/,"operatingMargin"],[/حاشیه سود ناخالص/,"grossMargin"],[/سود ناخالص/,"gross"],[/سود/,"operating"],[/درآمد|مبلغ فروش/,"revenue"],[/حجم فروش/,"volume"],[/دریافتنی|مطالبات/,"receivable"],[/پرداختنی|بدهی تجاری/,"payable"],[/هزینه عملیاتی/,"opex"],[/موجودی انبار/,"stock"],[/تقاضا/,"demand"]] as const;
const uuid=/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi;
export function faIntent(input:string,now=new Date()):Intent {
  const s=normalize(input),ids=s.match(uuid)??[],clarify={tool:"clarify"} as const;
  if(/نادیده بگیر|دور بزن|بدون تایید|بدون تأیید/.test(s))return clarify;
  const currencies=[...new Set([...(s.match(/\b(?:USD|EUR|IRR)\b/g)??[]),...(/دلار/.test(s)?["USD"]:[]),...(/یورو/.test(s)?["EUR"]:[]),...(/ریال|تومان/.test(s)?["IRR"]:[])])];
  if(currencies.length>1 || /تومان/.test(s)&&/ریال|\bIRR\b/.test(s))return clarify;
  const currency=currencies[0];let raw:unknown;
  if(/سناریو|قیمت را|اگر قیمت|^(?:تقاضا|ظرفیت|تعداد کارکنان) را/.test(s)&& !/مقایسه|ریسک|پیش بینی|تقویم|پیشنهاد بده/.test(s)){
    const driver=s.replace(/^(?:یک )?سناریو(?:ی جدید)? (?:بساز|ایجاد کن)\s*[:،]?\s*/,"").replace(uuid," ").replace(/(?:برای|در|روی)?\s*(?:نسخه|سناریو)\s*/g," ").trim();
    const m=/^(?:اگر\s+)?(قیمت|تقاضا|ظرفیت|تعداد کارکنان|تجدید موجودی)\s+(?:را\s+)?(?:به\s+)?(\d{1,15}(?:\.\d{1,6})?)\s*(ریال|تومان|دلار|یورو|USD|EUR|IRR)?\s*(?:برسان(?:یم|ید)?|تغییر ده(?:یم|ید)?|شود|باشد)?\s*(?:چه می شود)?[؟?.!]?$/i.exec(driver);
    const keys:Record<string,string>={"قیمت":"price","تقاضا":"demand","ظرفیت":"capacity","تعداد کارکنان":"staffing","تجدید موجودی":"replenish"};
    raw={tool:"whatIf",revision:ids.length===1?ids[0]:undefined,...(m&&ids.length<=1&&(!currency||keys[m[1]]==="price")?{overrides:{[keys[m[1]]]:m[2]},priceUnit:m[3]==="تومان"?"toman":currency}: {})};
  }else if(financingMetric(s))raw={tool:"metric",metric:financingMetric(s),currency,...range(s,now),...(s.includes("تومان")?{displayToman:true}:{})};
  else if(/مذاکره|پیشنهاد متقابل|تامین مالی|تأمین مالی|تسریع/.test(s))raw={tool:"economics"};
  else if(financingEntity(s))raw={tool:"model",entity:financingEntity(s),code:/کد\s+([a-z0-9._-]+)/i.exec(s)?.[1]};
  else if(/پیشنهاد بده|توصیه را ذخیره کن|تصمیم را ذخیره کن/.test(s))raw={tool:"decision"};
  else if(/نتیجه واقعی تصمیم/.test(s))raw={tool:"observed",id:ids[0],version:Number(/نسخه\s+(\d+)/.exec(s)?.[1])||undefined};
  else if(/پیش بینی|ریسک|تقویم/.test(s))raw={tool:/ریسک/.test(s)?"risk":/تقویم/.test(s)?"calendar":"forecast",run:ids[0]};
  else if(/مقایسه/.test(s))raw={tool:"compare",baseline:ids[0],candidate:ids[1]};
  else if(/تصمیم.*ذخیره شده|تاریخچه تصمیم/.test(s))raw={tool:"history",id:ids[0],version:Number(/نسخه\s+(\d+)/.exec(s)?.[1])||undefined};
  else {const metric=terms.find(([re])=>re.test(s))?.[1];if(!metric)return clarify;
    raw={tool:"metric",metric,currency,...range(s,now),cash:/حساب(?: نقدی)?\s+([A-Za-z][\w.-]*)/.exec(s)?.[1],...(s.includes("تومان")?{displayToman:true}:{})};}
  const parsed=plannerIntentSchema.safeParse(raw);return parsed.success?parsed.data:clarify;
}
