# HOR ERP Business Logic Baseline

Date: 2026-08-23  
Source: complete `src/` application review, all migrations, and `ERP_STABILIZATION_AUDIT.md`.

## Product and catalog

- Products are created/edited in `src/pages/Inventory.tsx` and persisted in `products`; product type values include simple, variant, and gemstone. Product deletion uses the guarded `safe_delete_product` RPC and is blocked when dependent purchasing/sales data exists.
- Variants are child rows in `product_variants`, selected on purchase, sales, transfer, and inventory screens. Their physical quantity is represented by `(product_id, variant_id, godown_id)` rows in `godown_stock`; `product_variants.stock_quantity` is a cache.
- Units are the configured product unit text. Gemstones additionally use one `product_units` row per physical piece, with weight, status, and godown.
- Product images are stored in the product image/storage flow. Pricing is held on product/variant and document item fields; document prices are snapshots.
- `products.stock_quantity` is maintained as a company-wide cache by stock RPCs and remains in place because website and ERP screens consume it.

## ERP / website integration

- ERP products are linked to website catalog records by `product_web_meta.product_id` (one row per product). Shared fields are product identity, SKU/slug, description/web metadata, images, pricing references, product/variant identity, and publishing/visibility flags.
- ERP-only fields include godown rows, movement history, supplier/purchase fields, low-stock alert, internal cost/accounting fields, and piece metadata. Website-only fields live in `product_web_meta` (SEO/meta/content and publish state).
- Publishing is controlled by the product web metadata `is_published`/visibility flags and product `show_on_website`; unpublishing leaves ERP inventory untouched. Images remain linked through product image rows/storage paths.
- Website availability must remain a public representation; internal godown rows and movement history are protected by RLS. The existing public catalog currently exposes `products.stock_quantity`, so this cache cannot be removed without a reviewed website change.

## Purchasing / receiving

- The live Purchase page is `purchase_entries`-centric. Saving a purchase entry writes the bill and supplier ledger/balance; it does not add physical stock.
- “Receive goods” selects a godown and posts each non-gemstone line through `processStockMovement(type='purchase')`; gemstone lines insert `product_units` and then post quantity. The entry's accumulated `received_qty` and delivery status are updated afterward. Partial receipt is supported; final receipt marks delivered/completed.
- Purchase cancellation uses `cancel_purchase_entry`, reversing purchase movements and supplier accounting according to the existing rule. Editing a bill does not rebuild already received stock.
- PO tables/RPCs exist in migrations, but the mounted UI flow is the purchase-entry flow. PO acceptance itself does not post stock; physical stock enters only at receive/inward. This distinction is preserved.

## Direct stock entry

- Inventory, Godown Stock, Settings → Godowns, and the unmounted legacy Godowns page perform opening stock and adjustments by calculating a signed delta and calling `processStockMovement(type='adjustment')`.
- These are manual events and remain distinct from purchase/return/transfer movement types and references.

## Sales

- Sales order creation/confirmation uses `create_sales_order`; it does not deduct or reserve stock.
- Delivery Challan creation uses `create_delivery_challan`; this is the physical event. It deducts the exact product, variant, quantity, and godown atomically and fails the whole transaction on insufficient stock. A missing godown is currently silently skipped by the legacy function and is an integrity defect to harden, not a business-rule change.
- Invoice creation uses `create_invoice` after a DC and writes financial ledger entries only. It must not change physical stock. Invoice cancellation reverses accounting only.
- DC cancellation uses `cancel_delivery_challan` and reverses the exact original physical movement once. It is blocked while an active invoice exists, preserving SO → DC → Invoice ordering.
- Sales returns retain pending → approved → processed → cancelled. Processing posts a `return` movement only when `return_to_stock=true`; non-stock returns do not alter inventory. Existing client-side processing is non-idempotent and will be hardened without changing statuses.

## Transfers

- Godown Transfer records a transfer number, source/destination godowns, product/variant and quantity. Existing UI posts `transfer_out` then `transfer_in`; total company stock should remain unchanged. The operation is currently two client calls and cancellation is a UI no-op. Atomic execution will preserve the same record/status semantics.

## Gemstones

- `product_units` is piece identity and status (`in_stock`/`sold`); `godown_stock.quantity` remains the physical quantity. Receive/delete helpers currently perform two client-side writes, and piece metadata godown changes do not move quantity. These are integrity defects; piece-level meaning is preserved.

## Finance and dispatch

- Supplier liability is recognized when a purchase entry is saved; customer receivable is recognized when invoice is created. Payments update invoice balances and ledger entries. These timings and accounting meanings are preserved.
- `dispatchService` is status/tracking only. The legacy `workflowService.onInvoiceCreated` still contains an invoice stock deduction path but is not used by current sales pages; it is quarantined/removed from stock behavior.

## Authentication

- Auth state is subscribed through `onAuthStateChange`; profile role loads asynchronously. Initial `getSession()` is missing, causing hard-refresh/session races. Stabilization will load the initial session and profile before role-dependent UI without changing authentication or website customer behavior.

## Explicit ambiguities

1. PO acceptance versus purchase-entry creation is not represented by a mounted PO screen; migrations define PO RPCs but current users operate Purchase entries. No new PO policy is inferred.
2. Transfer cancellation is not implemented by the current UI; no cancellation policy is invented.
3. Historical cache/movement mismatches require privileged read-only reconciliation before any repair. No historical data is rewritten in stabilization.

