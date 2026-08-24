# HOR Remediation Progress

Date: 2026-08-23

## Safe fixes completed in this pass

**Deployment status:** The website/RLS migration is staged only. It has not
been applied to Supabase, because the external website does not consume the
new views yet and its source/runtime contract is unavailable. Existing table
policies and integrations remain live and unchanged.

### Website / RLS

- Prepared `supabase/migrations/20260823000001_hor_website_security.sql` for
  later deployment after website-owner verification; do not apply it yet.
- Added `public.website_products`, exposing only active, website-visible catalog fields. Purchase cost, ERP stock caches, low-stock thresholds, supplier data, and financial/internal fields are excluded.
- Added `public.website_product_variants` with display identity/pricing and an availability boolean, without exposing variant stock quantities.
- Added `public.website_settings`, exposing only `shopping_mode` and `website_open` key/value rows.
- Removed broad public reads from base `products` and `settings` policies. ERP staff retain their existing base-table policies; the external website must use the safe views.
- Product images and variants are now publicly readable only when their parent product is active and `show_on_website=true`.
- The image policy uses a narrow `is_public_product` SECURITY DEFINER predicate so RLS on the base product table cannot accidentally make published images disappear.
- Added authorization defense for document-number allocation, product deletion, password administration, and ERP document writes via staff checks/triggers. The existing inventory-kernel RPC remains separate and was not modified.

RPC purpose/authorization summary:

| Function | Purpose | Authorization |
|---|---|---|
| `next_document_number` | ERP document sequence allocation | ERP staff helper check |
| `safe_delete_product` | guarded product/dependency deletion | ERP staff helper check |
| `create_sales_order` | mounted ERP SO creation | ERP staff wrapper; website direct draft/pending path unchanged |
| `create_delivery_challan` / `create_invoice` | SO→DC→Invoice ERP flow | ERP staff wrappers; DC remains physical, invoice financial |
| `cancel_delivery_challan` / `cancel_invoice` / `cancel_purchase_entry` | ERP cancellation workflows | ERP staff wrappers |
| `update_user_password` | administrative password helper | admin profile check |
| `post_stock_movement` | physical stock kernel | existing separate inventory migration; not changed here |

Trigger-only SECURITY DEFINER functions (`handle_new_user`,
`create_customer_for_new_user`, timestamp/balance triggers) were not exposed as
RPCs and were not gated, because adding a caller check would break auth/signup
or existing trigger execution. Their website/customer behavior remains intact.

### Customer rate cards

- Migration history defines `customer_rate_cards.rate` as the authoritative field.
- CRM previously read/wrote nonexistent `custom_rate`; it now reads `rate`, maps it to the existing local display name, and writes `rate`.
- `getSmartRate` already reads `rate`, so the hierarchy is unchanged: customer rate card → customer/product last rate → selling price.
- No pricing migration or data rewrite was performed.

### Invoice legacy path

- Verified the live document flow uses `documentFlowService`.
- `workflowService.onInvoiceCreated` no longer posts physical stock. Invoice remains financial-only and DC remains the stock event.

### Auth/profile loading

- `AuthContext` now keeps `isAuthLoading=true` until the initial session and authenticated user's profile have resolved or profile loading has genuinely failed.
- The implicit `role ?? 'staff'` fallback was removed. Missing profiles no longer receive staff permissions or a staff UI flash.
- Role names and permission definitions were not changed.

## Intentionally not changed

- `sales_orders_self_insert` and `sales_order_items_self_insert` remain unchanged.
- Website checkout currently inserts draft/pending sales orders directly under those self-insert policies, bypassing `create_sales_order` numbering, payload validation, and ERP godown assignment. Removing that path or forcing the RPC would change website checkout behavior: **BUSINESS RULE CHANGE — REQUIRES REVIEW**.
- No payment RPC, AR/AP source-of-truth change, journal redesign, balance redesign, or accounting rewrite.
- No inventory-kernel tables, RPCs, transfers, returns, receiving, gemstones, stock reconciliation, or historical stock repair.

## Verification

- `npm run build`: passed.
- `npm run typecheck`: still reports the pre-existing repository errors in Inventory, Bundles, GodownStock, Purchase, SalesOrders, DeliveryChallan, SalesOrderPrint, and ShippingRates. No new errors were reported in the changed AuthContext, App, CRM, rate-card service, or workflow path.
- External website runtime verification is blocked because the website source is not present in this repository and the configured Supabase project is not available to privileged CLI access. The required view names and queries are documented in `WEBSITE_UPDATES_NEEDED.md`.
- [HOR_WEBSITE_INTEGRATION_MAP.md](/Users/Kunal/Documents/hor/docs/HOR_WEBSITE_INTEGRATION_MAP.md) records the current documented contract and marks all external-runtime dependencies that remain unverified.
- Migration application/live RLS verification remains pending project-owner access; no unrelated Supabase project was used.

## Additional production-reliability fixes

- CRM customer, product, calendar, detail, rate-card, and document loads now surface query failures instead of silently replacing data with empty lists.
- CRM document upload removes the storage object when the database record insert fails; document deletion now reports storage/row failures and avoids pretending success.
- Invoice payment entry now validates positive/non-overpaying amounts, disables duplicate clicks while saving, checks every related write, and only closes with a success toast after all client-side steps succeed. The remaining multi-write atomicity risk is documented as `H-FIN-2` and requires a reviewed payment RPC.
- Expense list/image upload/delete failures now show actionable errors and storage deletion failures stop the parent-row delete.

Remaining safe-work queue: reports/dashboard source consistency, purchase/sales caller error handling, automation observability, CRM/calendar duplicate UX, and database-backed atomic payment/receive/return/transfer work where business semantics remain unchanged.

## Continued stabilization (reports, purchasing, automation)

- Reports now applies the selected date range consistently at the parent-document level: invoice reports use `invoices.invoice_date`, purchase reports use `purchase_entries.entry_date`, and child lines are restricted to those parent IDs. Cancelled invoices remain excluded.
- Reports now surfaces failures for P&L, stock, aging, payables, sales, and buy/sell queries instead of silently rendering partial/empty figures. Stock valuation uses the authoritative `godown_stock` aggregate; the cached `products.stock_quantity` is no longer used as a fallback.
- Purchase receiving now has an independent async lock and disabled button to prevent duplicate clicks. Invalid/zero/over-remaining quantities and gemstone piece-count errors are shown as failures; stock and delivery-status errors prevent a success state. Existing PO → Stock Inward timing and movement types are unchanged.
- Purchase delivery-date updates now report Supabase failures rather than updating stale local state optimistically.
- Automation rule and reminder insert failures are logged per rule with context. Automation remains best-effort and does not alter the triggering business transaction; no new scheduler, sender, or status-update behavior was invented.
- Sales Returns now reports initial-load failures, protects edit/cancel actions with async locks, checks each edit/cancel write, and refreshes only after successful completion. The pending → approved → processed → cancelled workflow and return-to-stock meaning are unchanged.
- Calendar now reports month/upcoming query failures, prevents duplicate appointment/travel-plan submissions, checks appointment/travel/delete writes, and reports success only after refresh. Google Calendar remains best-effort and its existing sync behavior is unchanged; the separate CRM calendar UI remains intact.
- Companies settings now reports load/upload/save/delete failures instead of silently swallowing them or showing stale success state.
- Dashboard now surfaces failed query groups while retaining the existing calculations and authoritative godown-stock low-stock aggregation.
- Fixed two pre-existing caller bugs found during the reliability audit: Delivery Challan customer-rate recalculation now uses its actual `calcTotal` signature, and Shipping Rates uses the supported `ConfirmDialog.confirmLabel` prop. These are compile/runtime correctness fixes with no workflow change.

## Database-integrity pass (migration prepared, live application pending access)

- Added `supabase/migrations/20260824000000_hor_atomic_operations.sql` with staff-authorized, transactional RPCs for godown transfer, purchase receive, sales-return processing, and invoice payment. The migration adds an internal operation-key table for retry idempotency and does not touch website objects, historical stock, or accounting architecture.
- Godown Transfer now calls `create_godown_transfer_atomic`; header, detail rows, source deduction, and destination addition commit together. Existing transfer number/source/destination/product/variant/status semantics remain unchanged.
- Purchase Receive now calls `receive_purchase_atomic` with a modal operation key. Non-gemstone and gemstone piece lines are submitted in one transaction; received quantity and delivery status update in the same transaction. Existing partial/final receiving behavior is preserved.
- Sales Return processing now calls `process_sales_return_atomic`; return-to-stock movements, ledger credit, and processed status commit together. Pending → approved → processed → cancelled remains unchanged.
- Invoice payment recording now calls `record_invoice_payment_atomic`; payment row, invoice totals/status, ledger entry, and SO closure commit together. The existing financial meaning and payment timing are preserved; automation remains a best-effort post-commit side effect.

Live migration application is pending privileged access to project `gtyxjbpbsvzdqfiamnvh`. Until applied, the new callers require the migration/RPCs to be deployed together; no security weakening or fallback multi-write path was introduced.

Verification: `npm run build` passed after routing the callers. Targeted typecheck output contains no errors in GodownTransfer, Purchase, SalesReturns, Invoices, or invoiceService; the remaining typecheck failures are legacy errors in unrelated Inventory/Bundles/GodownStock/SalesOrders/SalesOrderPrint areas documented previously.

## Final verification pass (2026-08-24)

- Reviewed all four RPC signatures against their callers. Transfer, receive, return, and invoice-payment payloads now match the declared parameter types.
- Strengthened receive concurrency by locking the purchase entry inside the RPC and calculating remaining capacity from persisted entry/item quantities rather than trusting stale UI values.
- Added deterministic godown-pair advisory serialization for transfers to reduce opposite-direction deadlocks while retaining row-level stock locking.
- Confirmed duplicate paths: no active transfer header insert, purchase receive stock post, return process, or invoice payment caller bypasses the new RPCs. Ledger advance settlements remain a separate existing business event and are not invoice payments.
- Confirmed payment retries use a stable modal operation/payment number; invoice payment idempotency rejects reuse of a key for a different invoice/amount.
- Fixed the shared Supabase recovery helper to accept Supabase's PromiseLike query builders, removing a broad class of false TypeScript failures.
- Fixed remaining type errors in Inventory, Bundles, and SalesOrderPrint without suppressing checks or changing workflows.

Verification results: `npm run typecheck` passes with zero errors; `npm run build` passes. At the time of this verification the migration was code-complete but awaiting privileged access; the live status is recorded below.

## Live verification update (2026-08-24)

- The configured HOR project `gtyxjbpbsvzdqfiamnvh` is now linked and privileged database query access is available.
- Applied `20260823000000_stabilize_stock_kernel.sql` and `20260824000000_hor_atomic_operations.sql` directly through the linked database query path. The staged website migration `20260823000001_hor_website_security.sql` was not applied.
- Verified all five RPC signatures, authenticated EXECUTE grants, `is_erp_staff()` guards, and stock-table policies (SELECT-only for ERP staff; no ordinary stock DML policies).
- Read-only reconciliation: product cache mismatches 0, variant cache mismatches 0, negative stock 0, orphan purchase movements 0, missing SO godowns 0; duplicate movement groups 41, gemstone mismatches 3, variant-shape anomalies 1, non-cancelled DC lines missing godown 3.
- No historical data or test transactions were changed. The four non-zero anomaly classes remain REVIEW/investigation items and must not be repaired blindly.
- Migration-history metadata still has pre-existing local/remote differences; direct SQL application was used to avoid applying the deferred website migration or unrelated historical files.

Verification for this continuation: `npm run build` passed. Typecheck remains limited by the pre-existing errors listed above; no new build errors were introduced by Reports, Purchase, or automation changes.

## Remaining high-risk items requiring database access or review

- Transfer header/items plus both stock legs are still client-orchestrated; an atomic transfer RPC is prepared work but cannot be safely routed until the migration is applied and live schema/RPC access is verified.
- Purchase receive, sales-return processing, gemstone piece operations, and payment writes still have multi-step database semantics. Further atomic RPC work must be applied and verified against the configured HOR project before changing callers.
- External website tables, policies, staged website migration, checkout, and catalog contract were not modified.
- AR/AP source-of-truth, journal semantics, hard-delete policy, and automation scheduling/sending remain unchanged where a business decision is required.

## Final full-application verification (2026-08-24)

- Re-scanned mutation callers and RPC usage across `src/`. Active transfer,
  purchase receive, sales-return processing and invoice-payment flows use the
  atomic RPCs. The Ledger advance-settlement path remains a separate existing
  business event and was not conflated with invoice payment.
- Verified there are no remaining in-repository imports of the legacy direct
  invoice creator or `workflowService`; both unreferenced duplicate mutation
  paths were removed. The live invoice path remains
  `documentFlowService.createInvoice`, and invoice remains financial-only.
- Verified the live HOR project responds to all five core RPC endpoints with
  the expected `ERP staff authorization required` guard for anonymous calls:
  `post_stock_movement`, `create_godown_transfer_atomic`,
  `receive_purchase_atomic`, `process_sales_return_atomic`, and
  `record_invoice_payment_atomic`. No mutation was performed by these checks.
- `supabase migration list --linked` confirms migration-history divergence:
  the three 20260823/24 files are local-only in bookkeeping, while their live
  functions/policies were previously verified after direct privileged SQL
  application. No blanket `db push` was run. The staged website migration
  `20260823000001_hor_website_security.sql` remains unapplied.
- `npm run typecheck` passes with zero errors. `npm run build` passes; Vite
  reports only the existing Browserslist freshness and bundle-size warnings.
- Remaining non-safe or externally blocked items are unchanged: historical
  stock anomalies, website RLS/catalog migration, website checkout policy,
  accounting source-of-truth decisions, automation scheduling/sending, and
  migration-history bookkeeping repair.
