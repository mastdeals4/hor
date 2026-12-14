# HOR Production Readiness

Last updated: 2026-10-14  
Project: `gtyxjbpbsvzdqfiamnvh`

## GREEN — DONE

- **Build gates:** `npm run typecheck`, `npm run build`, and `npm run lint` all pass with 0 errors.
- **Core database stabilization:** `20260823000000_stabilize_stock_kernel.sql` and `20260824000000_hor_atomic_operations.sql` are active in production; core RPCs are staff-authorized.
- **Stock write boundary:** Active application mutations route exclusively through the stock kernel; no direct application writes to `godown_stock` or `stock_movements` remain.
- **Sales workflow:** SO → DC → Invoice is preserved; DC is the exclusive physical stock event and Invoice is financial-only.
- **Purchase workflow:** PO → Stock Inward remains intact; atomic receiving and remaining-quantity validation are live.
- **Bill generation / Insufficient stock bug:** Fixed deceptive UI stock fallback where variant rows fell back to product-level aggregate totals; added auto-routing to the godown holding variant stock; enhanced pre-flight shortage errors to display alternate godowns with stock.
- **Customer pricing:** Unified on `customer_rate_cards.rate` hierarchy with error visibility on save.
- **Document & history protection:** Zero historical stock movements, balances, or gemstone discrepancy rows were deleted or modified.

## YELLOW — PENDING

- **Gemstone piece insertion & stock atomicity:** Currently protected by client-side compensation logic; requires an authorized atomic database RPC (`insert_gem_pieces_atomic`) to be 100% fail-safe against browser/network drops.
- **Purchase mark-as-paid & supplier balance atomicity:** Currently protected by client-side compensation logic; requires an authorized atomic database RPC (`mark_purchase_paid_atomic`) to prevent concurrency races and lost updates.
- **Authenticated end-to-end testing:** Live authenticated transactions in production have NOT been executed (only static analysis, builds, lint, typecheck, and read-only reconciliation probes have passed).
- **Historical reconciliation:** 41 duplicate movement groups, 3 gemstone count mismatches, 1 variant anomaly, and 3 missing-godown DC lines remain quarantined pending physical inventory counting.
- **External website integration:** Intentionally deferred to avoid touching public website contracts.

## RED — BLOCKED

- **None.** No critical application defects block operation. The application is ready for controlled staff-authenticated testing.

