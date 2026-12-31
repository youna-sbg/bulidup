import type { Intent } from "./intents";
import type { ToolResult } from "./tools";

const metricLabels:Record<string,string>={revenue:"درآمد صورتحساب‌شده",operating:"سود عملیاتی",gross:"سود ناخالص",cashFlow:"جریان نقدی",closingCash:"مانده نقد",grossMargin:"حاشیه سود ناخالص",operatingMargin:"حاشیه سود عملیاتی",volume:"حجم فروش",receivable:"حساب‌های دریافتنی",payable:"حساب‌های پرداختنی",opex:"هزینه‌های عملیاتی",stock:"موجودی انبار",demand:"تقاضا"};
const financingLabels:Record<string,string>={outstandingPrincipal:"مانده اصل وام",principalPaid:"اصل بازپرداخت‌شده",interestPaid:"بهره پرداخت‌شده",feesPaid:"کارمزد پرداخت‌شده",financingDraws:"مبلغ وام دریافتی",upcomingDebt:"اقساط پیش رو در ۳۰ روز آینده",overdueDebt:"اقساط معوق"};
const prompts:Record<string,string>={
  "Specify the metric, historical start and end dates, and currency.":"شاخص، تاریخ شروع و پایان و واحد پول را مشخص کنید. تاریخ شمسی مانند ۱۴۰۴/۰۱/۰۱ یا میلادی مانند 2025-03-21 پذیرفته می‌شود.",
  "Specify the factual cash asset account code.":"کد حساب نقدی ثبت‌شده را مشخص کنید.","Choose a saved simulation run.":"اجرای ذخیره‌شده را انتخاب کنید.",
  "Choose a frozen scenario revision to branch.":"شناسه نسخه سناریوی مبنا را مشخص کنید.","Specify one to eight absolute driver values for the new scenario.":"مقدار مطلق و واحد تغییر را مشخص کنید؛ درصد تغییر حدس زده نمی‌شود.",
  "Provide an explicit expedite, negotiation or financing worksheet. No missing terms are assumed.":"برای محاسبه، شرایط مذاکره، تسریع یا تأمین مالی را در کاربرگ وارد کنید. شرایط نامشخص فرض نمی‌شود.",
  "No recorded metric matches this scope.":"در این بازه و واحد، داده واقعی منطبق ثبت نشده است؛ نبود داده به معنی صفر نیست.",
  "The proposed price unit does not match the saved scenario currency.":"واحد قیمت با ارز سناریوی ذخیره‌شده سازگار نیست. تبدیل ارز انجام نمی‌شود.",
  "Which business record, metric, simulation or decision should be examined?":"درخواست مبهم است. شاخص یا سناریو، بازه زمانی و یک واحد پول مشخص کنید. ریال و تومان را جدا بنویسید."};
export function persianAnswer(intent:Intent,r:ToolResult):string {
  if(r.kind==="clarification")return prompts[r.title]??"برای این درخواست داده یا ورودی سازگار کافی نیست. جزئیات و گزینه‌های موجود را بررسی کنید.";
  const d:Record<string,unknown>=r.data && typeof r.data==="object"?Object.fromEntries(Object.entries(r.data)):{};
  if(intent.tool==="metric" && intent.metric && typeof d.value==="string")return `${financingLabels[intent.metric]??metricLabels[intent.metric]??"شاخص"} از ${intent.from} تا ${intent.to}: ${d.value} ${d.unit}${typeof d.toman==="string"?`، معادل ${d.toman} تومان (هر تومان ۱۰ ریال)`:""}. منبع: ${d.contributions} مشارکت در محاسبه از سوابق واقعی.`;
  if(r.kind==="preview")return "پیش‌نمایش بر پایه فرض‌های شما آماده است. پیش از ایجاد سناریو یا ذخیره تصمیم، شواهد را بررسی و اقدام را تأیید کنید.";
  if(intent.tool==="decision" && Array.isArray(d.recommended))return d.recommended.length?`بر پایه محاسبه و محدودیت‌های ثبت‌شده، گزینه پیشنهادی: ${d.recommended.join("، ")}. این نتیجه سناریو است، نه عملکرد واقعی.`:"با محدودیت‌های ثبت‌شده هیچ گزینه قابل توصیه‌ای وجود ندارد.";
  if(intent.tool==="confirmDecision")return `نسخه تصمیم با شواهد و شناسه منابع ذخیره شد. گزینه انتخابی: ${d.selected}.`;
  if(intent.tool==="confirmScenario")return "شاخه سناریو ایجاد شد. برای مشاهده نتیجه واقعی اجرای شبیه‌سازی ادامه دهید.";
  if(intent.tool==="forecast"){const summary=d.summary&&typeof d.summary==="object"?Object.fromEntries(Object.entries(d.summary)):{};
    return r.followup?"شبیه‌سازی هنوز پایان نیافته است.":typeof summary.cash==="string"?`مانده نقد پیش‌بینی‌شده از ${d.from} تا ${d.to}: ${summary.cash} ${d.currency}. منبع: اجرای ذخیره‌شده، نه دفتر نقد واقعی.`:"برای این اجرا مانده نقد پیش‌بینی‌شده در دسترس نیست.";}
  if(intent.tool==="economics")return "نتیجه محاسبه بر اساس فرض‌های کاربرگ شماست، نه معاملات ثبت‌شده. حدود و شرایط را در شواهد ببینید.";
  return "شواهد محاسبه از سرویس مجاز فضای کاری دریافت شد. شناسه منابع و نتایج در جزئیات آمده است.";
}
