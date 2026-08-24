# HOR Final Stabilization Report

Date: 2026-08-24  
Project: `gtyxjbpbsvzdqfiamnvh`  
Scope: HOR ERP application. The external website remains explicitly out of
scope.

## Executive result

HOR application code and the HOR database stabilization paths are verified at
the source/build level, and the core RPC staff guards are live. No historical
stock repair was performed. HOR is **ready for controlled authenticated live
testing**, but should not be called fully production-clean until the remaining
yellow/red items below are resolved or formally accepted.

## Module status

| Module | Status | Final assessment |
|---|---|---|
| Stock kernel/cache protection | YELLOW | Core migration live; historical anomalies remain review-only |
| Transfers | YELLOW | Atomic caller/RPC verified; authenticated transaction test pending |
| Purchase receiving | YELLOW | Atomic caller/RPC and remaining-quantity guard verified |
| Sales returns | YELLOW | Atomic caller/RPC verified; cancellation policy remains review |
| Invoice payments | YELLOW | Atomic invoice-payment path verified; Ledger advance is separate |
| SO → DC → Invoice | GREEN | Active path verified; invoice is financial-only |
| Customer pricing | GREEN | One authoritative `customer_rate_cards.rate` hierarchy |
| Auth/profile loading | GREEN | No default staff role during unresolved profile load |
| Reports/dashboard | YELLOW | Date/source consistency fixes applied; live operational verification pending |
| CRM/calendar | YELLOW | Error/loading/duplicate-submit fixes applied; dual existing calendar UX remains |
| Documents/storage | YELLOW | Failure reporting and cleanup improved; storage policy audit remains |
| Automation | YELLOW | Best-effort observability only; no scheduler or message sender exists |
| Finance/accounting | YELLOW | Reliability fixes preserve existing model; AR/AP/journal decisions remain review |
| Migration state | YELLOW | Live schema verified; migration bookkeeping diverges |
| Website/catalog security | RED (deferred) | Existing public contract intentionally untouched; website migration unapplied |
| Historical reconciliation | YELLOW | Anomalies documented; no automatic repair justified |

## Fixed and verified

- `godown_stock.quantity` remains the physical source of truth; product and
  variant stock fields remain caches.
- `post_stock_movement` is staff-gated, exact-godown/variant aware,
  negative-stock protected and cache-maintaining.
- Active transfer, purchase receive, sales-return and invoice-payment callers
  use the atomic RPCs with retry/idempotency keys.
- The unreferenced direct-insert invoice creator and unreferenced
  `workflowService` duplicate mutation path were removed after repository-wide
  caller tracing found no imports.
- Invoice remains financial-only; DC remains the physical sales stock event.
- Purchase accounting timing, partial receiving, gemstone piece meaning and
  customer pricing hierarchy were preserved.
- Auth/profile loading, duplicate-click guards, caller-side error reporting,
  report date filtering and stale-success paths were stabilized.
- `npm run typecheck` passes with zero errors.
- `npm run build` passes. Only non-failing Browserslist freshness and bundle
  size warnings remain.

## Supabase migration verification

The linked project is `gtyxjbpbsvzdqfiamnvh`.

Applied and live-verified through privileged SQL:

- `20260823000000_stabilize_stock_kernel.sql`
- `20260824000000_hor_atomic_operations.sql`

The linked migration list confirms historical divergence: these files are
local-only bookkeeping entries because they were applied directly. No blanket
`supabase db push` or historical replay was performed.

Anonymous probes returned the expected `ERP staff authorization required`
response for all five core RPCs without mutating data:

- `post_stock_movement`
- `create_godown_transfer_atomic`
- `receive_purchase_atomic`
- `process_sales_return_atomic`
- `record_invoice_payment_atomic`

The external website migration
`20260823000001_hor_website_security.sql` remains intentionally unapplied.

## Remaining issues and decisions

1. Historical reconciliation: 41 duplicate-looking movement groups, 3
   gemstone quantity/piece mismatches, 1 variant-shape anomaly and 3 DC lines
   without godown remain documented in `HOR_RECONCILIATION_ANOMALY_REPORT.md`.
   None was proven safe to repair; no historical row was changed.
2. Authenticated transaction tests require a dedicated staff test session and
   non-production test records.
3. Migration-history bookkeeping requires a schema diff and owner approval.
4. Website public-field/RLS hardening, catalog views and checkout policy are
   deferred until the external website source is available. This remains
   external work and was not touched.
5. AR/AP source of truth, journal semantics, balance policy, hard-delete policy,
   automation scheduling/sending and website checkout changes remain business
   review items where applicable.

## Final readiness

HOR is code/build ready for controlled authenticated live testing. It is not
fully production-clean while the deferred external website security boundary,
historical anomaly decisions and authenticated transaction test coverage remain
open.

