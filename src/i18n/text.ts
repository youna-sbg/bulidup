import { fa, type MessageKey } from "./fa";
import { digits, formatValue, type Locale } from "./format";

const catalog = new Map(Object.entries(fa).map(([key,value]) => [key.toLowerCase(), value as string]));
const validationSuffixes = Object.keys(fa).filter(k=>/^(?:is |must be |references a |currency mismatch|requires a whole)/.test(k));
const detailPrefixes = Object.keys(fa).filter(k=>/^(?:Missing |Unknown factual|Different currency|Overdue |Rebase conflict|Referenced by|Column$|Repayment exceeds|Early repayment |Closed facility|Specify resource|Interest exceeds|Staff override|Unissued invoice)/.test(k));
export function translator(locale: Locale) {
  function t(key: MessageKey) { return locale === "fa" ? fa[key] : key; }
  function format(v: unknown) {
    if(v==null) return "";
    const text=formatValue(String(v),locale);
    return locale==="en"?text:text.replace(/ pp$/, " "+t("percentage points"));
  }
  // For UI metadata from domain catalogs and status codes only. Entity data stays raw.
  function ui(value: unknown): string {
    const raw = String(value ?? "");
    if (locale === "en" || !raw) return raw;
    const key = raw.trim().replace(/\s+/g," ").toLowerCase();
    const label = catalog.get(key) ?? catalog.get(raw.replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("_"," ").toLowerCase());
    if(label) return raw.replace(raw.trim(), () => label);
    if(raw.startsWith("Create ") && raw.endsWith(" first"))return "ابتدا "+ui(raw.slice(7,-6))+" ایجاد کنید";
    if(raw.startsWith("Inspect "))return "بررسی "+ui(raw.slice(8));
    if(raw.startsWith("Current analysis vs "))return t("Current analysis vs")+" "+raw.slice(20);
    if(raw.startsWith("Unknown: "))return "نامشخص "+raw.slice(9).split(", ").map(ui).join("، ");
    if(raw.includes(" / ") && raw.split(" / ").every(s=>s==="None" || /^\d{4}-/.test(s)))return raw.split(" / ").map(ui).join(" / ");
    const pagination=/^(\d+–\d+) of (\d+)$/.exec(raw);
    if(pagination)return format(pagination[1])+" "+t("of")+" "+format(pagination[2]);
    const numbered=/^(alternative|condition|constraint|threshold|recovery action|sensitivity range) (\d+)$/i.exec(raw);
    if(numbered)return ui(numbered[1])+" "+format(numbered[2]);
    if (/^[\d+−\-.,/ %–:]+$/.test(raw) || /^\d{4}-\d\d-\d\d/.test(raw)) return format(raw);
    return raw
      .replace(/^Saved revision (\d+)/,"نسخه ذخیره‌شده $1")
      .replace(/^Opened revision (\d+)/,"نسخه $1 باز شد")
      .replace(/^Draft based on v(\d+)/,"پیش‌نویس بر پایه نسخه $1")
      .replace(/^Alternative (\d+) name/,"نام گزینه $1").replace(/^Alternative (\d+) run/,"اجرای گزینه $1")
      .replace(/^Show items \((\d+)\)/,"نمایش موارد ($1)").replace(/^Row (\d+)/,"ردیف $1")
      .replace(/^(\d+) entries/,"$1 مورد").replace(/^(\d+) rows/,"$1 ردیف")
      .replace(/^(\d+) trials/,"$1 تکرار").replace(/^(\d+) imported/,"$1 وارد شده").replace(/^(\d+) valid/,"$1 معتبر")
      .replace(/^(\d+\/\d+) matched/,"$1 منطبق").replace(/ missing$/," مفقود")
      .replace(/^View forecast for run /,"نمایش پیش‌بینی اجرا ")
      .replace(/^Show risk for run /,"ریسک اجرای ").replace(/^Show calendar for run /,"تقویم اجرای ")
      .replace(/^Use run /,"استفاده از اجرای ").replace(/^Projected cash /,"نقد پیش‌بینی‌شده ")
      .replace(/^Show history for decision (.+) version (\d+)$/,"تاریخچه تصمیم $1 نسخه $2")
      .replace(/^Applied to /,"اعمال‌شده به ").replace(/ · Facility /," · تسهیلات ").replace(/ · Installment /," · قسط ")
      .replace(/^Observed outcome · /,"نتیجه مشاهده‌شده · ").replace(/^Recommended: /,"پیشنهاد: ")
      .replace(/ · Row /," · ردیف ").replace(/^Remove /,"حذف ").replace(/ override$/," جایگزین")
      .replace(/\d+/g, n => /^(Alternative|Opened|Saved|Draft|Show items|Row|\d+ (?:rows|trials|imported|valid|entries)|\d+\/\d+ matched| · \d+ missing)/.test(raw) ? digits(n,locale):n);
  }
  function error(value: unknown): string {
    const text = String(value ?? "");
    if(locale === "en" || !text || !/[a-z]/i.test(text)) return text;
    const row = /^(?:Row|Line) (\d+)[: ·-]+(.*)$/i.exec(text);
    if(row) return ui("Row "+row[1])+" · "+error(row[2]);
    const translated = ui(text);
    if(translated !== text) return translated;
    if(text.includes(" · ") && !text.includes(" · expected ")) return text.split(" · ").map(error).join(" · ");
    const issue=/^((?:plan|spec|inputs)(?:\.\w+)*) (.+)$/.exec(text);
    if(issue) return issue[1].split(".").map(ui).join(" › ")+" · "+error(issue[2]);
    if(text.includes("; ")) return text.split("; ").map(error).join("؛ ");
    if(text.includes(". ")) return text.split(". ").map(error).join("، ");
    const path=/^([\w. ›\[\]-]+): (.+)$/.exec(text);
    if(path) return path[1].split(/\.| › /).map(ui).join(" › ")+" · "+error(path[2]);
    const suffix=validationSuffixes.find(k=>text.endsWith(" "+k));
    if(suffix)return ui(text.slice(0,-suffix.length-1))+" "+ui(suffix);
    const prefix=detailPrefixes.find(k=>text.startsWith(k+" "));
    if(prefix)return ui(prefix)+" "+text.slice(prefix.length+1).replace(" · expected "," · مقدار مورد انتظار ").replace(" needs settlement timing"," به زمان‌بندی تسویه نیاز دارد").replace(" needs collection/payment timing"," به زمان‌بندی وصول یا پرداخت نیاز دارد");
    if(text.includes(" precedes "))return text.split(" precedes ").map(ui).join(" پیش از ")+" است";
    if(text.includes(" must be "))return ui(text.split(" must be ")[0])+" "+ui("must be")+" "+text.split(" must be ")[1].split("/").map(ui).join("، ");
    if(/invalid report filters/i.test(text)) return "فیلترهای گزارش معتبر نیستند. تاریخ و گزینه‌های گزارش را بررسی کنید.";
    if(/unauthorized|sign in|session/i.test(text)) return "برای ادامه دوباره وارد حساب شوید.";
    if(/forbidden|permission|access denied/i.test(text)) return "برای این عملیات دسترسی ندارید.";
    if(/failed to fetch|network/i.test(text)) return t("Unable to reach the server.");
    if(/required|missing|invalid|expected|must |too (small|big)/i.test(text)) return "مقدار واردشده معتبر نیست. فیلدهای الزامی و قالب داده‌ها را بررسی کنید.";
    return t("Operation failed.");
  }
  return {locale,t,ui,format,error};
}
