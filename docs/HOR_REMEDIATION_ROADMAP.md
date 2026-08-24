# HOR — Remediation Roadmap

**Date:** 2026-08-23  
**Rule:** Do not fight the in-flight Codex inventory kernel. Verify it, then pick the next layer.

This app is HOR. Do not import pharma ERP accounting. Do not “just change” operator behavior — items marked **REVIEW** need a human decision.

---

## Phase 0 — Let Codex finish inventory (do not duplicate)

Already in repo: `supabase/migrations/20260823000000_stabilize_stock_kernel.sql`

Expect that pass to cover: `post_stock_movement` staff gate + variant cache; drop staff DML on `godown_stock` / `stock_movements`; DC insert guard for missing godown.

**After merge, verify (operators, not this audit):**

1. DC with missing line godown is rejected (or lines always have godown).
2. Variant Inventory numbers match `godown_stock`.
3. Website JWT cannot call `post_stock_movement`.
4. Transfers/returns/receive still **not** atomic — remaining RED.

**Do not** start a second stock-kernel rewrite until this is proven.

---

## Phase 1 — Critical data integrity (after kernel)

| Order | ID | Work | Owner | Mig? | Logic change? |
|-------|-----|------|-------|------|----------------|
| 1.1 | C-PRC-1 | Unify `customer_rate_cards` column + one reader (`getSmartRate` + CRM) | FE+DB | maybe | No |
| 1.2 | C-FIN-1 | Delete stock deduction from `workflowService.onInvoiceCreated` (keep unused) | FE | no | No |
| 1.3 | C-INV-1 | Single RPC transfer (out+in) + real cancel | DB+FE | yes | No |
| 1.4 | C-INV-3 | Receive-return as idempotent RPCs; cancel reverses | DB+FE | yes | No |
| 1.5 | H-PUR-1 | Receive remaining vs ordered; purchase edit ledger; mark-paid via payment row | DB+FE | yes | No |
| 1.6 | H-FIN-2 | `record_payment` RPC (payment + ledger + invoice) | DB | yes | No |
| 1.7 | H-FIN-3 | **REVIEW** then pick one AR/AP SOT; rebuild caches from it | DB | yes | **REVIEW** |
| 1.8 | H-SO-1 | Stop hard-delete of cancelled SO/DC/invoice | FE | no | **REVIEW** |
| 1.9 | Journal | **REVIEW:** post to ledger or label UI “memo only” | FE | maybe | **REVIEW** |

Gemstone piece status + metadata godown: only if Codex kernel did not already take it.

---

## Phase 2 — Critical security (can run parallel to Phase 1)

| Order | ID | Work | Mig? |
|-------|-----|------|------|
| 2.1 | C-SEC-1 | Public product **view** (no `purchase_price`, decide on stock) | yes |
| 2.2 | C-SEC-4 | Images only for published products | yes |
| 2.3 | H-SET-1 | Public settings: only `shopping_mode` / `website_open` | yes |
| 2.4 | C-SEC-3 | `is_erp_staff()` (or admin) inside **every** SECURITY DEFINER RPC | yes |
| 2.5 | C-SEC-2 | **REVIEW** website checkout: drop `sales_orders_self_insert` or wrap RPC with customer-safe create | yes |
| 2.6 | Staff DML | Prefer RPC-only for payments, expenses, journal, purchases (same pattern as stock) | yes |
| 2.7 | `user_profiles` | Only admin can UPDATE `role` | yes |
| 2.8 | Google token | Do not store OAuth in localStorage | FE |

---

## Phase 3 — Critical workflow / UX that loses work

| Order | ID | Work |
|-------|-----|------|
| 3.1 | H-AUTH-1 | Keep `isAuthLoading` until profile loaded; no default `staff` |
| 3.2 | H-AUTO-1 | **REVIEW** then call `fireAutomation('invoice_created')` from invoice success **or** drop the rule from UI |
| 3.3 | CRM load | Surface errors; don’t show empty as success |
| 3.4 | Inventory save | `useAsyncAction`; don’t wipe images until new rows commit |
| 3.5 | Transfer cancel | Remove fake dialog or implement reverse RPC |
| 3.6 | Dual calendar | One appointments UI |
| 3.7 | Dual documents | One of `crm_files` / `customer_documents` |

---

## Phase 4 — High (reliability)

- Website catalog stock: **REVIEW** hide stock vs show godown sum.
- Unique customer phone (soft).
- Payment numbers from a sequence.
- Courier optional: set DC delivered.
- Inquiry: rate-limit or captcha (**REVIEW**).
- Reports: one date field for product ranking.
- `update_status` automation: implement or remove from UI.
- `stock_low` / `payment_overdue`: cron or remove.

---

## Phase 5 — Medium / low

- React Router (deep links).
- Remove dead `DropShipments`, unused `Godowns.tsx`, unused services.
- Deduplicate overlapping SQL migrations in git history (hygiene).
- N+1 stock RPC → one `check_stock_for_so`.
- Company cache invalidation.
- Expense upload then DB in one flow.
- Sidebar poll backoff.

---

## Phase 6 — Cleanup / performance

- Indexes: `stock_movements(reference_id, reference_type)`, `ledger_entries(customer_id, created_at)`.
- Don’t load entire `godown_stock` on every Sales/Inventory open.
- Storage RLS in repo.
- CORS on admin functions not `*`.

---

## Prioritized lists (for Codex “what next”)

### 1. Critical data-integrity

1. Rate card column split (CRM vs SO) — silent wrong prices.  
2. Dead `onInvoiceCreated` stock deduct if anything still calls it.  
3. Transfer / return / receive remaining (after inventory kernel).  
4. Payment two-phase.  
5. AR/AP cache vs documents.  
6. Hard-delete cancelled sales docs.  
7. Journal pretending to be books.

### 2. Critical security

1. Anon product rows (cost + stock).  
2. Public product images.  
3. Public entire `settings`.  
4. Authenticated RPC execute without staff check (all remaining functions).  
5. Website SO insert bypass.  
6. Staff can change roles / write finance tables.

### 3. Critical workflow

1. Profile/role flash.  
2. Invoice automation never fires.  
3. Fake transfer cancel.  
4. CRM empty-on-error.  
5. Image gallery replace.

### 4. High-priority

Website stock display; purchase over-receive; mark-paid without payment; unique phones; payment numbering; courier vs DC status.

### 5. Medium / low

Reports date axes; dual CRM calendar; dual files; inquiry spam; Google localStorage; no router; dead pages.

### 6. Cleanup / performance

N+1, full table downloads, migration duplicates, unused services, indexes.

---

## Suggested Codex queue (HOR, post-kernel)

```
1. Website + RLS lockdown (C-SEC-1, C-SEC-4, H-SET-1, C-SEC-3 remaining RPCs)
2. Rate cards single column + getSmartRate
3. Kill invoice double-stock in workflowService
4. Auth profile gate
5. Payment RPC + AR/AP SOT review
6. Transfer + return + receive RPCs (if kernel didn’t)
7. Website SO insert REVIEW
8. Automation honesty (fire or remove)
9. Journal / expenses labeling
10. Dead code
```

**Do not** start with a full accounting rewrite. HOR does not have one.
