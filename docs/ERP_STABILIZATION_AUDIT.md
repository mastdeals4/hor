# HOR ERP — Forensic Stabilization Audit

**Status:** Audit only. No code, migrations, or data were changed.  
**Date:** 2026-08-23  
**Standard:** Sunrise / SAPJ-class inventory integrity (single physical SOT, atomic movements, DB enforcement, idempotency, godown/batch consistency, no double deduction).  
**Target for implementer:** Codex should implement this document in sequence without inventing a parallel stock system.

---

## How this audit was performed

1. Full application map from `src/` (SPA, no React Router; page switcher in `src/App.tsx`).
2. All `supabase/migrations/` read as the intended live schema (latest timestamp wins). Duplicate/conflicting migrations are called out.
3. Live project from `.env`: `https://gtyxjbpbsvzdqfiamnvh.supabase.co` (ref `gtyxjbpbsvzdqfiamnvh`).
4. Supabase MCP is authenticated only to org **anzen** / project **avira**. It **cannot** `execute_sql` on this project. Do not treat MCP as having verified live constraints.
5. Anon REST **can** read `products` (86 rows) and `product_variants` (31 rows), including `stock_quantity`. Anon REST returns **empty arrays** (HTTP 200) for `godown_stock`, `godowns`, `stock_movements`, `sales_orders`, `delivery_challans`, `invoices`. That is RLS, not “zero operational data”.
6. Therefore **live product-vs-godown and movement-vs-balance mismatches could not be listed with IDs**. Codex’s first implementation step is a **read-only SQL pack** (section 30) run as a privileged role.

**Do not assume the UI is correct.** Several pages still read cached `products.stock_quantity` while writes go through `godown_stock`.

---

## 1. Executive Summary

This ERP already contains the **shape** of a correct inventory kernel:

- Physical stock is supposed to live in **`godown_stock`**.
- All qty changes are supposed to go through **`post_stock_movement`** (`SECURITY DEFINER`, `FOR UPDATE`, reject negative qty, rewrite `products.stock_quantity` as the sum).
- Sales flow is supposed to be **SO → DC → Invoice**, with **physical deduction only on DC**.
- Unique partial indexes exist for one active DC per SO and one active invoice per DC.
- Invoice RPC is idempotent (returns existing invoice).

It is **not** Sunrise-grade yet. The kernel is surrounded by:

- A **cached** product total that many screens still treat as truth.
- **Client-orchestrated** multi-step stock operations (transfers, gemstone pieces, purchase receive + ledger) that are not one database transaction.
- **No idempotency key** on `stock_movements`.
- **No reservation** table; “available” is whatever `godown_stock` says at DC time.
- **No batch table**; gemstones use `product_units` with a **second** qty in `godown_stock`.
- **Dead code** that still deducts stock on invoice (`src/services/workflowService.ts` → `onInvoiceCreated`).
- **Staff RLS still allows direct INSERT/UPDATE/DELETE** on `godown_stock` and `stock_movements`.
- **Public catalog leak:** anon can read `products.stock_quantity`.
- A **May 2026 wipe** of all SO/DC/invoice rows (`20260522111415_cleanup_products_and_transactions_v4.sql`) — current documents are post-wipe; historical movement/cache drift may remain.
- **Godown transfer cancel is a UI no-op**; transfer in/out are two sequential RPCs.
- **Purchase over-receive** compares this-batch qty to ordered qty, not remaining qty.
- **Sales order hard-delete** removes DC/invoice rows after cancel, destroying the audit chain.
- **Auth** never calls `getSession()` on mount; profile role defaults to `staff` until `user_profiles` loads.

**Authoritative physical stock (intended and latest RPC):** `godown_stock.quantity` for `(product_id, godown_id, variant_id)`.  
**Not authoritative:** `products.stock_quantity`, `product_variants.stock_quantity`, dashboard/report fallbacks, frontend preflight checks.

Highest-risk production failures:

| ID | Risk | Why |
|----|------|-----|
| C1 | Transfer half-applied | Out RPC succeeds, in RPC fails |
| C2 | Double / lost stock on retry | No movement idempotency |
| C3 | DC skips lines with null `godown_id` | Silent non-deduction |
| C4 | Invoice double-deduct if dead path revived | `onInvoiceCreated` still posts `dispatch` |
| C5 | Gemstone units vs godown_stock diverge | Two writes, not one transaction |
| C6 | Staff can bypass RPC | RLS write on stock tables |
| C7 | Concurrent DC oversell window on missing row | `FOR UPDATE` on no row does not gap-lock; unique index is the backstop |
| C8 | Purchase receive can exceed PO | Remaining vs ordered bug |
| C9 | Return process not idempotent | Status flip after stock RPC, client-side |
| C10 | Cancel/delete after movement | Hard deletes; transfer cancel does nothing |

---

## 2. Current Architecture

**App type:** Vite + React SPA. No URL routes. `src/App.tsx` switches `activePage`. Auth in `src/contexts/AuthContext.tsx`. Supabase JS client in `src/lib/supabase.ts` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

**Companies:** `companies` + `company_id` on documents (multi-entity). Not a full tenant isolation model in RLS (staff policies are “is ERP staff”, not “same company”).

**Modules (pages):**

| Area | Page(s) | Persistence |
|------|---------|-------------|
| Auth | `Login.tsx` | `auth.users` + `user_profiles` |
| Dashboard | `Dashboard.tsx` | Mixed aggregates; low stock from `products.stock_quantity` |
| CRM | `CRM.tsx` | `customers`, notes, files, rate cards, documents |
| Calendar | `Calendar.tsx` | `appointments` + optional Google Calendar |
| Sales | `SalesOrders`, `DeliveryChallan`, `Invoices`, `SalesReturns` | RPCs for SO/DC/Invoice; returns client-side |
| Courier | `Courier.tsx` | `courier_entries` (label/tracking; not stock) |
| Inventory | `Inventory`, `GodownStock`, `GodownTransfer`, `Bundles`, `BulkWeightEditor` | `products`, `godown_stock`, `product_variants`, `product_units` |
| Purchase | `Purchase.tsx` | `purchase_entries` + receive via `processStockMovement` |
| Finance | `Ledger`, `Expenses`, `Journal` | `ledger_entries`, `payments`, `expenses`, `journal_entries`; `customers.balance` / `suppliers.balance` |
| Reports | `Reports.tsx` | Client aggregation; stock prefers godown then product cache |
| Automation | `Automation.tsx` | `automation_rules` |
| Settings | Users, companies, godowns, shipping, website | mixed |
| Website | inquiry leads, product web meta | public RLS for catalog |
| Dead | `DropShipments.tsx` (commented in App), `src/pages/Godowns.tsx` (not imported) | |

**Intended stock write path:**

```
UI → processStockMovement (stockService.ts)
   → rpc post_stock_movement
   → UPDATE/INSERT godown_stock (FOR UPDATE)
   → INSERT stock_movements (qty stored ABS)
   → UPDATE products.stock_quantity = SUM(godown_stock)
```

**Intended sales write path:**

```
create_sales_order(jsonb)           -- no stock
create_delivery_challan(so, jsonb)  -- stock out per line with godown_id
create_invoice(dc, jsonb)           -- ledger only, no stock
cancel_delivery_challan(dc)         -- stock in
cancel_invoice(invoice)             -- ledger reverse, no stock
```

**Parallel / dangerous paths still in repo:**

- `src/services/invoiceService.ts` `createInvoice` — direct `invoices` insert (not referenced by current sales pages).
- `src/services/salesOrderService.ts` — direct SO insert/update/delete (legacy; pages use document flow RPCs).
- `src/services/workflowService.ts` `onInvoiceCreated` — **deducts stock as dispatch against invoice**.
- `src/services/dispatchService.ts` — `dispatches` table status only; **no stock**.
- Godown transfer: two `processStockMovement` calls from the browser.

**Edge functions:** `admin-create-user`, `admin-set-password`, `reset-user-passwords` (service role). Not inventory.

---

## 3. Authoritative Stock Source

### Verdict

| Field / table | Meaning | Authoritative for physical stock? | Updated by | Read by | Derived from |
|---------------|---------|-----------------------------------|------------|---------|--------------|
| `godown_stock.quantity` | Qty of product (and optional variant) **in one godown** | **YES — physical SOT** | `post_stock_movement` (intended); historically triggers/client upserts | DC preflight, GodownStock, Inventory overlay, transfer availability, Reports | Itself |
| `products.stock_quantity` | Cached company-wide total | **NO** | Latest `post_stock_movement` sums all godown rows (including variants). Manual product edits historically wrote this and a **dropped** trigger copied it onto every godown | Dashboard low stock, Inventory list fallback, Sales order product list, Reports fallback, types | **Should** equal `SUM(godown_stock.quantity)` |
| `product_variants.stock_quantity` | Cached variant total | **NO** | Inventory UI when saving variants; **not** updated inside latest `post_stock_movement` | Inventory variant editor | **Should** equal `SUM(godown_stock.quantity) WHERE variant_id =` |
| `stock_movements` | Audit ledger of abs(qty) + `movement_type` | **NO** (history). Reconstructable **if** complete and signed correctly | `post_stock_movement` insert; types: purchase/sale/return/adjustment/in/out (constraint evolved) | Inventory movement drawer | Events |
| `product_units` | Gemstone **pieces** (`in_stock` / `sold`) + optional `godown_id` | **YES for piece identity**; qty SOT is still `godown_stock` | `addGemPieces` / `removeGemPieces` / `markGemPiecesSold` | Inventory gemstone UI | Piece count **should** match godown qty |
| Reservations table | — | **Does not exist** | — | — | Available = physical (no reserve) |
| `batches` / `inventory_transactions` | — | **Do not exist** | — | — | — |
| `customers.balance` / `suppliers.balance` | Cached AR/AP | Finance cache, not stock | Client updates on purchase/payment | Ledger lists | Should match ledger |

### Invariants the DB does **not** currently enforce as constraints

1. `products.stock_quantity = SUM(godown_stock.quantity)` — maintained in RPC, not a generated column / constraint.
2. `product_variants.stock_quantity = SUM(godown_stock WHERE variant_id)` — **not** in latest RPC.
3. Gemstone `COUNT(product_units WHERE status=in_stock)` = godown qty.
4. `godown_stock.godown_id` NOT NULL (column is NOT NULL in create table) but **document lines** `godown_id` are nullable → DC loop skips them.
5. No CHECK that simple products only have `variant_id IS NULL` rows and variant products only have variant rows (migration `20260601082927` tried to redistribute historically mixed rows).

### Dual SOT in the UI (today)

- **Writes:** mostly `post_stock_movement` → `godown_stock`.
- **Reads:**
  - Inventory list: overlays `godown_stock` onto products (correct direction).
  - Dashboard low stock: **`products.stock_quantity` only**.
  - Sales order product dropdown: `products.stock_quantity`.
  - Reports stock tab: `SUM(godown_stock)` **else** `products.stock_quantity`.
  - Transfer availability: `godown_stock` (godown-specific).
  - `checkStockForSalesOrder`: `godown_stock`, **skips lines with null godown**.

If cache and godown diverge, operators will see different numbers on Dashboard vs Godown Stock vs DC.

---

## 4. Actual Database Stock Mismatches

### What was measured live (anon)

- **86 products**, **31 variants**.
- For all 10 `product_type='variant'` products: `products.stock_quantity` **equals** `SUM(product_variants.stock_quantity)` (cache-to-cache only).
- 7 products show cached qty 0 (including gemstone “New Spatik Lingum”).
- **Could not** compute `products.stock_quantity` vs `SUM(godown_stock)` (RLS).
- **Could not** compute movement-derived qty vs `godown_stock`.
- **Could not** list duplicate movements, negative godown rows, orphan movements, or DC-without-movement.

### Known historical corruption (from migrations, already “fixed” in SQL history)

These are **classes** that almost certainly left residue if RPCs ran in the bad window:

1. **`ON CONFLICT (godown_id, product_id)`** after partial unique indexes existed → RPC error or wrong target (`20260516133200`).
2. **Variant movements wrote `variant_id IS NULL` rows** (`20260601084249` description). Variant UI stock and simple-row stock split.
3. **GREATEST(0) clamp** on outflow (`20260417000004`) → movements recorded, qty floored at 0, **lost negative signal**, possible **phantom remaining stock of 0 while extra sales “succeeded”**.
4. **Trigger `sync_godown_stock_on_product_update`**: copying `products.stock_quantity` onto **all** godown rows (`20260401105213`, later dropped). Classic “every warehouse shows total”.
5. **One-time zero of non-main godowns** (`20260403143017`) — data mutation, not a constraint.
6. **May 2026 transactional wipe** of SO/DC/invoices — stock rows for remaining products **not** fully rebuilt from documents.

### Codex must run (read-only) before changing data

See §30. Expected mismatch types to export as CSV:

- Product cache ≠ sum godown
- Variant cache ≠ sum godown for variant
- Godown row with `variant_id` null on a variant product (or the reverse)
- Gemstone piece count ≠ godown qty
- Movement signed sum ≠ godown qty (define sign convention, §28)
- DC items with `godown_id` null
- `stock_movements` with `reference_id` not in parent table (especially after hard delete)
- Duplicate (reference_type, reference_id, product_id, godown_id, movement_type, quantity) counts > 1
- Negative `godown_stock.quantity` if CHECK never applied

Until that pack runs, **do not “fix” balances**.

---

## 5. Godown Audit

**Tables:** `godowns` (`is_active`, later `is_default` / default flag migrations), `godown_stock.godown_id NOT NULL`.

**Where godown comes from:**

| Event | Source | Mandatory? | Backend validate? |
|-------|--------|------------|-------------------|
| SO line | UI per line / default godown helper | Nullable column | `create_sales_order` copies payload; **no** “must have godown” |
| DC | Copied from SO lines | Deduct only if NOT NULL | Silent skip if null |
| Invoice | Copied from DC; **no stock** | — | — |
| Purchase receive | Receive modal `receiveGodownId` / `getDefaultGodownId` | Required in UI (`if (!receiveGodownId) return`) | Not in a receive RPC |
| Transfer | Form from/to | UI required | Not a single RPC |
| Adjustment / inventory edit | Per-godown map in Inventory | Empty godowns skipped | RPC requires godown_id |
| Returns | Invoice item godown, else **first active godown** | Fallback can be wrong warehouse | Client only |
| Gemstone metadata edit | Can set `godown_id` on piece **without** moving `godown_stock` | `updateGemPieceMetadata` | **Qty stays on old godown** |

**Default godown:** `getDefaultGodownId` silently fills transfer “from” and purchase receive. Stale selection possible if godown list changes.

**Wrong-godown UI:** Sales availability on SO list uses **aggregated** `godown_stock` without godown filter in one query (`SalesOrders.tsx` select `product_id, variant_id, quantity`) — can show stock that is not in the line’s godown.

**Reports:** godown valuation uses `godown_stock` (good) but product qty column can fall back to cache (bad).

**RLS:** staff can write `godown_stock` directly (catalog table list in `20260502000005`).

**Dead page:** `src/pages/Godowns.tsx` also posts adjustments via `processStockMovement` but is **not mounted** in `App.tsx`. Settings → `GodownsTab.tsx` is live.

---

## 6. Batch Audit

**There is no `batches` table and no FEFO.**

Closest analogue: **`product_units`** (gemstones).

| Operation | Behavior | Divergence risk |
|-----------|----------|-----------------|
| Receive pieces | Insert `product_units` then `processStockMovement` +count | Insert succeeds, RPC fails → extra pieces, no qty (or reverse) |
| Delete pieces | Read godowns, delete units, adjustment −count | Delete succeeds, RPC fails → missing pieces, qty remains |
| Mark sold on SO | `status=sold` **without** godown_stock change | Physical qty still on godown until DC; piece already “sold” |
| DC | Deducts godown_stock, **does not** flip `product_units` | Pieces can remain `in_stock` after DC |
| Change piece godown | Metadata only | Piece in A, qty still in B |
| Variant | `godown_stock.variant_id` | Deducting without `p_variant_id` hits NULL-variant row (fixed in latest RPC **if** callers pass variant) |

`create_delivery_challan` latest (`20260423093753`) passes `variant_id` into `post_stock_movement`. Simple lines pass null.

**Wrong batch/variant:** If UI omits `variant_id` on a variant product, latest RPC updates the **NULL-variant** row (or inserts one) — physical variant bins unchanged. `checkStockForSalesOrder` uses variant when present; mixed.

---

## 7. Reservation Audit

**Formula in this codebase:**

```
physical(godown, product, variant) = godown_stock.quantity
reserved = 0
available = physical
```

SO confirmation does **not** reserve. Two confirmed SOs can both pass UI checks against the same 10 units; first DC wins; second DC raises insufficient stock (if godown set).

Gemstone `markGemPiecesSold` is a **soft reserve of pieces**, not of `godown_stock`. DC still deducts godown qty. Risk: pieces marked sold, DC fails → pieces stuck sold (`revertGemPiecesSold` on SO edit/cancel only).

**Screens do not share a definition:** Dashboard uses cached product total; DC uses godown+variant.

---

## 8. Purchase Flow Audit

```
purchase_entries (bill: unpaid/partial/paid) + delivery_status
  → user “Receive goods”
  → processStockMovement type=purchase  OR addGemPieces
  → godown_stock ↑
```

| Step | Stock? | Ledger? |
|------|--------|---------|
| Create entry | No | **Yes** credit supplier + increment `suppliers.balance` |
| Edit entry | No stock reverse | Overwrites items; **does not** reverse/rebuild ledger |
| Receive | Yes | No |
| Cancel `cancel_purchase_entry` RPC | Reverse purchase movements | Debit supplier, reduce balance by outstanding |

**Physical stock enters at receive**, not at bill save. Finance liability exists **before** goods — acceptable if documented; currently easy to forget unreceived bills.

**Bugs:**

- Over-receive: remaining delta compared to **ordered**, not remaining (`Purchase.tsx` `handleConfirmReceive`).
- Receive is **not** an RPC: header `received_qty` / `delivery_status` updated after stock RPCs; failure → stock moved, status stale (or opposite if update fails first… actually stock first then status).
- No unique receive batch id → double-click receive can double stock (`useAsyncAction` reduces but does not eliminate).
- `cancel_purchase_entry` reverses **all** `stock_movements` with `reference_type=purchase_entry` and `movement_type=purchase`. Extra receive retries create extra movements; cancel reverses all — OK. Partial receive then cancel reverses received qty — OK if movements complete. Movements without godown skipped historically.
- Unit conversion: none; qty is raw.

PO tables exist (`purchase_orders`) but the live Purchase UI is **purchase_entries**-centric.

---

## 9. Sales Flow Audit

| Event | Stock | Notes |
|-------|-------|-------|
| SO create RPC | None | Status draft/confirmed from payload |
| SO confirm | None | |
| SO reservation | None | |
| DC create RPC | **Out** | Per line with product_id **and** godown_id |
| Invoice create RPC | None | Ledger debit customer |
| SO cancel | None unless DC cancelled first | Unique indexes require cancel DC/invoice first |
| SO **delete** in UI | Cancel RPCs then **hard delete** DC/invoice/SO | Orphan `stock_movements.reference_id` |

Legacy `salesOrderService.createSalesOrder` still inserts without RPC — unused by current pages if imports stay on `documentFlowService`.

---

## 10. SO → DC → Invoice Audit

**Intended (migrations `20260418120000` + hardening + variant DC):**

1. Invoice **cannot** exist without DC (`delivery_challan_id NOT NULL` after backfill).
2. DC **cannot** exist without SO.
3. One **active** DC per SO; one **active** invoice per DC (partial unique indexes).
4. Stock **only** in `create_delivery_challan`.
5. `create_invoice` copies DC lines, writes ledger, sets DC `invoiced`. Idempotent: return existing non-cancelled invoice.

**Violations / holes:**

| Issue | Evidence |
|-------|----------|
| Invoice stock deduct still coded | `workflowService.onInvoiceCreated` → `processStockMovement` type `dispatch`, reference `invoice` |
| Direct invoice insert still coded | `invoiceService.createInvoice` |
| DC without godown: SO invoiced/dispatched, **stock never left** | DC loop `AND godown_id IS NOT NULL` |
| DC create failure | Postgres transaction: no DC row. Good. |
| Invoice create failure after DC | DC remains `created`, stock already out. Correct. Retry invoice is idempotent. |
| Cancel DC | Restores stock; blocked if active invoice |
| Cancel invoice | Ledger reverse; **does not** restore stock (stock still out on DC — correct). DC status trigger/RPC must set DC back to `created` — verify latest `cancel_invoice` + `trg_fn_sync_dc_status` still agree (`20260419071819` vs `20260419043449`) |
| Double DC | Unique index should throw |
| Client preflight | UX only; RPC is authority **if** godown present |

**Drop-ship / B2B:** SO fields `is_b2b`, ship-to; DC copies them. Drop-ship table exists from older migration; App deprecates DropShipments page. Confirm drop-ship does not deduct (if still used via B2B SO with godown).

---

## 11. Returns Audit

**UI states:** pending → approved → processed; delete sets `cancelled`.

| Step | Stock | Once? |
|------|-------|-------|
| Create | No | |
| Approve | No | |
| Process | `processStockMovement` type `return` if `return_to_stock` | **No DB guard** — two clicks / two users can restore twice then set processed |
| Cancel after process | Status cancelled **without** reversing stock | `handleDelete` |
| Godown | Invoice item godown else **first godown by name** | Wrong warehouse |
| Batch/variant | **variant_id not passed** in restock items | Variant products restore to NULL-variant row |

No `processed_at` unique constraint. No RPC `process_sales_return`.

---

## 12. Transfer Audit

**Tables:** `godown_transfers` + `godown_transfer_items` (created `20260417000002` / variant `20260423093943`). UI inserts header `status=completed` **before** stock.

```
insert transfer (completed)
insert items
processStockMovement transfer_out  -- sequential per item inside service
processStockMovement transfer_in
```

`processStockMovement` loops items **one RPC each**. Failure mid-list: partial out, no in (or partial both).

**Cancel dialog:** `onConfirm={() => setConfirmCancel(null)}` — **does not reverse stock or mark cancelled**.

**Retry / double submit:** `useAsyncAction` helps; network retry of the whole save after header insert creates a **second transfer number** or fails unique — if header insert succeeded and user retries after error toast, **second transfer** + second movements.

**Batch:** `variant_id` passed. Good if UI selected variant.

**Not one DB transaction. Not idempotent. Not cancel-safe.**

---

## 13. Adjustment Audit

Inventory save computes **diff vs current godown_stock** then `type: 'adjustment'` (signed). Opening stock same.

GodownStock page / unmounted Godowns page also adjust.

**Risks:** two tabs overwrite; no period lock; `stock_edit` reference is product id not a document; adjustments are the easiest way to hide theft or to “fix” cache without a reason code.

Latest RPC **rejects** resulting negative qty (good). Does not require reason.

---

## 14. Edit / Delete / Cancel Audit

| Document | Edit after stock movement? | Delete? | Cancel? | Stock reversal? | Risk |
|----------|----------------------------|---------|---------|-----------------|------|
| Purchase bill | Yes, items replaced, **stock unchanged** | Via `cancel_purchase_entry` | RPC | Reverses purchase movements | Edit qty vs received mismatch |
| Purchase receive | No receive-edit UI | — | Cancel entry | Yes if RPC | Double receive |
| SO | Edit items while draft/confirmed; gem pieces reverted on edit | Hard delete after cancel children | Status | No until DC cancel | Delete orphans movements |
| DC | Update tracking fields in UI | Hard delete after cancel | RPC restores stock | Yes | Skip null godown on reverse too |
| Invoice | Header/payment edits | Hard delete in SO delete | RPC ledger | **No stock** (correct) | Duplicate payments |
| Return | Process then cancel status | Soft cancel | No reverse | **Stuck extra stock** | |
| Transfer | No | Cancel UI no-op | No | **Stuck wrong godowns** | |
| Adjustment | N/A | N/A | N/A | New opposite adjustment | Unaudited |
| Dispatch | Status only | — | — | None | Misleading “dispatch” vs DC |
| Courier | Tracking | — | — | None | |

---

## 15. Finance Integrity Audit

**Invoice:** `create_invoice` inserts `ledger_entries` (customer debit) in **same function** as invoice row — atomic with invoice. Good.

**Dead `onInvoiceCreated`:** another ledger insert + stock. If ever wired, **double AR and double stock**.

**Payment:** `invoiceService.recordPayment` inserts `payments` then `onPaymentCreated` updates invoice paid + ledger credit. **Two round trips.** Payment row without ledger if step 2 fails; ledger without paid update if update fails after ledger (order is invoice update then ledger). Duplicate payment numbers possible (`Math.random`).

**Purchase:** ledger at **save**, stock at **receive**. Cancel RPC tries to reverse both. Edit bill does not reverse ledger.

**Expense:** `Expenses.tsx` uses `useAsyncAction`; upload images to storage then insert row — **orphan file** if insert fails; **orphan row** if URL saved but file missing (upload error toasted, may still save URLs).

**Journal:** manual `journal_entries`; confirm whether it posts `ledger_entries`.

**Returns:** client ledger credit; not in same transaction as stock.

**Customers.balance:** Ledger page lists `customers.balance` — parallel cache vs `ledger_entries`. Same class of bug as `products.stock_quantity`.

**createLedgerEntryPair** (`ledgerService.ts`): inserts debit+credit pair, `running_balance: 0` always — **not used by invoice RPC path**. Dead/inconsistent double-entry helper.

---

## 16. Concurrency Audit

`post_stock_movement` (latest `20260601084249`):

- `SELECT … FOR UPDATE` existing `godown_stock` row.
- If missing, `INSERT`.
- Then if `v_new_qty < 0` raise.
- Then insert movement; update product cache.

**Scenario A/B both see 10, consume 8:**

- If row exists: second waiters get remaining 2, then −6 attempt **fails**. End state **2**. Good.
- If row missing: two inserts. Partial unique indexes `(godown_id, product_id) WHERE variant_id IS NULL` should make one insert fail. Loser errors. Survivor has 8 (or −8 then fail). **Not** −6 unless unique indexes missing in live DB (verify).
- Frontend preflight does **not** serialize.

**No advisory locks. No `operation_id`.**

`processStockMovement` is **N sequential RPCs** (not one transaction for a document). Item 1 committed, item 2 fails → partial document stock.

DC RPC **is** one transaction for all lines (good) **except** lines skipped without godown.

---

## 17. Idempotency Audit

| Operation | Key | Double click / retry |
|-----------|-----|----------------------|
| `post_stock_movement` | None | **Two movements**, two qty changes |
| `create_delivery_challan` | Partial unique SO | Second should fail |
| `create_invoice` | Lookup existing + unique DC | **Returns existing** |
| `cancel_*` | Status checks | Second raise already cancelled (if coded) |
| Transfer save | None | Duplicate transfer |
| Purchase receive | None | Duplicate in |
| Return process | None | Duplicate in |
| Payment insert | Random payment_number | Duplicate pay + ledger |
| `update_godown_stock` | Still granted in older migrations | Bypass movement log if still deployed |

**Frontend:** `useAsyncAction` disables double submit **while in flight only**.

---

## 18. RLS / Security Audit

**Good:**

- RLS enabled; later policies use `is_erp_staff()` (`user_profiles` row) so website customers are not full ERP (`20260502000005`).
- `post_stock_movement` `SECURITY DEFINER` + `search_path = public` (latest). Older versions lacked search_path (`20260406000001` started fixing).
- Anon **cannot** read `godown_stock` / documents (empty REST).

**Bad:**

- Anon **can** read full `products` including **`stock_quantity`** (confirmed live). Website catalog policy too broad for an ERP number.
- ERP staff policies on `godown_stock` / `stock_movements` include **INSERT/UPDATE/DELETE**. Any compromised staff session or buggy client can bypass RPC. Sunrise pattern: **revoke table writes; GRANT EXECUTE on RPCs only**.
- `GRANT EXECUTE … TO authenticated` on stock RPCs — any authenticated user including website customer if they can call RPC. **Must** check `is_erp_staff()` **inside** SECURITY DEFINER functions.
- `is_erp_staff` granted to `anon` as well as `authenticated` — harmless if it uses `auth.uid()`, still sloppy.
- Website signup skip `user_profiles` is correct; `handle_new_user` still SECURITY DEFINER.

**Direct stock writes from app:** `stockService` comment says no direct writes; Inventory/Purchase use RPC. RLS still allows them.

---

## 19. Frontend Validation / Error Handling Audit

**Present:** `useAsyncAction`, `safeAsync`, `required` / `positiveNumber` (`src/lib/validate.ts`), toasts, some `saving` flags.

**Not consistent:** Inventory, Dashboard, Reports, Ledger, Settings, Calendar, Courier, InquiryLeads still `console.error` / swallow. CRM rate card save has **no try/catch**.

**Duplicate submit:** mostly covered on sales/purchase save; not on Ledger settle, CRM rate cards, Inventory stock drawer historically.

**Optimistic UI:** transfer/purchase receive reload after; failure can leave modal closed after partial work (`setShowModal(false)` after awaits — if throw, modal stays; good). Transfer sets completed before stock — user sees completed transfer with failed stock if error after insert and catch doesn’t delete header.

**Auth empty-until-refresh class:**

- `onAuthStateChange` only; **no `getSession()`**.
- `isAuthLoading` false on first event; **profile loaded async**.
- `role ?? 'staff'` → wrong menu until profile arrives.
- Pages call `getSessionWithRetry` + `runQueryWithGlobalRecovery` (full reload on JWT errors) — band-aid for empty queries.

**Alerts:** prefer toast; ConfirmDialog used in places.

---

## 20. Reporting Audit

| Surface | Stock source |
|---------|--------------|
| Dashboard low stock | `products.stock_quantity` |
| Inventory list | Overlay godown sum / variant / gem count |
| Godown stock page | `godown_stock` |
| Reports stock | godown sum **else** product cache |
| Sales availability | mixed aggregate vs line godown |
| Buy/sell report | `purchase_entry_items` vs `invoice_items` by **name**, not product_id; invoice items not godown; **purchase not date-filtered** the same way |

Division: `safeDivide` exists; Inventory color bar uses `low_stock_alert * 3` as denominator (0 alert → ratio 1).

Stale cache: any RPC failure after qty update (unlikely in one function) or variant cache not in RPC.

Duplicate aggregation: Reports loads all tabs every date change (perf + invoice_items by created_at not invoice_date).

---

## 21. Performance Audit

- Inventory loads **all** `godown_stock` rows every visit.
- Sales orders load 500 DCs/SOs.
- Reports N+1 `prods.find` per godown row.
- `checkStockForSalesOrder` **per-line** godown_stock query (N+1).
- No evidence of polling missing tables in current src (transfer UI used to set `tablesMissing` on PGRST205).
- Dashboard 10 parallel queries — OK.
- Missing indexes: verify live `(stock_movements.reference_id)`, `(godown_stock.product_id)`.
- Do not premature-optimize; **N+1 stock check and full godown_stock download** are real.

---

## 22. Legacy / Duplicate Code Audit

**Do not delete in the first fix sprint; quarantine.**

| Item | Notes |
|------|-------|
| `invoiceService.createInvoice` | Direct insert |
| `salesOrderService` create/update | Direct insert |
| `workflowService.onInvoiceCreated` | Stock + ledger on invoice |
| `dispatchService` | Parallel “dispatch” noun |
| `DropShipments.tsx` | Unmounted |
| `src/pages/Godowns.tsx` | Unmounted duplicate of settings godowns + stock adj |
| `ledgerService.createLedgerEntryPair` | Unused by RPC invoice |
| `update_godown_stock` RPC | Qty without movement if still live |
| Duplicate migrations | Two copies of post_stock_movement, invoice idempotent, document flow (`20260418*` timestamp prefixes) |
| `stock_movements` vs older `stock_movements` create in first schema | Same table evolved |
| Website + ERP in one project | RLS complexity |

---

## 23. Critical Bugs

Each item: location → problem → why → impact → scenario → fix → FE/DB → migration? → fix risk.

### C1. Transfer not atomic
- `src/pages/inventory/GodownTransfer.tsx` `runSave`; `stockService.processStockMovement`
- Out committed, in fails → source down, dest unchanged
- Two sequential RPCs + header already `completed`
- **Business:** lost stock in transit
- User transfers 20 A→B, network error on in
- **Fix:** single `rpc transfer_godown_stock(p_idempotency_key, …)` doing both legs + header in one transaction; status `pending` until both succeed
- DB + FE
- Migration yes (function)
- Risk: medium (must migrate in-flight UI)

### C2. No movement idempotency
- `post_stock_movement` INSERT always
- Retries double qty
- **Fix:** `p_operation_id uuid` UNIQUE; ON CONFLICT DO NOTHING return current qty
- DB
- Risk: low if new column nullable then required

### C3. Null godown skips DC deduction
- `create_delivery_challan` loop
- SO dispatched, inventory still on books
- **Fix:** `RAISE` if any stockable line missing godown_id; backfill SO default godown
- DB
- Risk: medium (blocks bad historical SO until repaired)

### C4. Invoice deduct path still in repo
- `workflowService.ts` lines 17–40
- Future wiring / old bookmark → double deduct
- **Fix:** delete body of stock posting; never call from pages (already unused). Add DB trigger? Prefer not. Guard: `post_stock_movement` reject `reference_type=invoice` for negative qty
- FE + optional DB
- Risk: low

### C5. Gemstone dual write
- `addGemPieces` / `removeGemPieces`
- Units vs godown_stock
- **Fix:** one RPC `add_gem_pieces` / `remove_gem_pieces`
- DB
- Risk: medium

### C6. Staff can UPDATE godown_stock
- RLS `20260502000005` catalog_tables
- Bypass, no movement
- **Fix:** DROP write policies; only SECURITY DEFINER RPC
- DB
- Risk: high operational (break any leftover direct writes — grep shows none for update)

### C7. RPC not staff-gated
- GRANT TO authenticated
- Website user calls `post_stock_movement`
- **Fix:** `IF NOT is_erp_staff() THEN RAISE` inside function
- DB
- Risk: low

### C8. Purchase over-receive
- `Purchase.tsx` `hasOverReceive` vs `ordered_qty`
- Extra stock vs PO
- **Fix:** compare to remaining; later RPC `receive_purchase_entry`
- FE then DB
- Risk: low

### C9. Return process twice
- `SalesReturns.tsx` `handleProcess`
- Double restore
- **Fix:** `UPDATE … WHERE status='approved' RETURNING`; RPC
- DB
- Risk: low

### C10. Transfer cancel no-op
- `GodownTransfer.tsx` ConfirmDialog
- Cannot undo
- **Fix:** reverse RPC + status
- FE+DB
- Risk: medium

### C11. Variant cache not updated in RPC
- `post_stock_movement` only updates `products.stock_quantity`
- Variant products: product total OK, `product_variants.stock_quantity` stale
- Live anon: caches currently **match each other** (both stale together or both updated by UI)
- **Fix:** update variant row when `p_variant_id` not null
- DB
- Risk: low

### C12. SO hard-delete
- `SalesOrders.tsx` ~870
- Orphan movements, lost documents
- **Fix:** cancel-only; never DELETE financial/stock docs
- FE
- Risk: low (policy)

### C13. Piece godown change without qty move
- `updateGemPieceMetadata`
- **Fix:** treat as transfer RPC or forbid
- DB
- Risk: medium

---

## 24. High Priority Bugs

### H1. Auth session init
- `AuthContext.tsx` no `getSession()`
- Empty pages / login flash
- **Fix:** `getSession` + `INITIAL_SESSION`; don’t default role to staff; keep `isAuthLoading` until profile resolved
- FE, no migration

### H2. Dashboard/Reports mixed SOT
- Always `SUM(godown_stock)` (RPC view `v_product_stock`)
- FE + optional view

### H3. Payment / ledger two-phase
- `recordPayment` + `onPaymentCreated`
- **Fix:** `rpc register_payment`
- DB

### H4. Purchase ledger on save not receive; edit doesn’t reverse
- Align policy (recommend: ledger on receive **or** irrevocable bill with GRNI) then one RPC
- Product decision then DB

### H5. `checkStockForSalesOrder` skips null godown and N+1
- Same as C3; also query one `in (product_ids)`

### H6. Public `products.stock_quantity`
- Split website view without qty or `security_invoker` view
- DB

### H7. Duplicate payment numbers / non-atomic paid_amount
- Sequence + RPC

### H8. Return fallback first godown
- Require godown_id on return line

### H9. `cancel_invoice` vs DC status trigger conflict
- Re-read both functions in live `pg_proc`; make one owner of DC status

### H10. Inventory `processStockMovement` loop not transactional across godowns
- Single RPC with jsonb items

---

## 25. Medium / Low Priority Bugs

**Medium:** CRM upload orphan files; Expenses upload; Journal vs ledger; Buy/sell report by product name; Courier vs DC dispatch duplication; Automation `console.error`; `Math.random` doc numbers in payments; DateRange vs created_at; Bundles stock; `safe_delete_product` deletes godown_stock without movement.

**Low:** Unmounted Godowns.tsx / DropShipments; duplicate migration files; `console.log` auth events; unused `invoiceService` errors array; FinanceOverview if unused; `GREATEST` gone in latest RPC but old comments; types `StockMovement` vs DB types.

---

## 26. Recommended Fix Sequence

Do **not** rebuild the ERP. Extend `post_stock_movement`.

1. **Read-only SQL pack** (§30) → freeze a mismatch export. No repairs yet.
2. **Lock writes:** staff-only inside RPCs; revoke table DML on `godown_stock` / `stock_movements` (keep SELECT).
3. **Idempotency + variant cache + reject invoice-type outflows + reject null godown on DC.**
4. **Atomic transfer RPC + cancel.**
5. **Atomic receive / return / gemstone RPCs.**
6. **Kill dead invoice stock path; ban hard deletes.**
7. **Views for reporting SOT; switch Dashboard/Reports/SO list.**
8. **Auth session + profile loading.**
9. **Payment RPC; stop balance caches or maintain in same RPC as ledger.**
10. **Then** data repair from exported mismatches (signed, reversible adjustments with `reference_type=reconciliation`).

---

## 27. Database Changes Required

- `stock_movements.operation_id uuid UNIQUE`
- `stock_movements.variant_id` if missing; populate from RPC
- `post_stock_movement`: staff check, operation_id, variant cache, keep FOR UPDATE, **no GREATEST clamp**
- `create_delivery_challan`: fail on missing godown; pass variant
- `transfer_between_godowns(...)`
- `receive_purchase_entry(...)` / `process_sales_return(...)` / `add_gem_pieces(...)`
- `register_payment(...)`
- Revoke INSERT/UPDATE/DELETE on stock tables from `authenticated`
- View `v_stock_on_hand` = godown_stock (reporting)
- CHECK `godown_stock.quantity >= 0` if not present
- Optional generated stored column or trigger-only cache (prefer RPC as single writer)
- **No new parallel ledger table**

---

## 28. Frontend Changes Required

- All stock writes only via RPCs (already mostly true).
- Transfer/receive/return/gem call new RPCs; loading + disable.
- Remove `onInvoiceCreated` stock; remove or wall off `invoiceService.createInvoice`.
- SO delete → cancel only.
- Transfer cancel wired.
- Dashboard/Reports/SO stock from `godown_stock` or view.
- Auth: getSession + wait for profile.
- Pass `operation_id` (uuid) from client per button press (`crypto.randomUUID()` persist in ref).
- Return/SO lines: mandatory godown (+ variant for variant products).
- Do not change intended SO→DC→Invoice business rules.

---

## 29. RPC / Database Function Changes Required

**Keep:** `post_stock_movement` as the **only** qty mutator (transfers/returns/receives call it internally).

**Change signature (backward compatible defaults):**

```
post_stock_movement(
  p_product_id, p_godown_id, p_qty_change, p_movement_type,
  p_reference_type, p_reference_id, p_reference_number, p_notes,
  p_variant_id,
  p_operation_id uuid DEFAULT gen_random_uuid()
)
```

**Add wrappers** (all `SECURITY DEFINER`, `search_path=public`, `is_erp_staff`):

- `transfer_godown_stock`
- `receive_purchase_entry`
- `process_sales_return`
- `add_gem_pieces` / `remove_gem_pieces` / `move_gem_piece`
- `register_payment`

**Harden:** `create_delivery_challan`, `cancel_delivery_challan` (include variant_id on reverse — currently reverse loop in older cancel omitted variant).

**Drop or revoke:** `update_godown_stock` if still present.

---

## 30. Verification / Test Plan

### A. Read-only reconciliation (run first, service role / SQL editor)

```sql
-- 1. Product cache vs godown
SELECT p.id, p.name, p.stock_quantity AS cached,
       COALESCE(SUM(gs.quantity),0) AS godown_sum,
       p.stock_quantity - COALESCE(SUM(gs.quantity),0) AS diff
FROM products p
LEFT JOIN godown_stock gs ON gs.product_id = p.id
GROUP BY p.id
HAVING ABS(p.stock_quantity - COALESCE(SUM(gs.quantity),0)) > 0.001;

-- 2. Variant cache vs godown
SELECT v.id, v.product_id, v.name, v.stock_quantity,
       COALESCE(SUM(gs.quantity),0) AS godown_sum
FROM product_variants v
LEFT JOIN godown_stock gs ON gs.variant_id = v.id
GROUP BY v.id
HAVING ABS(v.stock_quantity - COALESCE(SUM(gs.quantity),0)) > 0.001;

-- 3. Variant products with NULL-variant godown rows
SELECT gs.* FROM godown_stock gs
JOIN products p ON p.id = gs.product_id
WHERE p.product_type = 'variant' AND gs.variant_id IS NULL AND gs.quantity <> 0;

-- 4. Gemstone piece vs godown
SELECT p.id, p.name,
  (SELECT COUNT(*) FROM product_units u WHERE u.product_id=p.id AND u.status='in_stock') AS pieces,
  COALESCE(SUM(gs.quantity),0) AS godown_qty
FROM products p
LEFT JOIN godown_stock gs ON gs.product_id = p.id
WHERE p.product_type = 'gemstone'
GROUP BY p.id;

-- 5. Duplicate movements
SELECT reference_type, reference_id, product_id, godown_id, movement_type, quantity, COUNT(*)
FROM stock_movements
WHERE reference_id IS NOT NULL
GROUP BY 1,2,3,4,5,6
HAVING COUNT(*) > 1;

-- 6. DC lines that cannot deduct
SELECT * FROM delivery_challan_items
WHERE product_id IS NOT NULL AND godown_id IS NULL
  AND delivery_challan_id IN (SELECT id FROM delivery_challans WHERE status <> 'cancelled');

-- 7. Orphan movements
SELECT sm.id FROM stock_movements sm
WHERE sm.reference_type = 'delivery_challan'
  AND sm.reference_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM delivery_challans d WHERE d.id = sm.reference_id);

-- 8. Negative stock
SELECT * FROM godown_stock WHERE quantity < 0;
```

**Movement-derived qty (sign convention for later recon):**  
`purchase`,`return`,`in` → +ABS(quantity); `sale`,`out` → −ABS; `adjustment` → need signed qty or notes. **Today quantity is ABS** — adjustments cannot be reconstructed from type alone if both + and − are `adjustment`. **Fix:** store signed `qty_delta` column going forward.

### B. After RPC hardening (staging)

1. Two sessions DC the last 10 units → one success, one error, godown=0, one movement set.
2. Repeat `create_invoice` → same id, one ledger pair.
3. Transfer 20 with forced error after out (unit test in SQL) → 0 net change.
4. Null godown SO → DC errors.
5. Website JWT cannot execute `post_stock_movement`.
6. Double receive remaining qty blocked.
7. Return process twice → second error.
8. Invoice path never inserts `movement_type=sale` with `reference_type=invoice`.

### C. UI

Auth hard refresh; Dashboard vs Godown Stock same number; transfer cancel; purchase remaining.

---

## Reconciliation model (design only)

Answer: “Why is product P showing 37 in Godown A?”

```
opening (adjustments reference_type=opening_stock / stock_edit before go-live cut)
+ purchases (movement_type=purchase, godown A)
+ transfer_in / return
+ adjustments (+)
− transfer_out / sale (DC)
− adjustments (−)
= godown_stock.quantity
```

Implement as SQL view `v_stock_trace(product_id, godown_id, variant_id)` grouping `stock_movements` with **signed qty_delta**. Until `qty_delta` exists, recon is incomplete for adjustments.

---

## Target architecture (minimum change)

```
                    ┌─────────────────────┐
                    │  Document RPCs      │
                    │  DC / receive /     │
                    │  transfer / return  │
                    └──────────┬──────────┘
                               │ only
                               ▼
                    ┌─────────────────────┐
                    │ post_stock_movement │  FOR UPDATE + operation_id
                    │ godown_stock SOT    │
                    │ stock_movements log │
                    │ cache products +    │
                    │   variants          │
                    └─────────────────────┘
                               │
              ┌────────────────┼──────────────┐
              ▼                ▼              ▼
         UI reads         Reports view    No table DML
```

Invoice remains a **financial** document. DC remains the **physical** event.

---

## Implementer notes

- Preserve SO → DC → Invoice.
- Preserve godown + variant dimensions.
- Do not introduce a second qty table.
- Do not “repair” live qty until mismatch export is saved.
- Duplicate migration files: apply **live `pg_get_functiondef`** as source of truth, not the older SQL file.
- MCP cannot see this project; use SQL editor or a service-role CI job for §30.
