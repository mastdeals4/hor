# HOR — Final QA Audit (read-only)

**Date:** 2026-08-24  
**Scope:** Complete HOR ERP SPA after inventory stabilization, migrations, duplicate-logic cleanup, and historical stock investigation.  
**Constraints honored:** no redesign, no business-logic change, no website edits, no historical stock edits, no new tables, no code/database changes.

**Build gates (this machine):**

| Command | Result |
|---------|--------|
| `npm run typecheck` (`tsc --noEmit -p tsconfig.app.json`) | **PASS** (exit 0) |
| `npm run build` (`vite build`) | **PASS** (exit 0). Chunk-size warning only (`index-BmrhX2rl.js` ~1.01 MB). |

Typecheck/build passing means the bundle compiles. It does **not** mean screens query the live HOR schema correctly.

**How this audit was done:** static workflow trace (UI → service → RPC/table), cross-check of table/column names against HOR operational pages and `supabase/migrations` core schema, plus the two compile commands above. Privileged live SQL was not available. Website app was not opened or modified.

**Schema reference used as source of truth for “does this screen work”:** tables and columns used by Dashboard, Inventory, Sales Orders, Delivery Challans, Invoices (create path), Purchase, and CRM — matching `invoices`, `invoice_items`, `purchase_entries`, `godown_stock`, `sales_orders`, `payments`, `products.stock_quantity` / `is_active`.

---

## Executive color summary

| Area | Color | One-line |
|------|-------|----------|
| TypeScript / production build | **GREEN** | Compiles and builds. |
| Auth session + profile gate | **GREEN** | `isAuthLoading` waits for profile; no default `staff`. |
| SO create via RPC | **GREEN** | Pages call `create_sales_order`. |
| DC create / invoice create via RPC | **GREEN** | `documentFlowService`; invoice does not deduct stock. |
| Customer rate cards (SO/invoice pricing) | **GREEN** | CRM and `getSmartRate` both use `customer_rate_cards.rate`. |
| Dashboard stock / AR widgets | **GREEN** | Low stock from `godown_stock`; invoices from `invoices`. |
| Godown stock screen / products / variants | **YELLOW** | Stock source is godown; product save still multi-step; no save lock. |
| Direct stock / kernel RPCs | **YELLOW** | `post_stock_movement` is the write path; still one RPC per line from Inventory. |
| PO → receive (Stock Inward) | **YELLOW** | Receive is atomic RPC; PO save/edit/mark-paid still client DML. |
| SO → DC → Invoice **create** | **GREEN** | Intended path is RPC. |
| SO delete / DC **edit** / return **cancel** | **RED** | Hard-delete after cancel; DC edit bypasses stock RPC; processed return cancel does not reverse. |
| Transfers | **YELLOW** | Create is atomic RPC; Cancel dialog is a no-op. |
| Payments | **YELLOW** | Invoice pay uses `record_invoice_payment_atomic`; random payment numbers; Purchase mark-paid has no payment row. |
| Reports / Finance overview / Ledger queries | **RED** | Several screens query **non-HOR** table/column names (`invoices`, `invoice_items`, `purchase_entries`, `godown_stock`, `stock_quantity`, `is_active`, `invoice_payments`, `courier_entries`). |
| Inquiries | **RED** | ERP reads `inquiry_leads`; website writes `inquiry_leads`. |
| Courier | **RED** | Uses `courier_entries` / `so_number`; HOR documents are `courier_entries` / `so_number` (and DC-based shipping). |
| CRM / Calendar / notes / docs | **YELLOW** | Usable; silent rate-card save failure; dual calendar; dual file tables. |
| Automation | **YELLOW** | Calendar + payment fire; live invoice RPC does not; `update_status` is not a document update. |
| Journal | **YELLOW** | Saves `journal_entries` only — not company ledger. |
| Gemstone units | **YELLOW** | Piece + stock still two steps on Inventory; DC does not own piece status (SO does). |
| Roles (UI) | **GREEN** | Nav gates match App.tsx. |
| RLS / RPC staff wrappers | **YELLOW** | Document RPCs staff-wrapped in migrations; many tables still direct staff DML. |
| Dead Drop Shipments route | **GREEN** | Unmounted; navigates to Dashboard. |

**Overall:** **YELLOW leaning RED.** Kernel sales/stock **create** paths are in much better shape than the previous application audit. Final QA is blocked by **wrong-schema report/finance/courier/inquiry screens**, plus a few **reachable cancel/edit** holes.

---

## Findings register

Severity: CRITICAL / HIGH / MEDIUM / LOW / NO ISSUE.  
Business-rule review: **Yes** only when a fix would change operator behavior, not when the screen is simply pointed at the wrong table.

---

### Dashboard

| Field | Value |
|-------|--------|
| **Module** | Dashboard |
| **Flow tested** | Load KPIs, low stock, follow-ups, invoices, payments, pending DC/SO |
| **Result** | Queries align with HOR tables (`invoices`, `godown_stock`, `sales_orders`, `payments`, `customers`, `appointments`). Failed queries toast. Stock for low-stock is **godown sum**, not product cache. |
| **Issue** | Recent invoices ordered by `created_at` while period KPIs use `invoice_date`. Pending dispatch count is DCs not `cancelled`/`delivered`, then the action navigates to **Courier** (which does not use that table). |
| **Severity** | MEDIUM (dispatch shortcut) / LOW (date axis mix) |
| **Exact file/function** | `src/pages/Dashboard.tsx` `loadDashboardData` |
| **Recommended fix** | Point pending-dispatch action at Challans; keep invoice_date for period KPIs (already). |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Result** | **NO ISSUE** on stock source for low-stock widget. |

---

### Products / variants / images / website flags

| Field | Value |
|-------|--------|
| **Module** | Inventory (Products) |
| **Flow tested** | List, save, gallery, website toggle, variant godown qty, delete via `safe_delete_product` |
| **Result** | List overlays `godown_stock` onto displayed qty. Website `show_on_website` locksteps `product_web_meta.is_published`. Delete uses RPC. |
| **Issue** | `handleSave` is not wrapped in `useAsyncAction`; Save is only disabled during image upload — double-click can double-insert. Gallery still delete-all then insert. Opening stock / variant qty still call `processStockMovement` **per line** (partial commit if a later line fails). |
| **Severity** | HIGH (duplicate product on double submit) / MEDIUM (gallery + per-line stock) |
| **Exact file/function** | `src/pages/Inventory.tsx` `handleSave`; `src/services/stockService.ts` `processStockMovement` |
| **Recommended fix** | Saving flag on the whole save; keep one movement RPC batch if a kernel helper already exists. Gallery: insert-then-delete or transactional RPC. |
| **Business-rule review?** | No |

---

### Godowns / stock / direct stock entry

| Field | Value |
|-------|--------|
| **Module** | Godown Stock + Inventory stock modal |
| **Flow tested** | Godown stock grid; Inventory stock adjustments |
| **Result** | `GodownStock.tsx` reads `godown_stock` (+ in-stock `product_units`). Adjustments go through `post_stock_movement`. No direct `godown_stock` writes from `src/`. |
| **Issue** | Per-line RPC remains for multi-godown adjust. Unused `src/pages/Godowns.tsx` still contains movement calls if ever remounted. |
| **Severity** | MEDIUM / LOW (dead page) |
| **Exact file/function** | `src/pages/inventory/GodownStock.tsx` `loadData`; `src/pages/Godowns.tsx` |
| **Recommended fix** | Do not remount `Godowns.tsx`. Optional batch RPC for adjustments. |
| **Business-rule review?** | No |

---

### PO → acceptance → Stock Inward

There is **no separate PO-acceptance document** in the UI. Purchase **save** is the PO/bill; **Receive** is Stock Inward. That is current HOR behavior, not a missing screen.

| Field | Value |
|-------|--------|
| **Module** | Purchase |
| **Flow tested** | Create entry, edit, receive, cancel RPC, mark paid |
| **Result** | Receive uses `receive_purchase_atomic` with remaining-qty checks and gem piece count match. Cancel uses `cancel_purchase_entry`. |
| **Issue 1** | `handleSave` client-inserts `purchase_entries` + items + `ledger_entries` + `suppliers.balance` and **does not throw** on failed update/insert — toast can still say success. Edit does not reverse/rebuild ledger for amount changes. |
| **Severity** | HIGH |
| **Exact file/function** | `src/pages/Purchase.tsx` `handleSave` |
| **Recommended fix** | Check every `{ error }`; edit via RPC or reverse+repost ledger. |
| **Business-rule review?** | No (integrity), Yes if you want mark-paid to create a `payments` row (see below). |

| Field | Value |
|-------|--------|
| **Issue 2** | `markPaid` zeros outstanding and reduces `suppliers.balance` with **no** `payments` row and no atomic RPC. |
| **Severity** | HIGH |
| **Exact file/function** | `src/pages/Purchase.tsx` `markPaid` |
| **Recommended fix** | Same pattern as `record_invoice_payment_atomic` for supplier bills. |
| **Business-rule review?** | **Yes** — today “mark paid” is not a receipt document. |

---

### SO → DC → Invoice

| Field | Value |
|-------|--------|
| **Module** | Sales Orders / Delivery Challan / Invoices |
| **Flow tested** | Create SO RPC, convert to DC (stock check then RPC), create invoice from DC RPC, payments atomic RPC |
| **Result** | Create path is the intended RPC chain. `salesOrderService.createSalesOrder` **direct insert still exists** but pages import `documentFlowService`. CRM convert-to-SO uses the RPC. |
| **Issue 1** | After cancel RPCs, `handleDelete` **hard-deletes** invoice/DC/SO rows (`SalesOrders.tsx`). Movements/ledger keep orphan `reference_id`s. Success is a deleted audit trail. |
| **Severity** | HIGH |
| **Exact file/function** | `src/pages/sales/SalesOrders.tsx` `handleDelete` |
| **Recommended fix** | Stop at cancelled status. |
| **Business-rule review?** | **Yes** — operators may want vanished documents vs retained cancelled docs. |

| Field | Value |
|-------|--------|
| **Issue 2** | DC **edit** updates header and **replaces items via delete+insert** without `create_delivery_challan` / stock reverse. Qty/godown edits do not move stock. |
| **Severity** | CRITICAL |
| **Exact file/function** | `src/pages/sales/DeliveryChallan.tsx` `handleEdit` |
| **Recommended fix** | Disable item edit after create, or cancel+recreate RPC. |
| **Business-rule review?** | **Yes** if you currently allow “fix DC lines” after dispatch. |

| Field | Value |
|-------|--------|
| **Issue 3** | Invoice **view** loads `invoice_items`, `invoice_payments`, `dispatch_entries` while create/list use `invoices` / `invoice_items` / `payments`. Related payments/dispatches on the view modal can be empty or error. |
| **Severity** | HIGH |
| **Exact file/function** | `src/pages/sales/Invoices.tsx` `openView` |
| **Recommended fix** | Point view queries at `invoice_items` and `payments`. |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Issue 4** | Duplicate payment entry: `Invoices.tsx` and `invoiceService.recordPayment` both call `record_invoice_payment_atomic`. Harmless if only one UI path; `invoiceService` still uses `Math.random` payment numbers (collision → false idempotent hit or exception). |
| **Severity** | MEDIUM |
| **Exact file/function** | `src/services/invoiceService.ts` `recordPayment`; `src/pages/sales/Invoices.tsx` payment handler |
| **Recommended fix** | `next_document_number('PAY')`; single caller. |
| **Business-rule review?** | No |

---

### Customer rate cards

| Field | Value |
|-------|--------|
| **Module** | CRM + SO/Invoice pricing |
| **Flow tested** | CRM upsert `rate`; `getSmartRate` selects `rate` then last rate then selling price |
| **Result** | **NO ISSUE** on column split (previous audit item is fixed in code). |
| **Issue** | CRM `handleSaveRateCard`: `if (error) return` with **no toast** — UI closes only on success, but failure is silent (modal stays; easy to miss). `getSmartRate` ignores `rateCardRes.error` and falls through to last rate / list price. |
| **Severity** | MEDIUM |
| **Exact file/function** | `src/pages/CRM.tsx` `handleSaveRateCard`; `src/lib/rateCardService.ts` `getSmartRate` |
| **Recommended fix** | Toast on error; do not treat query error as “no card”. |
| **Business-rule review?** | No |

---

### CRM / customers / notes / meetings

| Field | Value |
|-------|--------|
| **Module** | CRM + Calendar |
| **Flow tested** | Customer CRUD, notes, appointments, vastu, recommendations, convert SO |
| **Result** | Customer load errors are logged. Convert-to-SO uses RPC. Calendar fires `appointment_scheduled` automation. |
| **Issue** | Two appointment UIs (`CRM.tsx` calendar tab + `Calendar.tsx`) with different type color maps. CRM note/appointment deletes are not all `useAsyncAction`. |
| **Severity** | MEDIUM / LOW |
| **Exact file/function** | `src/pages/CRM.tsx`; `src/pages/Calendar.tsx` |
| **Recommended fix** | One calendar surface; wrap remaining deletes. |
| **Business-rule review?** | No |

---

### Inquiries

| Field | Value |
|-------|--------|
| **Module** | Inquiry Leads |
| **Flow tested** | List/update `inquiry_leads` |
| **Result** | Errors toast. |
| **Issue** | Website migration table is `inquiry_leads`. ERP page reads **`inquiry_leads`**. Leads from the site will not appear (empty list or error). **Do not change the website in this pass** — fix the ERP table name to match the existing website table. |
| **Severity** | CRITICAL (module non-functional vs site) |
| **Exact file/function** | `src/pages/InquiryLeads.tsx` `load`; `supabase/migrations/20260502000001_create_website_tables.sql` |
| **Recommended fix** | ERP: `from('inquiry_leads')` only. |
| **Business-rule review?** | No |

---

### Document storage

| Field | Value |
|-------|--------|
| **Module** | CRM documents / Expenses receipts / product images / company logos |
| **Flow tested** | Upload then insert; delete storage then row |
| **Result** | CRM upload rolls back storage if DB insert fails. Expenses upload errors are logged. |
| **Issue** | Still two CRM stores (`crm_files` load + `customer_documents` upload). Expense image delete failure only `console.error`. Product gallery wipe-then-insert (see Products). Google Calendar token still `localStorage` (`src/lib/googleCalendar.ts`). |
| **Severity** | MEDIUM |
| **Exact file/function** | `src/pages/CRM.tsx` `loadCustomerDetail` / `handleUploadDoc`; `src/pages/finance/Expenses.tsx`; `src/lib/googleCalendar.ts` |
| **Recommended fix** | One documents table in UI; toast storage delete failures. Token storage is security (below). |
| **Business-rule review?** | No |

---

### Companies / settings / users

| Field | Value |
|-------|--------|
| **Module** | Settings |
| **Flow tested** | Companies, godowns tab, users, website flags, shipping |
| **Result** | Admin-only in `App.tsx`. Website tab still upserts `settings` (ERP-side; website not modified). |
| **Issue** | `UsersTab.saveRole` ignores `{ error }` and still shows saved. Role change is client `user_profiles` update (RLS-dependent). |
| **Severity** | MEDIUM |
| **Exact file/function** | `src/pages/settings/UsersTab.tsx` `saveRole` |
| **Recommended fix** | Throw/toast on error; admin-only RLS on `role`. |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Issue** | Login looks up `user_profiles` by username **before** password check (enumeration). Existing behavior. |
| **Severity** | LOW |
| **Exact file/function** | `src/pages/Login.tsx` `handleSubmit` |
| **Recommended fix** | Same generic error (already) + always attempt sign-in. |
| **Business-rule review?** | No |

---

### Payments / expenses / purchases (finance)

| Field | Value |
|-------|--------|
| **Module** | Ledger |
| **Flow tested** | Customer/supplier lists and drill-down |
| **Result** | **Broken queries vs HOR schema.** Uses `invoices` (`invoice_number`, `outstanding_amount`, `paid_amount`) and `purchase_entries` (`outstanding_amount`) while Dashboard/Purchase/Invoice create use `invoices` / `purchase_entries`. |
| **Severity** | CRITICAL |
| **Exact file/function** | `src/pages/finance/Ledger.tsx` `loadCustomerList`, `loadSupplierList`, `loadCustomerLedger` |
| **Recommended fix** | Align selects with HOR column names used in `Invoices.tsx` / `Purchase.tsx`. |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Module** | Finance overview |
| **Issue** | Same wrong names: `invoices`, `purchase_entries`, `expense_date`, `courier_entries`. Expenses page uses `expense_date`. |
| **Severity** | CRITICAL |
| **Exact file/function** | `src/pages/finance/FinanceOverview.tsx` load |
| **Recommended fix** | Same HOR names as Dashboard + Expenses + Courier (once Courier table is correct). |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Module** | Expenses |
| **Result** | `useAsyncAction` on save/delete; date filter `expense_date` matches types + this page. If live DB column is `expense_date` (core migration `20260323172832`), this page is **GREEN**; if an older column name remains, it would fail — confirm live. |
| **Severity** | NO ISSUE in code vs current types; confirm live column |
| **Exact file/function** | `src/pages/finance/Expenses.tsx` `loadExpenses` |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Module** | Journal |
| **Issue** | Inserts `journal_entries` only. Not in P&L (`Reports` even if fixed) and not `ledger_entries`. Success message implies accounting. |
| **Severity** | MEDIUM |
| **Exact file/function** | `src/pages/finance/Journal.tsx` `handleSave` |
| **Recommended fix** | Label “memo only” or post ledger — **do not silently start posting**. |
| **Business-rule review?** | **Yes** |

---

### Sales returns

| Field | Value |
|-------|--------|
| **Module** | Sales Returns |
| **Flow tested** | Create, approve, process RPC, cancel |
| **Result** | Process only from `approved`. RPC `process_sales_return_atomic` is idempotent on processed/key. |
| **Issue 1** | Godown from `invoice_items` (HOR table is `invoice_items`). Miss → first active godown. |
| **Severity** | HIGH |
| **Exact file/function** | `src/pages/sales/SalesReturns.tsx` `handleProcess` |
| **Recommended fix** | Read `invoice_items.godown_id` (and variant). Fail if missing rather than first godown. |
| **Business-rule review?** | **Yes** on fail-vs-fallback. |

| Field | Value |
|-------|--------|
| **Issue 2** | Delete/cancel sets `status=cancelled` even after `processed` — **does not reverse stock or ledger**. Toast: “Return cancelled”. |
| **Severity** | HIGH |
| **Exact file/function** | `src/pages/sales/SalesReturns.tsx` `handleDelete` |
| **Recommended fix** | Block cancel after processed, or reverse RPC. |
| **Business-rule review?** | **Yes** |

---

### Godown transfers

| Field | Value |
|-------|--------|
| **Module** | Stock Transfers |
| **Flow tested** | Create via `create_godown_transfer_atomic`; cancel UI |
| **Result** | Create is one RPC (out+in). Duplicate-submit guarded by `useAsyncAction`. |
| **Issue** | `ConfirmDialog` “Cancel Transfer” `onConfirm` only `setConfirmCancel(null)` — **no reverse, no status change**. |
| **Severity** | HIGH (broken action / incorrect affordance) |
| **Exact file/function** | `src/pages/inventory/GodownTransfer.tsx` `ConfirmDialog` |
| **Recommended fix** | Remove the dialog or call a reverse RPC (if product already has one). |
| **Business-rule review?** | **Yes** if cancel-after-complete is allowed. |

---

### Courier / shipping

| Field | Value |
|-------|--------|
| **Module** | Courier |
| **Flow tested** | Save `courier_entries`, optionally set `sales_orders.status = dispatched` |
| **Issue** | HOR shipping is DC-centric (`delivery_challans`, `so_number`). This page uses `courier_entries` and `so_number`. Prefill from DC in App may not match this table. Saving can mark SO dispatched **without** a DC. |
| **Severity** | CRITICAL (screen vs HOR documents) / HIGH (SO status side effect) |
| **Exact file/function** | `src/pages/Courier.tsx` `handleSave`, `loadData` |
| **Recommended fix** | Bind to `courier_entries` + DC id as the rest of HOR; do not invent SO dispatch without DC. |
| **Business-rule review?** | **Yes** if Courier is meant to be a parallel shipment log. |

---

### Reports

| Field | Value |
|-------|--------|
| **Module** | Reports |
| **Flow tested** | Sales, P&L, stock, buy/sell, aging, payables |
| **Issue** | Queries `invoices` / `invoice_items` / `purchase_entries` / `purchase_entry_items` / `godown_stock` / `products.stock_quantity` + `is_active` / `invoice_number` / `outstanding_amount` / `suppliers.balance` + `is_active`. HOR operational app uses `invoices`, `invoice_items`, `purchase_entries`, `godown_stock`, `stock_quantity`, `is_active`, `outstanding_amount`, `invoice_number`. Errors toast and leave empty charts — **looks like “no data”**. |
| **Severity** | CRITICAL |
| **Exact file/function** | `src/pages/Reports.tsx` `loadSales`, `loadPnl`, `loadStock`, `loadBuySell`, `loadAging`, `loadPayables` |
| **Recommended fix** | Copy table/column names from Dashboard + Invoices + Purchase. Stock qty from `godown_stock` (Reports already intends godown sum — table name is wrong). Aging should use `invoice_date`/`due_date` on `invoices`. Buy/sell should filter sale lines by invoice date (join), not item `created_at` (N/A until tables work). |
| **Business-rule review?** | No |

---

### Automation / reminders

| Field | Value |
|-------|--------|
| **Module** | Automation |
| **Flow tested** | Rules UI; `fireAutomation` callers |
| **Result** | Payment path can fire `payment_received`. Calendar fires `appointment_scheduled`. |
| **Issue** | Live `createInvoice` RPC path does **not** call `fireAutomation('invoice_created')`. `stock_low` / `payment_overdue` have no job. `update_status` does not update documents (`automationService.ts`). WhatsApp/email are `wa.me`/`mailto` links. Failures mostly `console.error`. |
| **Severity** | HIGH (invoice rules never run) / MEDIUM (no-op action type) |
| **Exact file/function** | `src/services/documentFlowService.ts` `createInvoice`; `src/services/automationService.ts`; `src/pages/Automation.tsx` |
| **Recommended fix** | Fire from invoice success **or** remove invoice trigger from UI. Remove or implement `update_status`. |
| **Business-rule review?** | **Yes** for auto-opening WhatsApp on invoice. |

---

### Gemstone / product units

| Field | Value |
|-------|--------|
| **Module** | Inventory + SO |
| **Flow tested** | Add/remove pieces, mark sold on SO, receive pieces in purchase RPC |
| **Result** | Purchase receive can insert `product_units` inside `receive_purchase_atomic`. SO `markGemPiecesSold` / revert on delete. |
| **Issue** | Inventory `addGemPieces` is still insert units **then** `processStockMovement` (two commits). DC create does not flip piece status (SO already did). `updateGemPieceMetadata` can change piece `godown_id` without a stock movement (if still present in `stockService.ts`). |
| **Severity** | HIGH (two-step add on Inventory) / MEDIUM (metadata godown) |
| **Exact file/function** | `src/services/stockService.ts` `addGemPieces`, `updateGemPieceMetadata`; `src/pages/sales/SalesOrders.tsx` gem helpers |
| **Recommended fix** | Single RPC for piece+qty (purchase receive already closer). Do not change piece godown without movement. |
| **Business-rule review?** | **Yes** if pieces should be marked sold at DC instead of SO. |

---

### Authentication and roles

| Field | Value |
|-------|--------|
| **Module** | Auth |
| **Flow tested** | Session retry, profile before shell, role flags |
| **Result** | **NO ISSUE** on default-staff flash (fixed). `canAccess*` derived from loaded profile only. Purchase/settings/automation admin-only; finance accountant+admin. |
| **Issue** | If `fetchProfile` throws, user is still signed in with `profile=null` → all access flags false → pages bounce to Dashboard. Google OAuth token in `localStorage`. Staff JWT can still call any RPC that lacks `require_erp_staff` (website checkout insert policy unchanged — **out of scope**). |
| **Severity** | MEDIUM (empty profile) / HIGH (localStorage token) |
| **Exact file/function** | `src/contexts/AuthContext.tsx` `resolveAuthState`; `src/lib/googleCalendar.ts` |
| **Recommended fix** | Sign out or blocking error on missing profile; move Google token off localStorage. |
| **Business-rule review?** | No |

---

### Duplicate mutation paths / dead-but-reachable

| Field | Value |
|-------|--------|
| **Issue** | `salesOrderService.createSalesOrder` still direct-inserts SO+items. Not imported by pages — **dead unless a future import**. `DropShipments.tsx` exists; App maps `drop-shipments` to Dashboard. |
| **Severity** | LOW |
| **Exact file/function** | `src/services/salesOrderService.ts`; `src/pages/sales/DropShipments.tsx`; `src/App.tsx` |
| **Recommended fix** | Delete or throw in unused create. |
| **Business-rule review?** | No |

| Field | Value |
|-------|--------|
| **Issue** | Atomic RPCs live in `supabase/migrations/20260824000000_hor_atomic_operations.sql` (header still says not applied until privileged verify). Frontend **already calls** them. If production was not migrated, Transfer/Receive/Return/Payment **fail at runtime**. |
| **Severity** | CRITICAL **if** migration not on `gtyxjbpbsvzdqfiamnvh`; otherwise NO ISSUE |
| **Exact file/function** | migration file header; RPC names listed in Findings above |
| **Recommended fix** | Confirm functions exist in prod (`rpc` smoke as staff). |
| **Business-rule review?** | No |

---

### N+1 / excessive calls

| Field | Value |
|-------|--------|
| **Issue** | `checkStockForSalesOrder` loops one `godown_stock` select per SO line. Inventory/Sales still load full `godown_stock`. Reports (if fixed) still `prods.find` in loops. Sidebar 60s poll (if unchanged). |
| **Severity** | MEDIUM |
| **Exact file/function** | `src/services/documentFlowService.ts` `checkStockForSalesOrder` |
| **Recommended fix** | One query `in (product_id, godown_id)` pairs. |
| **Business-rule review?** | No |

---

### TypeScript / runtime

| Field | Value |
|-------|--------|
| **Result** | **NO ISSUE** for `tsc` and `vite build`. |
| **Issue** | Runtime errors will still occur on Reports/Ledger/FinanceOverview/Courier/Inquiries because PostgREST returns schema errors (caught as empty + toast, or silent empty). |
| **Severity** | CRITICAL (those modules at runtime) |
| **Recommended fix** | Schema alignment as above. |
| **Business-rule review?** | No |

---

## Module scorecard (QA)

| Module | Color | Notes |
|--------|-------|--------|
| Dashboard | YELLOW | Data OK; dispatch CTA mismatch |
| Products / variants | YELLOW | Stock overlay OK; save races |
| Godown stock | GREEN | Reads godown |
| Direct stock entry | YELLOW | Kernel RPC, per-line |
| Purchase + receive | YELLOW | Receive OK; save/edit/pay not |
| SO create | GREEN | |
| DC create | GREEN | |
| DC edit | RED | Stock bypass |
| Invoice create | GREEN | |
| Invoice view related rows | YELLOW/RED | Wrong child tables |
| Payments (invoice) | YELLOW | Atomic RPC; random PAY- |
| Rate cards | GREEN | Column unified |
| CRM | YELLOW | Silent rate save |
| Calendar | GREEN | Automation fires |
| Inquiries | RED | Wrong table vs website |
| Documents | YELLOW | Dual tables |
| Settings / users | YELLOW | Role save ignores error |
| Expenses | GREEN* | *confirm live `expense_date` |
| Journal | YELLOW | Memo only |
| Ledger / finance overview | RED | Wrong schema |
| Reports | RED | Wrong schema |
| Returns process | YELLOW | RPC OK; godown + cancel |
| Transfers create | GREEN | |
| Transfers cancel | RED | No-op button |
| Courier | RED | Wrong schema / status side effect |
| Automation | YELLOW | Invoice never fires |
| Gemstones | YELLOW | Two-step on Inventory |
| Auth / roles UI | GREEN | |
| Drop shipments | GREEN | Unreachable |

---

## Prioritized punch list (fix next — still no redesign)

### 1. Critical (fix names / stop stock lies)

1. **Reports** — HOR table/column names (`invoices`, `invoice_items`, `purchase_entries`, `godown_stock`, `stock_quantity`, `is_active`, `outstanding_amount`, `invoice_number`).  
2. **Ledger + FinanceOverview** — same.  
3. **InquiryLeads** — `inquiry_leads` (match website; do not change website).  
4. **DC `handleEdit`** — do not replace lines without stock RPC.  
5. **Confirm `20260824000000` RPCs exist in production.**  
6. **Courier** — HOR `courier_entries` + real SO/DC numbers, or hide the page until aligned.

### 2. High workflow / integrity

7. SO hard-delete after cancel.  
8. Transfer cancel dialog no-op.  
9. Return cancel after processed (no reverse).  
10. Purchase `handleSave` ignored errors + edit ledger; mark-paid without payment.  
11. Sales return godown from `invoice_items`.  
12. Invoice view `invoice_items` / `payments`.  
13. Inventory save double-submit.  
14. Invoice automation never fires (or remove trigger).  
15. Gemstone add on Inventory still two commits.

### 3. Medium

16. `getSmartRate` / CRM rate save error handling.  
17. Payment number sequence.  
18. Journal labeled memo-only.  
19. UsersTab role update errors.  
20. Dual CRM calendars / dual document tables.  
21. `checkStockForSalesOrder` N+1.  
22. Google token in localStorage.  
23. Dashboard pending-dispatch → Courier.

### 4. Low / cleanup

24. Unused `salesOrderService` write + `Godowns.tsx` + `DropShipments.tsx`.  
25. Login username enumeration.  
26. Bundle size warning.

---

## What is actually GREEN (do not churn)

- SO/DC/Invoice **create** RPCs and staff wrappers in later migrations.  
- Rate card **column** alignment.  
- Auth profile gate.  
- Dashboard / Inventory **stock display** from `godown_stock`.  
- Purchase **receive** atomic RPC + remaining qty (UI + SQL).  
- Transfer **create** atomic RPC.  
- Return **process** atomic RPC when status is approved.  
- Invoice **payment** atomic RPC (when that migration is live).  
- Typecheck and production build.

**Do not call HOR “done” because it builds.** Reports, ledger, inquiries, courier, DC edit, and several cancel paths are still unsafe or empty at runtime.
