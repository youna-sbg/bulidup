import { sql } from "drizzle-orm";
import type { Transaction } from "@/server/auth/access";

export async function reportOptions(tx: Transaction, org: string) {
  const currencies = await tx.execute<{ currency: string; preferred: boolean }>(sql`
      with profile as (select currency from model_profile where org_id=${org} and basis='fact' and status='active')
      select currency, currency in (select currency from profile) as preferred from (
        select currency from profile
        union
        select currency from model_invoice where org_id=${org} and basis='fact' and status='active'
        union select currency from model_expense where org_id=${org} and basis='fact' and status='active'
        union select currency from model_account where org_id=${org} and basis='fact' and status='active'
        union select currency from model_item where org_id=${org} and basis='fact' and status='active'
        union select currency from model_order where org_id=${org} and basis='fact' and status='active'
        union select currency from model_facility where org_id=${org} and basis='fact' and status='active'
      ) currencies where currency is not null order by preferred desc, currency limit 200`);
  const accounts = await tx.execute<{ currency: string; code: string; name: string }>(sql`select currency, code, name from model_account
      where org_id=${org} and basis='fact' and status='active' and kind='asset' order by code limit 501`);
  const defaultCurrency = currencies.rows[0]?.currency ?? "XXX";
  return { defaultCurrency, currencies: [...new Set([defaultCurrency, ...currencies.rows.map(r => r.currency)])],
    accounts: accounts.rows.slice(0, 500), moreAccounts: accounts.rows.length > 500 };
}
