# HOR — Module Health Scorecard

**Date:** 2026-08-23  
**Scoring:** GREEN = stable for daily use · YELLOW = needs attention · RED = integrity / workflow / security risk  
**Independence:** Inventory kernel is in a parallel Codex pass. Score **Inventory** as RED until that pass is verified in production — not because this audit should redo it.

| Module | Score | Why | Blocking issues |
|--------|-------|-----|-----------------|
| Products (master) | **YELLOW** | CRUD works; images wipe-then-insert; website flags exist | Gallery atomicity; cost leaked to anon |
| Variants | **YELLOW** | Used in SO/DC/Inventory; cache historically lagged | Align with Codex variant cache |
| Gemstone pieces | **RED** | Two-step unit+stock; DC doesn’t flip piece status; metadata can move godown without qty | C-INV gemstone (inventory pass) |
| Product images | **RED** | Public `USING (true)` | C-SEC-4 |
| Pricing (list) | **YELLOW** | `selling_price` on product | |
| Customer rates / rate cards | **RED** | CRM `custom_rate` vs service `rate`; last-rate third path | C-PRC-1 |
| Website publish / catalog | **RED** | Full product columns public; settings public; SO self-insert | C-SEC-1/2, H-SET-1 |
| Categories / web meta | **YELLOW** | `product_web_meta` synced from Inventory | Images not gated by publish |
| **godown_stock / movements** | **RED** | Kernel in flight; client still posts multi-call | Codex pass + C-INV-1 |
| Opening / adjust | **YELLOW** | Goes through `processStockMovement` | Per-line RPC; no idempotency |
| Transfers | **RED** | Sequential out/in; cancel fake | C-INV-1 |
| PO receive / inward | **RED** | Client-only; over-receive | H-PUR-1 |
| SO → DC → Invoice | **YELLOW** | RPC core is the best part of HOR | Null godown / trigger; dead invoice path |
| Sales returns | **RED** | Non-atomic process; cancel ≠ reverse | C-INV-3 |
| Stock reports / dashboard | **YELLOW** | Mixed cache vs godown | After kernel, unify readers |
| Customers | **YELLOW** | CRM file is large but used daily | No unique phone; silent load fail |
| Sales orders | **YELLOW** | RPC create; UI hard-delete after cancel | H-SO-1; website bypass |
| Delivery challans | **YELLOW** | Stock on create; cancel RPC exists | Godown completeness |
| Invoices | **YELLOW** | Idempotent RPC + ledger | Dead `onInvoiceCreated`; no invoice automation |
| Courier / dispatch | **YELLOW** | Labels only; dispatchService unused | Doesn’t close DC |
| Inquiries | **YELLOW** | List + public insert | Spam; no convert-to-customer |
| CRM notes / plans | **YELLOW** | Direct table writes | Dual calendar |
| Appointments / calendar | **YELLOW** | Two UIs same tables | Token in localStorage |
| Follow-ups | **YELLOW** | `next_followup_date` on dashboard | No overdue job |
| CRM files / customer documents | **YELLOW** | Dual tables; upload-then-insert | Orphans |
| Storage | **YELLOW** | Multiple buckets; public URLs | Policy not fully in repo |
| Suppliers | **YELLOW** | CRUD + balance cache | Balance vs outstanding |
| Purchase entries | **RED** | Ledger on save, stock on receive, edit doesn’t reverse | H-PUR-1 |
| Supplier rates | **YELLOW** | Last purchase rate on receive | |
| Payments / receipts | **YELLOW** | Works via `recordPayment` | Two-phase; random numbers |
| Expenses | **YELLOW** | Isolated table | No ledger; orphan uploads |
| Journal | **RED** | Does not post `ledger_entries`; not in P&L | Operators may think it does |
| Customer / supplier balances | **RED** | Parallel caches vs documents | H-FIN-3 |
| Bank / recon | **GREEN** | Feature **does not exist** — N/A, not broken | Do not invent |
| Auth / session | **YELLOW** | Retry on session; profile race remains | H-AUTH-1 |
| Roles (UI) | **YELLOW** | Purchase/finance gated in App | Staff default |
| RLS / RPC | **RED** | Staff-wide DML; website grants; product leak | C-SEC-* |
| Reports | **YELLOW** | Useful but mixed dates/sources | M-6 |
| Dashboards | **YELLOW** | Operational | Stock mix |
| Automation / reminders | **YELLOW** | Payment + calendar only | H-AUTO-1; no-op actions |
| WhatsApp / email | **YELLOW** | Links only, not send | Don’t treat as messaging |
| SPA / UX | **YELLOW** | No router; some dead pages; mixed loading | |

## Counts

| Score | Modules (approx) |
|-------|------------------|
| GREEN | 1 (bank/recon = absent) |
| YELLOW | Majority of daily screens |
| RED | Inventory kernel, transfers, returns, receive, rate cards, website RLS, journal vs ledger, balances, images public |

## What is relatively solid

- `create_invoice` idempotency + unique active invoice per DC (migrations)
- `documentFlowService` as the **intended** sales path
- `is_erp_staff()` excluding website-only users from ERP table policies
- Admin-only purchase nav
- Unique document numbers (later migrations)

## What is unsafe

Anything that **moves money or stock from the browser in multiple round-trips**, plus **anon catalog RLS**, plus **RPC execute for all authenticated**.
