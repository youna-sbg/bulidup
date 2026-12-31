import { sql } from "drizzle-orm";
import type { Transaction } from "@/server/auth/access";
import { evidenceMetrics, ReportProblem, type Aggregate, type BaseMetric, type Filters, type Metric, type Period } from "../domain/report";

const ref = (alias: string, column: string) => sql`${sql.identifier(alias)}.${sql.identifier(column)}`;
const fact = (alias: string, org: string) => sql`${ref(alias, "org_id")} = ${org} and ${ref(alias, "status")} = 'active' and ${ref(alias, "basis")} = 'fact'`;
const bounded = (alias: string, day: string) => sql`${ref(alias, day)} between (select min(lo) from periods) and (select max(hi) from periods)`;
const provenance = (alias: string) => sql.join(["code", "version", "updated", "batch", "source_row"].map(col => ref(alias, col)), sql`, `);
const bucketTable = (buckets: Period[]) => sql`periods as (select * from jsonb_to_recordset(${JSON.stringify(buckets.map(p => ({ id: p.id, lo: p.start, hi: p.end })))}::jsonb)
    as p(id int, lo date, hi date))`;
const bookedLines = (org: string) => sql`model_line l join model_order o on ${fact("o", org)} and o.code = l.order_ref and o.state in ('confirmed', 'fulfilled')`;
const prorated = (amount: ReturnType<typeof sql>) => sql`((${amount})::numeric(90,40) * (least(p.hi,c.ends)-greatest(p.lo,c.starts)+1))/(c.ends-c.starts+1)`;
const scope = (org: string, { currency, cash }: Filters, buckets: Period[]) => sql`
  with ${bucketTable(buckets)},
  invoices as materialized (
    select i.* from model_invoice i where ${fact("i", org)} and i.state = 'issued' and i.currency = ${currency}
      and i.issued <= (select max(hi) from periods)
  ),
  payments as materialized (
    select y.* from model_payment y join invoices i on i.code = y.invoice
    where ${fact("y", org)} and y.currency = ${currency} and y.paid >= i.issued and y.paid <= (select max(hi) from periods)
  ),
  facilities as (
    select f.* from model_facility f where ${fact("f",org)} and f.currency=${currency}
      and f.state in ('active','closed') and f.drawn <= (select max(hi) from periods)
  ),
  installments as (
    select s.*, f.currency, f.drawn from model_installment s join facilities f on f.code=s.facility where ${fact("s",org)}
  ),
  repayments as (
    select r.*, s.currency, s.due, s.facility from model_repayment r join installments s on r.installment=s.code
      where ${fact("r",org)} and r.paid between s.drawn and (select max(hi) from periods)
  ),
  interval_flows(metric, day, unit, amount, kind, code, version, updated, batch, source_row, item, category, branch, business_unit, party, project) as (
    select 'revenue', i.issued, i.currency, i.amount, 'invoice', ${provenance("i")}, null, null, null, null, i.party, o.project
    from invoices i left join model_order o on ${fact("o", org)} and o.code = i.order_ref and o.direction = 'sale'
    where i.direction = 'sale' and ${bounded("i", "issued")}
    union all
    select case when e.kind = 'direct' then 'direct' else 'opex' end, e.incurred, e.currency, e.amount, 'expense', ${provenance("e")},
      t.code, t.category, u.branch, u.code, null, null
    from model_expense e left join model_unit u on ${fact("u", org)} and u.code = e.business_unit
      left join model_item t on ${fact("t", org)} and t.code = e.item
    where ${fact("e", org)} and e.currency = ${currency} and ${bounded("e", "incurred")}
    union all
    select case when i.direction = 'sale' then 'receipts' else 'disbursements' end, y.paid, i.currency, y.amount, 'payment', ${provenance("y")},
      null, null, null, null, i.party, null
    from payments y join invoices i on i.code = y.invoice where ${bounded("y", "paid")}
    union all
    select 'cashFlow', j.posted, j.currency, case when j.debit = ${cash ?? null} then j.amount else -j.amount end, 'entry', ${provenance("j")},
      null, null, null, null, null, null
    from model_entry j where ${fact("j", org)} and j.currency = ${currency} and ${cash ?? null} in (j.debit, j.credit) and ${bounded("j", "posted")}
    union all
    select m.metric, o.ordered, m.unit, m.amount, 'line', ${provenance("l")}, t.code, t.category, null, null, o.party, o.project
    from ${bookedLines(org)}
      left join model_item t on ${fact("t", org)} and t.code = l.item
      cross join lateral (values
        ('demand', coalesce(t.unit_of_measure, 'Unclassified: ' || l.item), l.quantity, o.direction = 'sale'),
        ('volume', coalesce(t.unit_of_measure, 'Unclassified: ' || l.item), l.quantity, o.direction = 'sale' and o.state = 'fulfilled'),
        ('salesValue', o.currency, l.quantity*l.unit_price, o.direction = 'sale' and o.state = 'fulfilled' and o.currency = ${currency}),
        ('purchaseVolume', coalesce(t.unit_of_measure, 'Unclassified: ' || l.item), l.quantity, o.direction = 'purchase' and o.state = 'fulfilled'),
        ('purchases', o.currency, l.quantity*l.unit_price, o.direction = 'purchase' and o.state = 'fulfilled' and o.currency = ${currency})
      ) m(metric, unit, amount, take)
    where ${fact("l", org)} and ${bounded("o", "ordered")} and m.take
    union all
    select m.metric, o.ordered, 'orders', 1, 'order', ${provenance("o")}, null, null, null, null, o.party, o.project
    from model_order o cross join lateral (values ('purchaseOrders', true), ('fulfilledPurchases', o.state = 'fulfilled')) m(metric, take)
    where ${fact("o", org)} and o.direction = 'purchase' and o.state in ('confirmed', 'fulfilled') and ${bounded("o", "ordered")} and m.take
  ),
  stock_days as (
    select distinct on (s.item, s.variant, s.location, s.as_of) s.*,
      count(*) over (partition by s.item, s.variant, s.location, s.as_of) as duplicates
    from model_stock s where ${fact("s", org)} and s.as_of <= (select max(hi) from periods)
    order by s.item, s.variant, s.location, s.as_of, s.updated desc, s.code
  ),
  stock_spans as (
    select s.*, lead(s.as_of) over (partition by s.item, s.variant, s.location order by s.as_of) as next_date from stock_days s
  ),
  payment_balances as (
    select p.id, y.invoice, sum(y.amount) as total, max(y.updated) as updated, max(y.paid) as paid, count(*)::int as sources
    from payments y join periods p on y.paid <= p.hi group by p.id, y.invoice
  ),
  contributions(bucket, metric, day, unit, amount, kind, code, version, updated, batch, source_row,
      item, category, branch, business_unit, party, project, related, related_count, related_day) as (
    select p.id, f.*, null::text, 0, null::date from interval_flows f join periods p on f.day between p.lo and p.hi
    union all
    select p.id, m.metric, f.drawn, f.currency, f.principal, 'facility', ${provenance("f")},
      null,null,null,null,null,null,null,0,null
    from facilities f join periods p on f.drawn<=p.hi
      cross join lateral (values ('outstandingPrincipal',true),('financingDraws',f.drawn>=p.lo)) m(metric,take) where m.take
    union all
    select p.id, case when s.due<p.hi then 'overdueDebt' else 'upcomingDebt' end, s.drawn, s.currency,
      s.principal+s.interest+s.fee,'installment', ${provenance("s")},null,null,null,null,null,null,s.facility,0,null
    from installments s join periods p on s.drawn<=p.hi and s.due<=p.hi+30
    union all
    select p.id,m.metric,r.paid,r.currency,m.amount,'repayment', ${provenance("r")},null,null,null,null,null,null,r.installment,0,null
    from repayments r join periods p on r.paid<=p.hi
      cross join lateral (values ('outstandingPrincipal',-r.principal,true),('principalPaid',r.principal,r.paid>=p.lo),
        ('interestPaid',r.interest,r.paid>=p.lo),('feesPaid',r.fee,r.paid>=p.lo),
        ('overdueDebt',-(r.principal+r.interest+r.fee),r.due<p.hi),('upcomingDebt',-(r.principal+r.interest+r.fee),r.due between p.hi and p.hi+30)) m(metric,amount,take) where m.take
    union all
    select p.id, m.metric, i.issued, i.currency, greatest(0, i.amount - coalesce(y.total, 0))*m.include, 'invoice',
      i.code, i.version, greatest(i.updated, y.updated), i.batch, i.source_row, null, null, null, null, i.party, null,
      i.code, coalesce(y.sources, 0), y.paid
    from invoices i join periods p on i.issued <= p.hi
      left join payment_balances y on y.id = p.id and y.invoice = i.code
      cross join lateral (values
        (case when i.direction = 'sale' then 'receivable' else 'payable' end, 1),
        (case when i.direction = 'sale' then 'overdueAR' else 'overdueAP' end, (i.due < p.hi)::int)
      ) m(metric, include)
    union all
    select p.id, 'closingCash', j.posted, j.currency, case when j.debit = ${cash ?? null} then j.amount else -j.amount end, 'entry', ${provenance("j")},
      null, null, null, null, null, null, null, 0, null
    from model_entry j join periods p on j.posted <= p.hi
    where ${fact("j", org)} and j.currency = ${currency} and ${cash ?? null} in (j.debit, j.credit)
    union all
    select p.id, m.metric, s.as_of, m.unit, case when s.duplicates = 1 then m.amount end, 'stock',
      s.code, s.version, greatest(s.updated, t.updated), s.batch, s.source_row,
      t.code, t.category, l.branch, null, null, null, null, 0, null
    from periods p cross join lateral (values (p.hi, false), (p.lo - 1, true)) d(day, opening)
      join stock_spans s on s.as_of <= d.day and (s.next_date is null or s.next_date > d.day)
      left join model_item t on ${fact("t", org)} and t.code = s.item
      left join model_location l on ${fact("l", org)} and l.code = s.location
      cross join lateral (values
        (case when d.opening then 'openingStock' else 'stock' end, coalesce(t.unit_of_measure, 'Unclassified: ' || s.item), s.quantity, true),
        (case when d.opening then 'openingValue' else 'inventoryValue' end, ${currency}::text, s.quantity*t.unit_cost, t.currency is null or t.currency = ${currency}),
        ('reorder', 'positions', (s.quantity <= s.reorder_level)::int::numeric, not d.opening),
        ('excess', 'positions', (s.reorder_level > 0 and s.quantity > 3*s.reorder_level)::int::numeric, not d.opening)
      ) m(metric, unit, amount, take) where m.take
    union all
    select p.id, 'staff', e.hire_date, 'people', (e.end_date is null or e.end_date >= p.hi)::int, 'employee', ${provenance("e")},
      null, null, u.branch, u.code, null, null, null, 0, null
    from model_employee e join periods p on e.hire_date <= p.hi
      left join model_unit u on ${fact("u", org)} and u.code = e.business_unit where ${fact("e", org)}
    union all
    select p.id, m.metric, c.starts, r.kind || ': ' || r.capacity_unit,
      ${prorated(sql`m.amount`)}, 'capacity', ${provenance("c")},
      null, null, u.branch, u.code, null, null, null, 0, null
    from model_capacity c join periods p on c.starts <= p.hi and c.ends >= p.lo
      join model_resource r on ${fact("r", org)} and r.code = c.resource
      left join model_unit u on ${fact("u", org)} and u.code = r.business_unit
      cross join lateral (values ('available', c.available), ('reserved', c.reserved)) m(metric, amount)
    where ${fact("c", org)}
    and c.starts <= (select max(hi) from periods) and c.ends >= (select min(lo) from periods)
  )`;

const aggregated = sql`case when count(*) filter (where amount is null) > 0 then null else sum(amount)::text end as amount,
  (count(*) + sum(related_count))::int as sources, count(*) filter (where amount is null)::int as missing,
  max(greatest(day, related_day))::text as latest, max(updated)::text as updated`;

export async function actuals(tx: Transaction, org: string, filters: Filters, periods: Period[]) {
  const { rows } = await tx.execute<Aggregate>(sql`${scope(org, filters, periods)}
    select bucket, metric, unit, ${aggregated} from contributions group by bucket, metric, unit
    order by bucket, metric, unit limit 30001`);
  if (rows.length > 30000) throw new ReportProblem("This report has too many unit and period combinations. Shorten the range or use a coarser aggregation.");
  return rows;
}

export type ForecastObservation = { bucket: number; metric: "demand" | "fixed" | "variable" | "capacity";
  amount: string | null; sources: number; latest: string; example: string };

export async function forecastActuals(tx: Transaction, org: string, periods: Period[], target: {
  item: string; variant: string; unit: string | null; currency: string; resource: string; resourceUnit: string | null;
}) {
  if (!periods.length) return [];
  const {item, variant, unit, currency, resource, resourceUnit} = target;
  const {rows} = await tx.execute<ForecastObservation>(sql`with ${bucketTable(periods)},
    item_scope as (select 1 from model_item t where ${fact("t", org)} and t.code=${item} and t.unit_of_measure=${unit}
      and (${variant}='' or exists (select 1 from model_variant v where ${fact("v", org)} and v.code=${variant} and v.item=t.code))),
    observations as (
      select p.id bucket, 'demand' metric, case when bool_and(o.delivery is not null) then sum(l.quantity)::text end amount,
        count(*)::int sources, max(greatest(o.updated,l.updated))::text latest, min('line '||l.code||' v'||l.version||' / order '||o.code||' v'||o.version) example
      from ${bookedLines(org)} join periods p on (o.delivery between p.lo and p.hi or (o.delivery is null and o.ordered<=p.hi))
      where ${fact("l", org)} and o.direction='sale' and o.currency=${currency} and l.item=${item} and coalesce(l.variant,'')=${variant}
        and exists (select 1 from item_scope) group by p.id
      union all
      select p.id, case when e.kind in ('direct','variable') then 'variable' else 'fixed' end, sum(e.amount)::text,
        count(*)::int,max(e.updated)::text,min('expense '||e.code||' v'||e.version)
      from model_expense e join periods p on e.incurred between p.lo and p.hi where ${fact("e",org)} and e.currency=${currency} group by 1,2
      union all
      select p.id,'capacity',case when bool_and(c.reserved is not null and c.available>=c.reserved)
        and range_agg(daterange(c.starts,c.ends,'[]')) @> daterange(p.lo,p.hi,'[]')
        and sum(least(c.ends,p.hi)-greatest(c.starts,p.lo)+1)=p.hi-p.lo+1 then sum(${prorated(sql`c.available-c.reserved`)})::text end,
        count(*)::int,max(greatest(c.updated,r.updated))::text,min('capacity '||c.code||' v'||c.version||' / resource '||r.code||' v'||r.version)
      from model_capacity c join model_resource r on ${fact("r",org)} and r.code=c.resource and r.capacity_unit=${resourceUnit}
      join periods p on c.starts<=p.hi and c.ends>=p.lo where ${fact("c",org)} and c.resource=${resource} and exists (select 1 from item_scope)
      group by p.id,p.lo,p.hi
    ) select * from observations`);
  return rows;
}

export const dimensions = ["item", "category", "branch", "business_unit", "party", "project"] as const;
export type Breakdown = Omit<Aggregate, "bucket"> & { dimension: typeof dimensions[number]; code: string; name: string | null };
export async function breakdowns(tx: Transaction, org: string, filters: Filters, period: Period) {
  const { rows } = await tx.execute<Breakdown>(sql`${scope(org, filters, [period])},
    grouped as (
      select d.dimension, d.code, metric, unit, ${aggregated} from contributions
      cross join lateral (values ('item', item), ('category', category), ('branch', branch),
        ('business_unit', business_unit), ('party', party), ('project', project)) d(dimension, code)
      where d.code is not null and metric in ('revenue','volume','demand','salesValue','direct','opex',
        'purchases','purchaseOrders','fulfilledPurchases','inventoryValue','stock','staff','available','reserved','receivable','payable')
      group by d.dimension, d.code, metric, unit
    ), ranked as (
      select *, row_number() over (partition by dimension order by sources desc, code, metric, unit) as rank from grouped
    ) select g.dimension, g.code, g.metric, g.unit, g.amount, g.sources, g.missing, g.latest, g.updated,
      coalesce(i.name, c.name, b.name, u.name, y.name) as name
    from ranked g
      left join model_item i on g.dimension = 'item' and ${fact("i", org)} and i.code = g.code
      left join model_category c on g.dimension = 'category' and ${fact("c", org)} and c.code = g.code
      left join model_branch b on g.dimension = 'branch' and ${fact("b", org)} and b.code = g.code
      left join model_unit u on g.dimension = 'business_unit' and ${fact("u", org)} and u.code = g.code
      left join model_party y on g.dimension = 'party' and ${fact("y", org)} and y.code = g.code
    where g.rank <= 100 order by g.dimension, g.rank`);
  return rows;
}

export type EvidenceRow = {
  metric: BaseMetric; kind: string; code: string; version: number; updated: string; batch: string | null;
  sourceRow: number | null; day: string; unit: string; amount: string | null; related: string | null;
};
export async function evidence(tx: Transaction, org: string, filters: Filters, period: Period, metric: Metric) {
  const keys = evidenceMetrics(metric);
  const grouped = filters.dimension ? sql`and ${sql.identifier(filters.dimension)} = ${filters.group}` : sql.empty();
  const { rows } = await tx.execute<EvidenceRow>(sql`${scope(org, filters, [period])}, relevant as (
      select * from contributions where metric in (${sql.join(keys.map(k => sql`${k}`), sql`, `)})
        and (${filters.unit ?? null}::text is null or unit = ${filters.unit ?? null}) ${grouped}
    ), detail as (
      select r.metric, r.kind, r.code, r.version, r.updated, r.batch, r.source_row, coalesce(s.due,r.day) as day, r.unit, r.amount, r.related
        from relevant r left join installments s on r.kind='installment' and r.code=s.code
      union all
      select r.metric, 'payment', y.code, y.version, y.updated, y.batch, y.source_row, y.paid, r.unit, null, y.invoice
        from relevant r join payments y on r.kind='invoice' and y.invoice = r.related
    ) select metric, kind, code, version, updated::text, batch, source_row as "sourceRow", day::text,
      unit, amount::text, related from detail
      order by day desc, kind, code, metric limit 51 offset ${filters.offset}`);
  return { rows: rows.slice(0, 50), more: rows.length > 50 };
}
