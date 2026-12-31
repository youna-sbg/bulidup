import type { Metric } from "@/modules/bi/domain/report";

const phrases: [RegExp, Metric][] = [
  [/outstanding (?:loan |financing )?principal|loan balance|مانده (?:اصل )?(?:وام|تسهیلات)/i, "outstandingPrincipal"],
  [/principal (?:re)?paid|اصل بازپرداخت شده/i, "principalPaid"],
  [/interest paid|بهره پرداخت شده|سود پرداخت شده وام/i, "interestPaid"],
  [/fees paid|کارمزد پرداخت شده/i, "feesPaid"],
  [/financing (?:proceeds|draws)|مبلغ وام دریافتی/i, "financingDraws"],
  [/upcoming (?:loan|debt|installments)|اقساط پیش رو/i, "upcomingDebt"],
  [/overdue (?:loan|debt|installments)|اقساط معوق/i, "overdueDebt"],
];
export const financingMetric = (s: string) => phrases.find(([pattern]) => pattern.test(s))?.[1];
export function financingEntity(s: string) {
  if (/\b(?:repayments?)\b|بازپرداخت/.test(s.toLowerCase())) return "repayment";
  if (/\b(?:installments?)\b|قسط|اقساط/.test(s.toLowerCase())) return "installment";
  if (/\b(?:facilit(?:ies|y)|loans?)\b|وام|تسهیلات/.test(s.toLowerCase())) return "facility";
}
