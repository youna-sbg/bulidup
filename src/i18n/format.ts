export type Locale = "en" | "fa";
export const languageCookie = "lp-language";
export const isLocale = (v: unknown): v is Locale => v === "en" || v === "fa";

export function normalizeNumber(text: string) {
  return text.replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/٫/g, ".").replace(/−/g, "-").replace(/٬(?=\d{3}(?:٬|\b))/g, "");
}

// Keep arbitrary precision and trailing decimal places. Never round via Number.
export function digits(text: string, locale: Locale) {
  return locale === "en" ? text : text.replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[+d])
    .replace(/(?<=[۰-۹])\.(?=[۰-۹])/g,"٫").replace(/(?<=[۰-۹]),(?=[۰-۹])/g,"٬").replaceAll("%","٪");
}

const solar = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit"
});
function solarKey(ms: number) {
  const parts = solar.formatToParts(ms);
  return ["year","month","day"].map(k => parts.find(p => p.type === k)!.value).join("/");
}
export function displayDate(iso: string, locale: Locale) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const utc = new Date(ms).toISOString();
  const date = locale === "fa" ? solarKey(ms) : utc.slice(0,10);
  return digits(date + (iso.length > 10 ? " " + utc.slice(11,19) + " UTC" : ""), locale);
}

// Invert the very same ICU calendar used for rendering. Search whole UTC days.
export function parseSolar(value: string): string | null {
  const parts = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(normalizeNumber(value));
  if (!parts) return null;
  const [, year, month, day] = parts;
  if (+year < 1000 || +year > 9377) return null;
  const target = [year,month.padStart(2,"0"),day.padStart(2,"0")].join("/");
  const start = Date.UTC(+year+621,2,18);
  let low=0, high=370;
  while (low<=high) {
    const mid = (low+high) >> 1;
    const ms = start + mid*86400000;
    const found = solarKey(ms);
    if(found===target) return new Date(ms).toISOString().slice(0,10);
    if(found<target) low=mid+1;
    else high=mid-1;
  }
  return null;
}
export function formatValue(value: string | number, locale: Locale) {
  const s = String(value);
  if (/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(s)) return displayDate(s,locale);
  if (locale==="en") return s;
  return digits(s.replace(/\b\d{4}-\d\d-\d\d\b/g, iso => displayDate(iso,locale)),locale);
}
