# HOR Forensic Stock Reconciliation

Date: 2026-08-24  
Project: `gtyxjbpbsvzdqfiamnvh`  
Scope: forensic review only; no historical data was modified.

## Access and method

The analysis uses the live read-only reconciliation results and retained
read-only extracts documented in `HOR_RECONCILIATION_ANOMALY_REPORT.md`.
The current environment could not execute a new privileged SQL detail query
(the Supabase Management API reported insufficient privileges and the CLI dump
requires unavailable Docker support). Therefore individual `product_units.id`
values and additional document joins are **not available in this run**. No
repair was attempted under that access limitation.

Authoritative physical stock remains `godown_stock.quantity`.

## Classification summary

| Anomaly | Classification | Current stock | Expected stock | Difference | Repair |
|---|---|---:|---:|---:|---|
| 41 duplicate-looking movement groups | AMBIGUOUS (with historical/manual pattern) | Cache and godown totals reconcile globally | Not safely derivable from movement counts | Undetermined | None |
| New Yellow Citrine Lingum | AMBIGUOUS | 5 | Undetermined; 15 in-stock pieces observed | Undetermined | None |
| New Spatik Lingum | AMBIGUOUS | 0 | Undetermined; 44 in-stock pieces observed | Undetermined | None |
| New Pink Quartz Lingam | AMBIGUOUS | 10 | Undetermined; 11 in-stock pieces observed | Undetermined | None |
| Iron Round Helix null-variant row | AMBIGUOUS / likely harmless legacy placeholder | 0 | 0 or reclassified placeholder | Undetermined | None |
| DC/2606/009 missing godowns (3 lines) | AMBIGUOUS | Not attributable without godown | Undetermined | Undetermined | None |
| Migration history divergence | MIGRATION-HISTORY ISSUE | N/A | N/A | N/A | None |

No anomaly met the standard for **CONFIRMED ERROR**. Consequently, no
auditable adjustment RPC was called and no correction migration was created.

## 1. Duplicate movement groups (41)

The complete group-by-group evidence (all movement IDs, references, products,
godowns, quantities, counts and date spans) is in the report cited above,
section 1. The groups are predominantly repeated `adjustment` / `stock_edit`
rows with empty or reused references, including large historical clusters for
White Stone Lingum. One purchase-reference pair exists for Iron Lingum,
quantity 63, purchase entry `ee07c333-6925-4cb5-8896-e2c7321c36bb`.

**Evidence and reconstruction:** The detector identifies identical-looking
history rows; it does not establish whether a row represented a snapshot,
repeated manual authorization, or an additional physical posting. Current
product and variant caches reconcile with aggregate godown stock, and no
negative stock or orphan purchase movement was found in the baseline.

**Classification:** AMBIGUOUS. The manual clusters may be legitimate historical
stock-edit history. The Iron Lingum pair requires purchase-entry and receiving
document review before any conclusion.

**Current stock / expected stock / difference:** A per-group expected balance
cannot be calculated safely from duplicate counts; movement history is not the
physical balance. No difference is asserted.

**Proposed correction:** None. Do not delete rows. Obtain signed document-level
evidence and, if a specific over-post is proven, use a separate auditable
adjustment through the stock kernel.

**Confidence:** High that repeated-looking rows exist; low that any particular
row is erroneous.

## 2. Gemstone piece/quantity mismatches

All observed in-stock pieces were assigned to Main Warehouse
(`b719b338-75f2-4065-b225-e7b5d593e926`). The exact product IDs and current
aggregate quantities are confirmed below. Individual piece IDs were not
available from the retained extract, and a fresh privileged detail query was
blocked as described above.

### New Yellow Citrine Lingum

- Product ID: `2ccef55c-2d5b-4c64-b3a6-a161c2f669b1`
- Current `godown_stock.quantity`: 5
- In-stock `product_units` count: 15
- Difference observed: 10 more pieces than aggregate quantity
- Related history: no document-level linkage sufficient to identify which
  pieces or movement is authoritative.

**Classification:** AMBIGUOUS. The count mismatch is confirmed, but the correct
physical state cannot be inferred from counts alone.

### New Spatik Lingum

- Product ID: `9282652e-3e42-4ebb-9c4d-d5e7ae602a29`
- Current `godown_stock.quantity`: 0
- In-stock `product_units` count: 44
- Difference observed: 44 more pieces than aggregate quantity
- Related history: duplicate movement groups 8–13 include this product, but
  those rows do not prove which piece records should be changed.

**Classification:** AMBIGUOUS. Do not delete pieces or increase stock merely to
match the piece count.

### New Pink Quartz Lingam

- Product ID: `e23afa0e-84e9-4c54-aed5-9d4fdb53b1b3`
- Current `godown_stock.quantity`: 10
- In-stock `product_units` count: 11
- Difference observed: 1 more piece than aggregate quantity
- Related history: no sufficient document linkage to identify the missing or
  extra physical event.

**Classification:** AMBIGUOUS. No correction is safe without piece-level and
document-level evidence.

**Proposed correction for all three:** Re-run a privileged query returning each
`product_units.id`, status, godown, weight, created date and linked order/stock
records; then obtain operator evidence. No automatic piece deletion or stock
adjustment is justified now.

**Confidence:** High that count mismatches exist; low on the correct physical
state.

## 3. Variant-shape anomaly

- `godown_stock.id`: `ab268985-5e43-4409-a5c1-aeffa41eccca`
- Product: Iron Round Helix
- Product ID: `58b6fa1e-c686-4af1-88b2-7576f6f13479`
- Product type: `variant`
- Godown: Main Warehouse (`b719b338-75f2-4065-b225-e7b5d593e926`)
- `variant_id`: NULL
- Quantity: 0.000
- Updated: 2026-06-16 06:38:45 UTC
- Linked movement: none identified

**Classification:** AMBIGUOUS, likely a harmless legacy placeholder. Because the
quantity is zero, no current physical balance is demonstrably wrong; however,
removing or reclassifying the row could affect future variant joins.

**Proposed correction:** None without schema/document review and owner approval.

**Confidence:** High on row shape and zero quantity; medium on harmlessness.

## 4. DC/2606/009 missing godowns

All three lines belong to DC `3eabc5e2-c42b-4e0f-a95e-7157d633dd0f`
(`DC/2606/009`), status `invoiced`, date 2026-06-30, originating SO
`8f6a9c24-8e9c-4bb7-843e-047fff671e7e` (`SO/2606/007`):

| DC item ID | Product / ID | Quantity | Current godown |
|---|---|---:|---|
| `17163574-f66d-49c7-a90e-8465ad867284` | Moti (Kg) / `25eff931-f868-4831-bf7a-262c0697c225` | 0.200 | NULL |
| `82a02a0d-024e-4556-8f5d-8b1746141a2d` | Ring / `e64993da-7042-4264-ab88-32ec8beaa90d` | 1 | NULL |
| `c1cdfeb9-a55d-443d-9b4d-e2381bdf7dd7` | North Ling Bhairavi / `9bce5048-20aa-4d35-9f8a-5b98a4c155bc` | 1 | NULL |

No reliable stock-movement IDs or operation keys can be attributed to these
lines from the retained joins. The source SO, customer and dispatch evidence
needed to prove a warehouse was not available in this run.

**Classification:** AMBIGUOUS. Do not infer a godown and do not rewrite the DC.

**Proposed correction:** Obtain the original dispatch/godown evidence. If a
godown is proven, prepare a separately approved correction plan; none is
performed here.

**Confidence:** High that the field is NULL; low on intended warehouse.

## 5. Migration-history divergence

Remote history has 86 entries; local files have 89 timestamped migrations.
All remote timestamps exist locally, with 33 local-only files. The core
stabilization SQL was applied directly and verified live but is not recorded in
the remote history; the staged website migration remains intentionally
unapplied.

**Classification:** MIGRATION-HISTORY ISSUE, not a confirmed data/schema error.

**Proposed correction:** Perform a schema diff and obtain owner approval before
any migration bookkeeping repair. Do not run blanket `supabase db push`.

## Repair result

Confirmed errors repaired: **0**.  
Historical rows deleted: **0**.  
Stock quantities changed: **0**.  
Product-unit rows changed: **0**.  
DC godowns filled: **0**.

