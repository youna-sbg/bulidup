import {faIntent} from "@/modules/assistant/language";

const id="f6b8e0d2-f85c-4606-877c-1ffb286bc576";
test("binds loan balances separately from trade payables and economic assumptions",()=>{
  expect(faIntent("مانده اصل وام از ۱۴۰۴/۰۱/۰۱ تا ۱۴۰۴/۰۱/۰۲ به ریال")).toMatchObject({tool:"metric",metric:"outstandingPrincipal",currency:"IRR",to:"2025-03-22"});
  expect(faIntent("قسط کد INST-2")).toMatchObject({tool:"model",entity:"installment",code:"INST-2"});
});
test("converts dated Persian business questions into the same canonical metric scope",()=>{
  expect(faIntent("درآمد از ۱۴۰۴/۰۱/۰۱ تا ١٤٠٤/٠١/٠٢ به تومان چقدر بود؟")).toMatchObject({tool:"metric",metric:"revenue",from:"2025-03-21",to:"2025-03-22",currency:"IRR",displayToman:true});
  expect(faIntent("جریان نقدی ماه قبل به ریال حساب BANK",new Date("2025-03-22T12:00:00Z"))).toMatchObject({metric:"cashFlow",from:"2025-02-19",to:"2025-03-20",cash:"BANK"});
  expect(faIntent("درآمد از ۱۴۰۴/۰۲/۳۲ تا ۱۴۰۴/۰۳/۰۱ به ریال")).not.toHaveProperty("from");
  expect(faIntent("درآمد به تومان و ریال")).toEqual({tool:"clarify"});
});
test("extracts explicit Persian pricing changes and refuses to infer percentages or conditions",()=>{
  expect(faIntent(`قیمت را به ۱۲٬۵۰۰٫۵ تومان برسان برای نسخه ${id}`)).toMatchObject({tool:"whatIf",revision:id,overrides:{price:"12500.5"},priceUnit:"toman"});
  expect(faIntent(`اگر قیمت را به ۸ درصد برسانیم برای نسخه ${id}`)).not.toHaveProperty("overrides");
  expect(faIntent("برای مذاکره با تامین‌کننده پیشنهاد متقابل می‌خواهم")).toEqual({tool:"economics"});
});
