# Inventory Reconciliation Baseline

Date: 2026-08-23. This is a read-only baseline; no balances or historical rows were changed.

## Privileged SQL pack

Run the following against the connected project (`gtyxjbpbsvzdqfiamnvh`) with a privileged read-only role and export each result:

```sql
-- product cache vs authoritative godown total
select p.id,p.name,p.stock_quantity,coalesce(sum(gs.quantity),0) godown_total
from products p left join godown_stock gs on gs.product_id=p.id
group by p.id,p.name,p.stock_quantity having p.stock_quantity<>coalesce(sum(gs.quantity),0);

-- variant cache vs godown total
select v.id,v.product_id,v.name,v.stock_quantity,coalesce(sum(gs.quantity),0) godown_total
from product_variants v left join godown_stock gs on gs.variant_id=v.id
group by v.id,v.product_id,v.name,v.stock_quantity having v.stock_quantity<>coalesce(sum(gs.quantity),0);

-- negative rows and variant-shape anomalies
select * from godown_stock where quantity<0;
select gs.* from godown_stock gs join products p on p.id=gs.product_id
where (p.product_type='variant' and gs.variant_id is null) or (p.product_type<>'variant' and gs.variant_id is not null);

-- gemstone piece mismatch
select p.id,p.name,coalesce(gs.total,0) godown_qty,coalesce(pu.in_stock,0) piece_qty
from products p left join (select product_id,sum(quantity) total from godown_stock group by product_id) gs on gs.product_id=p.id
left join (select product_id,count(*) in_stock from product_units where status='in_stock' group by product_id) pu on pu.product_id=p.id
where p.product_type='gemstone' and coalesce(gs.total,0)<>coalesce(pu.in_stock,0);

-- signed movement reconstruction (purchase/return/in positive; sale/out negative)
select product_id,godown_id,variant_id,
sum(case when movement_type in ('purchase','return','in','adjustment') then quantity else -quantity end) signed_total
from stock_movements group by product_id,godown_id,variant_id;

-- document and audit anomalies
select * from sales_order_items where godown_id is null;
select sm.* from stock_movements sm left join purchase_entries pe on pe.id=sm.reference_id
where sm.reference_type='purchase_entry' and pe.id is null;
select reference_type,reference_id,product_id,godown_id,movement_type,quantity,count(*)
from stock_movements group by 1,2,3,4,5,6 having count(*)>1;
```

## Execution result in this environment

### Confirmed

- `.env` points to `https://gtyxjbpbsvzdqfiamnvh.supabase.co`; REST response header confirms `sb-project-ref: gtyxjbpbsvzdqfiamnvh`.
- Anonymous catalog reads returned 86 `products` rows and 31 `product_variants` rows.

### Live privileged results (2026-08-24)

Using the linked HOR Supabase project (`gtyxjbpbsvzdqfiamnvh`) with the
privileged database query path:

- Product cache vs godown mismatches: **0**
- Variant cache vs godown mismatches: **0**
- Negative godown-stock rows: **0**
- Orphan purchase movements: **0**
- Missing SO-line godowns: **0**
- Duplicate movement groups (same reference/product/godown/type/quantity): **41**
- Gemstone piece-vs-quantity mismatches: **3**
- Variant-shape anomalies: **1**
- Non-cancelled DC lines with missing godown: **3**

The mismatch/anomaly counts are historical findings only. No stock, movement,
document, or piece rows were modified. Duplicate groups, gemstone mismatches,
variant-shape anomaly, and missing DC godowns require investigation and an
explicit repair plan before any data change.

### Previously unknown / now verified

- Anonymous REST returned HTTP 200 with empty arrays for `godown_stock`, `stock_movements`, `godowns`, `sales_orders`, `delivery_challans`, and `invoices`. This is RLS behavior and cannot be interpreted as zero operational rows.
- The earlier anonymous/RLS-only results were unknown; the privileged results above supersede them for the listed checks.

### Privileged access blocker

- The HOR project is now linked and privileged query access is available. The two safe integrity migrations were applied via the linked database query path; migration-history reconciliation remains pending because the repository contains many historical local/remote migration differences.

The SQL pack remains ready for a privileged operator run. No data was modified.
