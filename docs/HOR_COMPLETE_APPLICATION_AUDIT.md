# HOR — Complete Application Forensic Audit

**Status:** READ-ONLY. No code, migrations, stock, or data were changed.  
**Date:** 2026-08-23  
**Scope:** This HOR (Prachi Fulfagar) application — vastu / gemstone / B2B jewellery-adjacent ERP + website catalog. **Not** the pharma ERP.  
**Independence:** A separate Codex inventory-stabilization pass is already in the repo (`supabase/migrations/20260823000000_stabilize_stock_kernel.sql` and related frontend). This audit **does not instruct Codex to re-do that kernel**. Inventory defects are still listed so the rest of HOR is not declared “fine.”

**Live DB access:** Project `gtyxjbpbsvzdqfiamnvh`. Anon REST can read `products` / `product_variants` (including `stock_quantity`). Operational tables return empty under RLS. Privileged SQL was not available. Live mismatch IDs are therefore **not** claimed.

---

## What HOR actually is

A single Vite + React SPA (`src/App.tsx` page switcher, no URL router) talking to one Supabase project.

| Layer | Reality |
|-------|---------|
| Users | `auth.users` + `user_profiles` (`admin` / `accountant` / `staff` / `user`) |
| CRM | `customers` + notes, files, documents, vastu plans, recommendations, appointments |
| Sales | SO → DC → Invoice RPCs (`documentFlowService.ts`) |
| Inventory | `godown_stock` + `post_stock_movement`; gemstone `product_units`; variants |
| Purchase | `purchase_entries` bills + client-side “receive goods” |
| Finance | Invoice/purchase ledger rows, `payments`, `expenses`, isolated `journal_entries`, cached `customers.balance` / `suppliers.balance` |
| Website | Same DB: `show_on_website`, `product_web_meta`, `product_images`, public RLS, `inquiry_leads`, `settings` |
| Ship | `courier_entries` labels (no stock); `dispatches` unused by main nav |
| Automation | `automation_rules` → `reminders` + `wa.me` / `mailto` links (not actual send) |

**Business rules observed in code (do not invent new ones):**

1. Physical stock moves at **DC create** and **purchase receive** / **return process** / **transfer** / **manual adjustment**.
2. Invoice is **financial**, supposed **not** to deduct stock.
3. Website can show catalog and (when `shopping_mode=on`) customers may insert their own SOs.
4. Customer price: rate card, else last rate, else selling price (`rateCardService.getSmartRate`).
5. Soft-delete products via `safe_delete_product`; customers/godowns often `is_active=false`.

---

## Module-by-module (workflow traces)

### 1. Products / catalog

**UI:** `src/pages/Inventory.tsx`  
**Tables:** `products`, `product_variants`, `product_units`, `product_images`, `product_web_meta`, `product_bundles`

**Rule:** Simple / variant / gemstone / weight products; website flag `show_on_website` synced to `product_web_meta.is_published`.

**What happens:** Save writes product row, optional godown diffs via `processStockMovement`, variant godown maps, gemstone pieces, gallery images (delete-all then insert). Website meta upserted in the same client function — **not one DB transaction**.

**Integrity:** Image delete-all before insert can lose gallery if insert fails. `show_on_website` default true. Anon SELECT on `products` returns **all columns** (including `stock_quantity`, `purchase_price`) for active website products (`20260502000004`).

**Website link:** Public read requires `is_active AND show_on_website`. Variants public if `is_active`. Images policy `USING (true)` — **all image rows**, even for unpublished products.

---

### 2. Inventory (summary — Codex owns the kernel)

**SOT intended:** `godown_stock.quantity`. Cache: `products.stock_quantity`. Latest kernel migration also refreshes `product_variants.stock_quantity` and staff-gates `post_stock_movement`.

**Still true in the app regardless of that migration:**

- Transfers: two sequential RPCs after header `status=completed` (`GodownTransfer.tsx`). Cancel dialog is a **no-op**.
- Gemstone: `product_units` insert/delete then RPC (`stockService.ts`) — two steps.
- DC historically skipped null-godown lines; kernel adds a trigger to **reject** DC insert if SO lines lack godown (**BUSINESS RULE CHANGE — REQUIRES REVIEW** if operators currently create DCs with missing godowns).
- Returns / receive / adjustments still client-orchestrated.
- Dashboard/Reports still mix cache vs `godown_stock` in places.

Do **not** stack a second inventory rewrite on top of Codex until that pass is merged and verified.

---

### 3. Customers / sales / pricing

**Customers:** `CRM.tsx` insert into `customers`. No unique phone. Deactivate via `is_active`. Score is UI-only.

**Rate cards:**

| Writer | Table | Column |
|--------|-------|--------|
| CRM rate-card tab | `customer_rate_cards` | `custom_rate` |
| `rateCardService.ts` | `customer_rate_cards` | `rate` |
| Website RLS | `customer_rate_cards` | self-read by email |

If the live column is `rate`, CRM saves **do not apply** on SO/invoice `getSmartRate`. If it is `custom_rate`, SO pricing ignores CRM cards. **This is a live split.** Last-rate table `customer_product_last_rates` is a third source.

**SO:** Pages call `create_sales_order`. Legacy `salesOrderService.createSalesOrder` still **direct-inserts**. Website policy `sales_orders_self_insert` lets a B2C JWT insert `draft`/`pending` SOs **bypassing the RPC** (no godown, no staff numbering, no stock check).

**DC / Invoice:** `documentFlowService` RPCs. Invoice idempotent. Stock on DC. Unique active DC per SO / invoice per DC in later migrations.

**Returns:** Client process: stock RPC then ledger then `processed`. Not atomic; cancel after process does not reverse stock.

**Courier:** `courier_entries` from DC prefill. No stock. No unique tracking. Does not update DC status to delivered automatically.

**DropShipments.tsx:** Unmounted; B2B ship-to on SO replaced it. Table `drop_shipments` may still exist.

---

### 4. CRM

**UI:** `CRM.tsx` (clients + embedded calendar tab) **and** `Calendar.tsx` (separate Schedule page).

**Two calendars** write the same `appointments` / `travel_plans` with different type enums (`Consultation` vs `Astro Reading` in Calendar colors vs CRM `APPT_COLORS`). Duplicate UX, duplicate save paths.

**Notes / vastu / recommendations:** Direct table inserts with `useAsyncAction` on some paths. CRM `loadCustomers` ignores query errors (empty list looks like “no clients”).

**Documents:** `crm_files` **and** `customer_documents` + storage `customer-files`. Upload then insert — orphan file if insert fails; delete storage then row.

**Convert to SO:** `createSalesOrder` from CRM — good RPC use.

**Follow-ups:** `customers.next_followup_date` drives Dashboard. No reminder job unless automation `create_reminder` is used (and invoice automation never fires from RPC invoices).

---

### 5. Documents / storage

| Bucket / table | Used by | Issues |
|----------------|---------|--------|
| `product-images` | Inventory | Gallery replace is wipe-then-insert |
| `customer-files` | CRM | Orphan file / public URL |
| `expense-receipts` | Expenses | Upload fail swallowed (`console.error` only); public URLs |
| `company-logos` | Companies | upsert OK |

No evidence of invoice PDF storage in-app (print views). No RLS audit of buckets in this pass (storage policies live in Dashboard, not all in migrations).

---

### 6. Suppliers / purchasing

**UI:** `Purchase.tsx` (admin only in nav).

**Flow:** Insert `purchase_entries` + items + **ledger credit + `suppliers.balance`++** at save. Stock only on **Receive**. Edit items does **not** reverse ledger. Receive uses `processStockMovement`; remaining vs ordered comparison can **over-receive**. `cancel_purchase_entry` RPC reverses stock+ledger. Mark paid: zeros outstanding and reduces supplier balance **without** a `payments` row.

**PO tables** exist in migrations; the live UI is entry-centric, not a classic PO-accept-GRN workflow.

---

### 7. Finance (HOR-shaped, not pharma)

| Piece | Behavior |
|-------|----------|
| Invoice RPC | Ledger debit in same function as invoice |
| Dead `onInvoiceCreated` | Extra ledger + stock if wired |
| `recordPayment` | Payment insert then `onPaymentCreated` (invoice paid + ledger). Two trips. Random `payment_number` |
| Ledger page | Rebuilds from invoices + payments + returns; list uses `customers.balance` |
| Supplier list on Ledger | Sum of `purchase_entries.outstanding_amount` — **not** `suppliers.balance` |
| Expenses | Isolated table; P&L report includes them; **no ledger_entries** |
| Journal | Isolated `journal_entries`; **does not post ledger** |
| Returns | Client ledger credit |

There is **no bank reconciliation**, no chart of accounts, no GST returns module. Do not import pharma accounting.

---

### 8. Website ↔ ERP

```
Inventory.save
  → products.show_on_website
  → product_web_meta.is_published (same flag)
  → product_images

Website (external app, same Supabase)
  → SELECT products WHERE active + show_on_website  (ALL COLUMNS)
  → SELECT product_web_meta WHERE is_published
  → SELECT product_variants WHERE is_active
  → SELECT product_images USING (true)
  → INSERT inquiry_leads
  → optionally INSERT sales_orders (self) if shopping_mode on
```

**ERP settings:** `WebsiteSettingsTab` upserts `settings.shopping_mode` / `website_open`. Public `settings` SELECT `USING (true)` — entire settings table.

**Availability on website:** Not `godown_stock`. Catalog will show `products.stock_quantity` if the website reads it (public column). Can disagree with warehouse.

**Inquiry leads:** `InquiryLeads.tsx` in ERP. Public insert `WITH CHECK (true)` — spam/abuse surface.

---

### 9. Users / security

**Auth:** `AuthContext` now calls `getSessionWithRetry` **and** `onAuthStateChange`. Profile still loads **after** `isAuthLoading=false`. Role defaults to **`staff`** if profile missing (`role ?? 'staff'`). Admin UI can flash wrong; failed profile fetch looks like staff.

**Roles:** UI gates (App.tsx). RLS is mostly `is_erp_staff()` = has `user_profiles` row — **all ERP roles are equal in SQL**. Accountant vs staff is **frontend only**. Staff can UPDATE `user_profiles.role` if policy allows staff writes (staff policies on user_profiles need live check). `UsersTab` any logged-in admin changes roles client-side.

**Edge functions:** `admin-create-user` / `admin-set-password` verify admin via `user_profiles.role`. CORS `*`. Role stored in **user_metadata** (user-editable) **and** `user_profiles` — authz correctly uses profiles, good.

**Website JWT:** Can call any `GRANT EXECUTE … TO authenticated` RPC unless the function checks `is_erp_staff()`. Kernel migration adds that check to `post_stock_movement`. Other RPCs (`create_sales_order`, `cancel_invoice`, `update_user_password`, etc.) must be verified live.

**Google Calendar:** OAuth access token in **localStorage** (`googleCalendar.ts`). XSS = calendar takeover. Token not server-side.

---

### 10. Reports / dashboard

| Screen | Stock | Money |
|--------|-------|-------|
| Dashboard | Mix: `godown_stock` + product fields (file currently selects both) | Invoices outstanding; payments sum |
| Reports stock | `godown_stock` else `products.stock_quantity` | |
| Reports sales | Invoices by `invoice_date`; **top products by invoice_items.created_at** | Different date axes |
| P&L | Invoice revenue − purchase_entries − expenses | Journal ignored; unpaid invoices still “revenue” |
| Aging | Invoice outstanding vs due_date | |
| Payables | Purchase outstanding | vs Ledger supplier sum — same idea, different filters |
| SO product picker | `products.stock_quantity` | |

---

### 11. Notifications / automation

**`fireAutomation`:** Loads `automation_rules`, interpolates templates, inserts `reminders`, builds `wa.me` / `mailto`. Does **not** send WhatsApp or email. `update_status` **does not update any row**.

**Who calls it:**

- `Calendar.tsx` → `appointment_scheduled`
- `workflowService.onInvoiceCreated` / `onPaymentCreated` → **not used by Invoices page** (pages use `documentFlowService.createInvoice` / `invoiceService.recordPayment` → payment **does** call `onPaymentCreated`)

So **invoice_created automation never runs** on the live invoice RPC. `payment_received` runs if payment goes through `invoiceService.recordPayment`. `stock_low` and `payment_overdue` have **no scheduler**.

**Sidebar** polls unpaid invoices + unread reminders every 60s.

Errors in `fireAutomation` are swallowed (`console.error`).

---

### 12. General stability

- **No React Router:** refresh always lands Dashboard; deep links impossible.
- **`useAsyncAction`** used on many sales/purchase/finance saves; Inventory/Dashboard/Reports/CRM list loads still swallow errors.
- **Hard delete SO** after cancel (`SalesOrders.tsx`) removes invoice/DC rows; movements orphaned.
- **N+1:** SO stock check per line; CRM invoice counts; Reports `prods.find` in loops.
- **Dead:** `DropShipments.tsx`, `src/pages/Godowns.tsx` (unmounted), `invoiceService.createInvoice`, `salesOrderService` writes, `dispatchService` vs courier.
- **Duplicate:** CRM calendar vs Calendar page; rate column names; two document tables.
- **Indexes:** document numbers unique; stock movement `(reference_id)` not proven live.

---

## Finding register

Format: **ID** · severity · module · location · problem · impact · cause · fix · FE/DB · migration? · business-logic change?

### CRITICAL

**C-SEC-1** · Security · Website RLS · `20260502000004` `products_public_read`  
Anon reads **full product rows** (cost, stock).  
Cause: policy filters rows not columns.  
Fix: `security_invoker` view of public columns only.  
DB · yes · no

**C-SEC-2** · Security · Website · `sales_orders_self_insert` + `sales_order_items_self_insert`  
Website JWT creates SOs **without** `create_sales_order` (godown, numbering, validation).  
Fix: remove self-insert or force RPC-only; deny direct insert.  
DB · yes · **BUSINESS RULE CHANGE — REQUIRES REVIEW** (website checkout design)

**C-SEC-3** · Security · RPC grants · `GRANT EXECUTE TO authenticated` on document/stock RPCs  
If function lacks `is_erp_staff()`, a customer JWT can cancel invoices / post stock. Kernel fixes stock RPC only.  
Fix: staff check inside every SECURITY DEFINER RPC.  
DB · yes · no

**C-SEC-4** · Security · Images · `product_images` `USING (true)`  
Unpublished product photos still public.  
Fix: join to published products.  
DB · yes · no

**C-INV-1** · Integrity · Transfer · `GodownTransfer.tsx`  
Non-atomic out/in; cancel no-op.  
Fix: single RPC (defer if Codex already building this).  
FE+DB · yes · no

**C-INV-2** · Integrity · DC godown · `create_delivery_challan`  
Null godown → no deduct (until kernel trigger). Trigger **blocks DC** — confirm ops.  
DB · in Codex migration · **BUSINESS RULE CHANGE — REQUIRES REVIEW**

**C-INV-3** · Integrity · Returns · `SalesReturns.handleProcess`  
Non-idempotent restore; cancel doesn’t reverse.  
FE+DB · yes · no

**C-FIN-1** · Integrity · Invoice dead path · `workflowService.onInvoiceCreated`  
Still deducts stock + extra ledger if called.  
Fix: delete stock posting; keep unused.  
FE · no · no

**C-PRC-1** · Integrity · Pricing · CRM `custom_rate` vs `rateCardService` `rate`  
SO/invoice may ignore CRM cards.  
Fix: one column; one service.  
FE+DB · maybe · no (same business rule, broken implementation)

### HIGH

**H-AUTH-1** · Auth · `AuthContext.tsx`  
`isAuthLoading` false before profile; default role `staff`. Empty/wrong menus until refresh.  
FE · no · no

**H-FIN-2** · Finance · `invoiceService.recordPayment`  
Payment vs ledger vs invoice paid_amount not one transaction; random payment numbers.  
DB RPC · yes · no

**H-FIN-3** · Finance · balances  
`customers.balance` vs ledger vs Ledger page rebuild; supplier `balance` vs outstanding sum.  
FE+DB · yes · **REVIEW** which is SOT for AR/AP

**H-PUR-1** · Purchase · `Purchase.tsx` receive  
Over-receive vs remaining; receive not RPC; mark paid with no payment row.  
FE+DB · yes · no

**H-WEB-1** · Website · catalog stock  
Site can show `products.stock_quantity` not godown.  
Website app + optional view · maybe · **REVIEW** whether site should show stock

**H-CRM-1** · CRM · dual calendars / dual files  
Appointments + documents diverge.  
FE · no · no

**H-AUTO-1** · Automation · `documentFlowService.createInvoice` never `fireAutomation`  
Invoice WhatsApp rules never fire.  
FE · no · **REVIEW** if they want auto-open wa.me on invoice

**H-SO-1** · Sales · hard delete after cancel  
Audit hole.  
FE · no · **REVIEW** retain cancelled docs

**H-SET-1** · Security · `settings` public SELECT true  
All keys exposed.  
DB · yes · no

### MEDIUM

**M-1** Journal not in P&L/ledger. Isolated by design? **REVIEW**.  
**M-2** Expenses not in `ledger_entries`.  
**M-3** Inquiry leads open insert (spam).  
**M-4** Google token in localStorage.  
**M-5** Gallery wipe-then-insert.  
**M-6** Reports top products use item `created_at` not invoice date.  
**M-7** Courier never closes DC.  
**M-8** Bundles don’t consume component stock. **REVIEW**.  
**M-9** N+1 stock checks; full `godown_stock` download.  
**M-10** `update_status` automation is a no-op.  
**M-11** No unique customer phone.  
**M-12** Sidebar 60s poll.  
**M-13** `useAsyncAction` not on Inventory/CRM list.  
**M-14** Companies cache 60s stale after edit.  
**M-15** Role `user` treated as staff in UI.

### LOW

Dead DropShipments/Godowns pages; duplicate migrations; `Math.random` ids; no router; automation `console.error`; print-only invoices; gemstone metadata godown vs qty (inventory pass).

---

## Honest verdict

HOR is a **working operator SPA** with a **real SO→DC→Invoice core** and a **shared website database**. It is **not** reliable to Sunrise standard:

- Stock kernel is being fixed separately and is still surrounded by client-side receive/transfer/return.
- Website RLS exposes cost/stock and allows SO insert bypass.
- Finance is a set of caches and isolated tables, not a closed ledger.
- CRM/pricing/automation have split implementations that silently disagree.

**Do not call it stable because it builds.**
