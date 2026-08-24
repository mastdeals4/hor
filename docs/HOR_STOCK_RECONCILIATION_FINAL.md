# HOR Stock Reconciliation Final

Date: 2026-08-24

## 1. Before

The read-only baseline reported:

- 0 product-cache mismatches
- 0 variant-cache mismatches
- 0 negative godown-stock rows
- 41 duplicate-looking movement groups
- 3 gemstone piece/quantity mismatches
- 1 variant-shape anomaly
- 3 non-cancelled DC lines missing godown
- 0 orphan purchase movements

## 2. Confirmed errors

None. The available evidence proves anomalies exist, but does not prove a
specific historical posting is incorrect or identify a safe expected balance.

## 3. Repairs performed

None. No database write, adjustment RPC, deletion, cache rewrite, piece update,
or DC update was performed.

## 4. Legitimate historical anomalies left untouched

The repeated manual `stock_edit` / `adjustment` patterns are consistent with
historical/manual workflows, but remain formally ambiguous until document-level
review. They were left untouched.

## 5. Ambiguous items requiring user decision

- All 41 duplicate-looking movement groups, including the Iron Lingum purchase
  pair.
- All three gemstone piece/quantity mismatches.
- The zero-quantity Iron Round Helix null-variant row.
- All three missing-godown lines on DC/2606/009.
- Migration-history bookkeeping divergence.

## 6. After reconciliation

Because no repairs were performed, the authoritative live state remains
unchanged and the baseline results remain applicable: product and variant
caches reconcile globally, with the anomalies listed above still present.

## 7. Exact remaining issues

The next controlled review requires privileged detail access to retrieve every
individual `product_units.id` and to join the affected movements to purchase,
receiving, dispatch and return documents. The current environment was denied
the required SQL privilege, so no correction can be safely classified or
executed from this run.

