# HOR ERP Business Logic Preservation Matrix

| Workflow | Existing behavior | Must remain? | Current problem | Technical fix | Business behavior changed? |
|---|---|---:|---|---|---:|
| Product | CRUD in Inventory; guarded delete | Yes | cache/read divergence | standardize reads; preserve fields | No |
| Variant | Child variants; per-variant godown stock | Yes | wrong/null variant paths | variant-safe RPC/cache | No |
| Website product | `product_web_meta.product_id` linkage | Yes | public stock cache exposure | preserve catalog contract; lock ERP writes | No |
| Website publishing | `show_on_website` + web meta publish flags | Yes | none proven | retain RLS/fields | No |
| PO | PO schema/RPC exists; mounted flow is purchase entries | Yes | receive hardening needed | document actual flow; no new policy | No |
| PO acceptance | No stock mutation in observed code | Yes | semantics not mounted | preserve RPC behavior | No |
| Stock Inward | selected godown, partial receive, purchase movement | Yes | over-receive/retry/partial transaction | atomic/idempotent receive path | No |
| Purchase Entry | bill + supplier accounting before physical receive | Yes | edit/cancel edge cases | preserve timing; harden atomicity | No |
| Direct Stock Entry | signed adjustment via stock RPC | Yes | table bypass/RPC retry | authorized RPC + idempotency | No |
| Opening Stock | adjustment movement with manual reference | Yes | audit/reference weakness | preserve movement type | No |
| Stock Adjustment | signed delta, no reservation | Yes | concurrent edits | authoritative RPC | No |
| Godown Transfer | A→B, total stock constant | Yes | two calls, cancel no-op | one atomic transfer RPC | No |
| SO | create/confirm without stock deduction | Yes | mixed cache preflight | godown/variant reads | No |
| DC | physical deduction at selected godown | Yes | null godown skip, retries | fail missing godown; atomic/idempotent | No |
| Invoice | financial only after DC | Yes | legacy dead stock path | quarantine path | No |
| DC cancellation | exact stock reversal once | Yes | legacy duplicate risk | idempotent guarded reversal | No |
| Invoice cancellation | accounting reversal only | Yes | risk of accidental stock restore | keep finance-only RPC | No |
| Sales Return | pending→approved→processed→cancelled | Yes | duplicate process/wrong variant/godown | guarded process RPC | No |
| Gemstone pieces | piece rows plus godown quantity | Yes | two client writes, location drift | atomic piece RPCs | No |
| Dispatch | status/tracking only | Yes | naming confusion | quarantine stock behavior | No |
| Payments | invoice balance + customer ledger | Yes | multi-step retry risk | idempotency/atomicity where safe | No |
| Ledger | accounting entries and balances | Yes | duplicate legacy helper | no timing change | No |
| Customer balances | cached finance balance | Yes | reconciliation needed | audit only | No |
| Supplier balances | cached AP balance | Yes | receive/cancel edge cases | audit only | No |

No proposed stabilization change has `Business behavior changed = YES`. Any requirement to alter accounting timing, reservation, batches, transfer cancellation policy, or public catalog contract is explicitly deferred for review.

