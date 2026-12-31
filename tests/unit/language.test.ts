import { digits, displayDate, formatValue, normalizeNumber, parseSolar } from "@/i18n/format";
import { translator } from "@/i18n/text";
import { catalog,columns,label } from "@/modules/model/domain/catalog";
import { metricNames } from "@/modules/bi/domain/report";

test("dates use UTC and round-trip over Nowruz and leap days",()=>{
  expect(displayDate("2024-03-20","fa")).toBe("۱۴۰۳/۰۱/۰۱");
  expect(displayDate("2024-03-20","en")).toBe("2024-03-20");
  expect(displayDate("2024-03-20T00:05:00+03:30","fa")).toBe("۱۴۰۲/۱۲/۲۹ ۲۰:۳۵:۰۰ UTC");
  expect(parseSolar("۱۴۰۲/۱۲/۳۰")).toBeNull();
  expect(parseSolar("١٤٠٣/١٢/٣٠")).toBe("2025-03-20");
  for(const day of ["2025-03-21","2024-02-29","2026-12-31","1900-01-01","2027-08-30"])
    expect(parseSolar(displayDate(day,"fa"))).toBe(day);
});
test("localized numeric text preserves precision, signs, currencies and units",()=>{
  expect(normalizeNumber("−١۲٬۳۴۵٫۶۷")).toBe("-12345.67");
  expect(normalizeNumber("۱۲٬۳۴")).toBe("12٬34");
  expect(digits("-12.30%","fa")).toBe("-۱۲٫۳۰٪");
  expect(formatValue("USD 999999999999999999.000001","fa")).toBe("USD ۹۹۹۹۹۹۹۹۹۹۹۹۹۹۹۹۹۹٫۰۰۰۰۰۱");
  expect(formatValue("IRR 500","en")).toBe("IRR 500");
  expect(translator("fa").ui("Operating margin")).toBe("حاشیه سود عملیاتی");
});

test("model field labels, BI names and definitions are covered",()=>{
  const tr=translator("fa");
  for(const item of catalog){
    for(const name of [item.title,...columns(item).map(field=>label(field.id))])
      expect(tr.ui(name)).toMatch(/[آ-ی]/);
  }
  for(const metric of Object.values(metricNames)) {
    expect(tr.ui(metric[0])).toMatch(/[آ-ی]/);
    expect(tr.ui(metric[1])).toMatch(/[آ-ی]/);
  }
});

test("error messages retain the source row and validation reason",()=>{
  const tr=translator("fa");
  expect(tr.error("Row 12: Name is required")).toBe("ردیف ۱۲ · نام الزامی است");
  expect(tr.error("Unit cost must be nonnegative with up to 6 decimals")).toContain("نامنفی");
});
