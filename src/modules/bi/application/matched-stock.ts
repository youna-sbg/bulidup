import { sql } from "drizzle-orm";
import type { Transaction } from "@/server/auth/access";

// Never carry a stale balance forward. Each known location needs one count on the closing date.
export async function closingCounts(tx:Transaction,org:string,item:string,variant:string,unit:string,ends:string[]) {
  if(!ends.length)return [];
  const {rows}=await tx.execute<{day:string;amount:string|null;n:number}>(sql`
    with dates as (select value::date as day from jsonb_array_elements_text(${JSON.stringify(ends)}::jsonb)),
    counts as (select location,as_of,count(*) as n,sum(quantity) as qty from model_stock
      where org_id=${org} and basis='fact' and status='active' and item=${item} and coalesce(variant,'')=${variant}
      and as_of<=(select max(day) from dates) group by location,as_of),
    locations as (select location,min(as_of) first_day from counts group by location)
    select d.day::text,case when count(l.location)>0 and bool_and(coalesce(c.n,0)=1) and exists
      (select 1 from model_item where org_id=${org} and code=${item} and basis='fact' and status='active' and unit_of_measure=${unit})
      then sum(c.qty)::text end as amount,coalesce(sum(c.n),0)::int as n from dates d
    left join locations l on l.first_day<=d.day left join counts c on c.location=l.location and c.as_of=d.day group by d.day`);
  return rows;
}
