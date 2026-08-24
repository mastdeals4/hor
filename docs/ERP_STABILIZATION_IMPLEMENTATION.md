# HOR ERP Stabilization Implementation

Date: 2026-08-23

## Business logic preserved

The baseline and preservation matrix document the observed product/catalog, website, purchasing/receiving, direct stock, SO → DC → Invoice, cancellation, returns, transfers, gemstone, dispatch, finance, and auth behavior. No reservation, batch system, new accounting timing, or new cancellation policy was introduced. Historical data was not rewritten.

## Changes made

### Frontend

- `AuthContext` now loads the persisted Supabase session on mount and waits for profile loading, fixing hard-refresh/session races without changing auth semantics.
- Dashboard low-stock totals now aggregate authoritative `godown_stock` rows by product instead of treating the cached product total as physical truth.
- Purchase receiving validation compares a receive batch with the entry's remaining ordered quantity, preventing over-receive while preserving partial receiving.
- The legacy `workflowService.onInvoiceCreated` hook no longer posts stock. DC remains the sole sales stock event; the hook retains non-stock invoice side effects.

### Database migration

`supabase/migrations/20260823000000_stabilize_stock_kernel.sql`:

- Adds `stock_movements.variant_id` for variant-correct audit identity.
- Replaces `post_stock_movement` with staff authorization, exact variant/godown targeting, negative-stock rejection, movement insertion, product cache maintenance, and variant cache maintenance.
- Adds a database guard that rejects a DC when any stockable sales-order line lacks a godown, eliminating silent skipped deductions.
- Removes ordinary authenticated INSERT/UPDATE/DELETE policies from `godown_stock` and `stock_movements`; authorized manual entries continue through the RPC.

Migration status: **verified safe by source review, not applied**. The configured project was confirmed from `.env` and the REST `sb-project-ref` header. Supabase CLI authentication does not have access to this project, and no service-role/database credential is available. The unrelated `anzen/avira` connection must not be used.

## Explicitly not changed

- Purchase accounting timing (bill save versus physical receive).
- SO confirmation/reservation behavior.
- Invoice accounting and cancellation behavior.
- Gemstone piece meaning/status.
- Website product linkage, images, prices, publishing, or public catalog fields.
- Transfer cancellation semantics (the current UI is a no-op; this remains a documented review item).

## Reconciliation

`docs/INVENTORY_RECONCILIATION_BASELINE.md` contains the required read-only SQL pack and the observed results. Catalog counts (86 products, 31 variants) are confirmed through anon REST. All operational inventory/document checks are **UNKNOWN / NOT VERIFIABLE** because RLS returns empty arrays and privileged access to project `gtyxjbpbsvzdqfiamnvh` is unavailable. No automatic repair was performed.

## Verification

- `npm run build` — passed (Vite production bundle generated).
- `npm run typecheck` — existing repository type errors remain in Inventory, Bundles, GodownStock, Purchase, SalesOrders, DeliveryChallan, SalesOrderPrint, and ShippingRates. The stabilization edits do not introduce new reported errors; these pre-existing errors should be addressed in a separate compile-cleanup pass.
- Supabase migration execution and privileged reconciliation remain pending against the actual configured project.
- Live database object verification (function definition, grants, RLS policies, `variant_id`, and stock behavior) is pending the same privileged access.

## Locked business-rule verification

- Purchase Entry continues to create supplier accounting; Receive Goods remains the only purchase physical-stock path.
- Opening Stock and Stock Adjustment continue to use `post_stock_movement` with `adjustment` identity; they were not converted to purchases.
- SO creation/confirmation has no stock mutation or reservation.
- DC remains the stock-out event; the new missing-godown guard prevents a silent skipped line.
- Invoice and invoice cancellation remain accounting-only; the legacy invoice stock hook no longer posts inventory.
- Returns retain pending → approved → processed → cancelled and were not otherwise changed.
- Transfers, gemstones, website/catalog linkage, and finance timing were not changed in this pass.

## Remaining integrity work requiring follow-up

1. Make transfer header/items and both stock legs one idempotent database transaction, then route the current transfer UI through it.
2. Make purchase receive, sales-return processing, and gemstone piece receive/delete one transaction with an operation key.
3. Add operation-id idempotency to stock movements and document receive/retry paths.
4. Standardize remaining ERP stock reads (Sales Orders, Reports, product screens) on `godown_stock` while preserving public website availability.
5. Run the reconciliation SQL with a privileged role; investigate and explicitly approve any historical repair.
6. Remove or quarantine unused direct-insert invoice/SO services and verify no external caller uses them.

Any proposal that changes one of the preserved business rules must be labeled `BUSINESS RULE CHANGE — REQUIRES REVIEW` before implementation.

## HOR security/pricing/auth pass (2026-08-23)

- Added `20260823000001_hor_website_security.sql` with safe `website_products` and `website_settings` views, published-product image/variant RLS, and targeted ERP authorization defenses.
- The migration is intentionally pending live deployment until the external website switches from direct `products`/`product_variants`/`settings` reads to the safe views documented in `WEBSITE_UPDATES_NEEDED.md`; this prevents a catalog outage while removing public ERP-field exposure.
- [HOR_WEBSITE_INTEGRATION_MAP.md](/Users/Kunal/Documents/hor/docs/HOR_WEBSITE_INTEGRATION_MAP.md) now records that those direct table reads are the documented existing contract and that runtime consumption is unverified. Existing public policies have not been removed from the live project.
- Unified CRM and `getSmartRate` on the schema-authoritative `customer_rate_cards.rate` field without changing the rate-card → last-rate → selling-price hierarchy.
- Kept the existing dead-invoice stock removal intact; no live `documentFlowService` accounting behavior was changed.
- Auth now blocks role-dependent UI until profile resolution; no role definitions or permissions changed.
- Website checkout self-insert, finance architecture, and inventory stabilization remain intentionally untouched.

## Continued caller-side reliability pass (2026-08-23)

- Reports use consistent parent document dates and authoritative godown stock aggregates, with explicit query-error states.
- Purchase receiving duplicate clicks are blocked and receive validation/write failures no longer produce false success; PO → Stock Inward semantics are unchanged.
- Sales return edit/cancel actions now check writes, prevent duplicate submissions, and refresh after successful completion only.
- Automation failures are logged per rule/reminder while remaining best-effort; no new automation behavior or scheduler was introduced.

The production build passed after these changes. Typecheck still reports only the previously documented repository errors.

## Additional application reliability pass

- Calendar appointment/travel-plan operations now use independent async guards, explicit Supabase error handling, and post-success refreshes. Google Calendar failures remain best-effort and visible in the existing error surface.
- Companies settings and Dashboard now surface load/mutation/query failures rather than silently replacing data or claiming success.
- No external website object, policy, checkout path, staged website migration, inventory kernel, historical stock, or accounting architecture was changed.

## Atomic operations migration prepared (2026-08-24)

`supabase/migrations/20260824000000_hor_atomic_operations.sql` adds staff-gated transactional RPCs for:

- godown transfer (header/items + transfer-out + transfer-in)
- purchase receive (including gemstone piece rows + stock and receive status)
- sales-return processing (return stock + ledger + processed status)
- invoice payment (payment + invoice totals/status + ledger + SO closure)

Each path has retry protection using the existing transfer/payment identifiers or a dedicated operation key. Callers were migrated in `GodownTransfer.tsx`, `Purchase.tsx`, `SalesReturns.tsx`, and `invoiceService.ts`. No accounting policy, inventory source-of-truth, website integration, or historical data was changed.

The kernel migration and atomic-operations migration were applied to the linked HOR project through the privileged Supabase database query path on 2026-08-24. The staged website migration was not applied. Because the repository has historical local/remote migration-history differences, the atomic SQL was applied directly and migration-history reconciliation remains an operational follow-up.

## Final application verification (2026-08-24)

- Atomic RPC signatures and all migrated caller payloads were reviewed together.
- Receive now locks the purchase entry and derives remaining quantity from persisted rows, protecting concurrent partial receives.
- Transfer execution serializes the godown pair before stock row locks, protecting opposite-direction concurrent transfers from avoidable deadlocks.
- Payment idempotency validates that an existing payment key cannot be reused for a different invoice or amount.
- No active caller bypasses the atomic transfer/receive/return/invoice-payment paths. Ledger advance settlement remains intentionally separate from invoice payment semantics.
- `runQueryWithGlobalRecovery` now correctly accepts Supabase PromiseLike builders.
- Inventory, Bundles, and SalesOrderPrint type defects were corrected at the type/source level.

Final checks: `npm run typecheck` passes with zero errors and `npm run build` passes. Live RPC signatures, authenticated EXECUTE grants, staff guards, and stock-table SELECT-only policies were verified. Production transaction tests still require an authenticated staff test session; no test stock or financial data was created.

## Privileged reconciliation result

The 2026-08-24 read-only reconciliation found zero product-cache, variant-cache,
negative-stock, orphan-purchase, or missing-SO-godown mismatches. It found 41
duplicate movement groups, 3 gemstone piece/quantity mismatches, 1 variant-shape
anomaly, and 3 non-cancelled DC lines missing godown. These are historical
findings only; no repair was performed.

## Final verification correction (2026-08-24)

The earlier pending-access statements in this historical document are
superseded by the live verification recorded above. The configured project is
`gtyxjbpbsvzdqfiamnvh`; the kernel and atomic-operation migrations were applied
directly and verified live. `supabase migration list --linked` still shows
those files as local-only bookkeeping entries because blanket history replay
was intentionally avoided and the website migration remains deferred.

Anonymous probes of all five core RPCs returned the expected
`ERP staff authorization required` guard without mutating data. The final
caller audit found no active imports of the legacy direct invoice creator or
`workflowService`; those duplicate mutation paths were removed. Both
`npm run typecheck` and `npm run build` pass.
