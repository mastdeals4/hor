# HOR — Next-Level Feature Roadmap

**Date:** 2026-08-24  
**Status:** Scope-aligned roadmap. Only safe small-business improvements are in scope.
**Baseline:** Existing HOR rules — Vastu / gemstone / B2B product ERP + shared website catalog. Physical stock moves at **DC / receive / transfer / return / adjustment**. Invoice is **financial**. SO does **not** reserve stock. Rate = customer rate card → last rate → selling price.

This is **not** a pharma ERP. Do not add GST returns, batch/expiry, or a full general ledger unless the business explicitly asks.

## Scope alignment

HOR is operated by 2–3 staff. Prioritize inventory correctness, SO → DC →
Invoice, PO → Stock Inward, direct stock, customer outstanding, pending queues,
CRM history, and clear follow-ups. Keep the UI short and searchable. Do not add
reservations, manufacturing, batches, enterprise accounting, native WhatsApp, or
website architecture changes.

| Improvement | Classification | Priority | Decision |
|---|---|---:|---|
| Stock kernel, atomic transfer/receive/return/payment paths | KEEP / FIX | P0 | Completed and preserved. |
| Direct stock and gemstone failure handling | KEEP / FIX | P0 | Completed with duplicate guard and compensating cleanup. |
| SO → DC → Invoice and cancellation safety | KEEP / FIX | P0 | Completed without changing sequence. |
| Purchase remaining quantity and visible save/payment failures | KEEP / FIX | P0 | Completed; payment-row redesign remains out of scope. |
| Dashboard dispatch, outstanding, overdue, low-stock queues | KEEP / FIX | P0 | Existing queues retained and corrected. |
| Inquiry/customer history and document reliability | KEEP / FIX | P0 | Existing CRM flows retained with surfaced errors. |
| External website order ingestion/contract changes | KEEP / PENDING | P0 | Requires external website source and integration decision. |
| Advanced reservation, partial DC, enterprise accounting, batch/expiry | NOT NEEDED | P1/P2 | Not part of the locked small-business scope. |
| Barcode, cycle counts, advanced valuation, bulk pricing tools | ADD | P1/P2 | Defer until daily P0 operations demonstrate need. |

The implementation boundary is intentionally small: finish safe reliability
fixes already supported by existing tables/RPCs, then stop rather than adding
speculative modules.

Stabilization (stock kernel, atomic receive/transfer/return/pay, rate-card column, auth profile gate) is treated as **done**. Remaining QA defects belong in a Codex hygiene pass, not as new product.

**Owner legend**

| Owner | Use when |
|-------|----------|
| **Codex** | ERP React + existing RPCs; integrity; wiring |
| **Bolt** | Dense UI, print layouts, mobile/tablet, visual polish |
| **Supabase** | RLS, cron, Edge Functions, storage, indexes |
| **Website** | External catalog/checkout (out of this repo — **do not start here**) |
| **Business decision** | Changes operator workflow or money/stock meaning |

Priority: **P0** operate professionally now · **P1** next-level this quarter · **P2** strong later · **P3** optional / future.

---

## 1. Sales (SO → DC → Invoice → Return)

**Already works well**

- Documented chain: SO (no stock) → DC (stock out) → Invoice (ledger only).
- Staff-gated create/cancel RPCs; print views for SO / DC / invoice.
- Convert-to-DC with pre-check; invoice from DC; customer rate applied on line add.
- B2B ship-to on SO; returns with approve → process.

**Missing**

- Stock **reservation** on confirmed SO (today anyone can oversell until DC).
- Partial DC / backorder (one DC per SO is the practical pattern).
- Proforma / quotation distinct from SO.
- GST-compliant tax breakup if they invoice B2B GST (fields exist piecemeal).
- Credit note document (return credits ledger; not a formal CN).
- Document deep links (SPA has no URLs).

**Current limitation**

- Staff must remember godown on every SO line or DC fails.
- Invoice cannot exist without DC even for service-only / already-delivered consults.

**Manual work**

- Chase which confirmed SOs still need DC; Dashboard helps but does not queue by customer/courier.
- Re-type or copy rates; last-rate helps but is not a quote PDF.

**Automation opportunity**

- “SO confirmed > N days, no DC” reminder.
- After DC, offer invoice with one click (partially exists as navigate+prefill).

**Reporting / visibility**

- No open-order / unbilled-DC ageing (SO without DC; DC without invoice).

**UI/UX**

- Sales Flow banner is good; list pages are dense tables. No kanban (Confirmed / To ship / To bill).

| Gap | P | Owner |
|-----|---|--------|
| Unbilled / undelivered queue on Dashboard + Sales | P0 | Codex + Bolt |
| Service/consult invoice without DC | P1 | **Business decision** then Codex |
| SO stock reservation | P1 | **Business decision** then Supabase+Codex |
| Partial DC / remaining qty | P1 | **Business decision** then Codex |
| Quote/proforma PDF | P2 | Bolt |
| Formal credit note | P2 | Business + Codex |
| Client-routable document URLs | P2 | Codex |

---

## 2. Purchase / Stock Inward

**Already works well**

- Bill save ≠ stock; receive = stock. Partial receive + remaining qty. Gem pieces on receive. Cancel purchase RPC. Admin-only purchase nav.

**Missing**

- Classic PO → accept → GRN as a **mounted** workflow (PO tables exist in history; UI is purchase-entry).
- Supplier payment document (mark-paid adjusts balance without a payment row).
- Landed cost (freight/duty into cost).
- Three-way match (PO vs bill vs received).

**Current limitation**

- Editing a saved bill does not rebuild ledger.
- Expected delivery is a date field, not a receiving plan.

**Manual work**

- Staff tracks “what is still coming” in WhatsApp; Dashboard has a small upcoming-delivery list.

**Automation**

- Reminder: expected delivery date passed, not Delivered.

**Reporting**

- No supplier OTIF / pending inward by SKU.

**UI/UX**

- Receive modal is powerful but heavy (gem weights). Needs a “simple receive” vs “gem receive” path.

| Gap | P | Owner |
|-----|---|--------|
| Supplier payment as real receipt (atomic) | P0 | Codex + Supabase |
| Pending inward / overdue GRN report | P0 | Codex |
| Purchase save/edit ledger integrity | P0 | Codex (hygiene, not new logic) |
| Landed cost | P2 | Business |
| Full PO module | P3 | Business — do not revive unless they ask |

---

## 3. Inventory / Godowns / Direct stock

**Already works well**

- `godown_stock` is physical SOT; kernel RPC; transfers atomic; godown stock screen; variants; low-stock on dashboard; bulk weight editor; bundles.

**Missing**

- Cycle count / physical audit worksheet (count vs system).
- Min/max and reorder suggestions (only low-stock alert).
- Stock reservation (see sales).
- Barcode / SKU scan on receive and DC.

**Current limitation**

- Direct adjustment is still per-line RPCs from Inventory.
- Product save is a long modal (catalog + stock + website + gems).

**Manual work**

- Opening stock and corrections typed by hand.
- Website availability is cache/`is_available`, not live godown.

**Automation**

- Low-stock WhatsApp to buyer (rule exists; **no scheduler**).

**Reporting**

- Valuation at purchase price; no aged stock / dead stock / slow movers.

**UI/UX**

- Split Products vs Godown Stock is correct; operators still hunt which godown holds a SKU (search exists locally, not global).

| Gap | P | Owner |
|-----|---|--------|
| Dead/slow stock + valuation by godown (Reports) | P1 | Codex |
| Reorder list from low-stock | P1 | Codex |
| Cycle count sheet (CSV in/out) | P2 | Codex + Bolt |
| Barcode scan | P2 | Bolt |
| Split “catalog edit” vs “stock edit” | P2 | Bolt |

---

## 4. Gemstones / product units

**Already works well**

- Piece identity (`product_units`), in_stock/sold, receive with weights, SO can mark pieces sold, godown stock shows piece counts.

**Missing**

- Certificate / origin / treatment fields as first-class (may live in notes).
- Scan/select pieces at **DC** (stock event) rather than only at SO.
- Piece history (which SO/DC/invoice).
- Photo per piece.

**Current limitation**

- Inventory add-piece is still two steps (row then qty) unless purchase receive RPC is used.
- Metadata godown vs quantity can diverge if operators edit piece godown.

**Manual work**

- Typing one weight per line on receive.
- Matching website “this stone” to ERP piece is not a flow.

**Automation**

- None until piece ↔ DC is one RPC.

**Reporting**

- No carat/weight inventory vs piece count P&L.

| Gap | P | Owner |
|-----|---|--------|
| Atomic piece+qty on Inventory add | P0 | Codex + Supabase |
| Piece selection at DC (align with stock event) | P1 | **Business decision** then Codex |
| Piece ledger (document trail) | P1 | Codex |
| Certificate fields | P2 | Business + Bolt |
| Website “this piece” | P3 | Website + Business |

---

## 5. Customer rate cards / pricing

**Already works well**

- One `rate` column; `getSmartRate` = card → last rate → selling price. CRM maintains cards. Last rate updated from documents.

**Missing**

- Validity dates / qty breaks / variant-level card (product-level today).
- Price list by customer **category** (B2B vs B2C).
- Approval when staff sells below card.
- Bulk import of cards.

**Current limitation**

- Silent fail on CRM save if RLS/error.
- Website self-read of cards is a **Website** contract; ERP cannot assume site shows the same number until verified.

**Manual work**

- Re-key cards per customer; no “copy card from customer A → B”.

**Automation**

- Flag invoice line ≠ card rate.

**Reporting**

- No “sold vs card vs list” margin leakage report.

| Gap | P | Owner |
|-----|---|--------|
| Copy rate card; bulk CSV | P1 | Codex + Bolt |
| Below-card warning on SO/invoice | P1 | Codex |
| Margin leakage report | P1 | Codex |
| Validity / slab / variant card | P2 | Business |
| Website price = ERP smart rate | P1 | **Website** + verify (do not change site in this stream) |

---

## 6. CRM / customers / inquiries

**Already works well**

- Full client file: notes, vastu plans, recommendations, appointments, rate cards, documents, convert-to-SO.
- Inquiry list from public inserts.
- Follow-up date on dashboard.

**Missing**

- Inquiry → customer **one-click convert** (today staff retypes).
- Pipeline stages that **write** data (UI-only conversion stages).
- Duplicate customer detection (phone/email).
- Task list / owner per follow-up.
- WhatsApp thread inside CRM (today staff leaves the app).

**Current limitation**

- Two appointment UIs (CRM tab vs Schedule page).
- Two document tables (`crm_files` vs `customer_documents`).
- Public inquiry insert = spam risk.

**Manual work**

- Copy inquiry into customer; copy recommendation into SO lines.

**Automation**

- New inquiry → reminder + WhatsApp deep link (rule-shaped; wire to insert).
- Follow-up date due → reminder (partially dashboard, not push).

**Reporting**

- No conversion funnel (inquiry → customer → SO → invoice).

**UI/UX**

- CRM is a large single page; tablet users will drown. Need a client workspace with tabs that survive refresh.

| Gap | P | Owner |
|-----|---|--------|
| Convert inquiry → customer | P0 | Codex |
| Deduplicate phone/email | P0 | Codex |
| Recommendation → SO lines | P1 | Codex |
| Funnel report | P1 | Codex |
| Unify calendar + documents | P1 | Bolt + Codex |
| Inquiry captcha / rate limit | P2 | Website + Supabase |
| Native WhatsApp inbox | P3 | Business (cost/API) |

---

## 7. Meetings / calendar

**Already works well**

- Appointments + travel plans; Calendar fires `appointment_scheduled`; Google Calendar optional; dashboard today’s appointments.

**Missing**

- Reminders **before** the meeting (T-24h / T-1h) — not only at create.
- Resource/conflict (two Vastu audits same slot).
- Video link field / Google Meet auto.
- Shared team calendar vs personal.

**Current limitation**

- Dual UIs and type enums.
- Google token handling is still a security/ops topic.

**Manual work**

- Staff WhatsApps the client separately after booking.

**Automation**

- T-24h WhatsApp/email from cron (needs real send or at least reminder row + wa.me).

| Gap | P | Owner |
|-----|---|--------|
| One calendar UI | P0 | Bolt |
| Pre-appointment reminder job | P1 | Supabase cron + Codex |
| Double-booking warning | P1 | Codex |
| Meet link | P2 | Bolt |

---

## 8. Documents / logs / activity history

**Already works well**

- Customer file uploads; expense receipts; product gallery; print PDF via browser.

**Missing**

- **Activity timeline** per customer / SO / invoice (who changed status, when).
- Stored PDF of invoice/DC (print-only today).
- Unified attachment model.
- e-sign / share link for invoice.

**Current limitation**

- No `audit_log` table in the app.
- Orphan risk on upload-then-insert (partially mitigated on CRM).

**Manual work**

- Email PDFs from print dialog; file in Drive.

**Automation**

- On invoice create, generate PDF to storage + reminder with link.

| Gap | P | Owner |
|-----|---|--------|
| Customer/document activity timeline | P1 | Codex + Supabase |
| Persist print PDF to storage | P1 | Codex + Bolt |
| One attachments model | P2 | Codex |
| Shareable invoice link | P2 | Business (auth) |

---

## 9. Courier / dispatch

**Already works well**

- Courier entries; prefill from DC; tracking fields; shipping rates; bulk weight for website slabs; B2B ship-to.

**Missing**

- DC status **delivered** when courier marked delivered.
- Tracking scrape / webhook (Delhivery, etc.).
- Packing list / label print sized for thermal printers.
- Multi-parcel per DC.

**Current limitation**

- Dispatch is a log, not the stock event (correct). Easy to mark SO dispatched without DC if the wrong table/status is used — keep DC as source of truth.
- Dashboard “pending dispatch” vs Courier screen can disagree.

**Manual work**

- Copy AWB into courier; paste tracking into WhatsApp.

**Automation**

- On DC create, create courier draft; on AWB, WhatsApp tracking template.

| Gap | P | Owner |
|-----|---|--------|
| Courier delivered → DC delivered | P0 | Codex (**small rule — confirm with business**) |
| Prefill courier from every DC; hide SO-dispatch without DC | P0 | Codex |
| Packing/label print | P1 | Bolt |
| Carrier webhook | P2 | Supabase + Business |
| Auto WhatsApp tracking | P1 | Codex (wa.me) / P3 (WhatsApp API) |

---

## 10. Payments / expenses / finance

**Already works well**

- Invoice payment atomic RPC; customer/supplier ledger screens; expenses with photos; journal memos; AR on dashboard.

**Missing** (HOR-shaped, not SAP)

- Supplier payments as first-class receipts.
- Bank/UPI import / reconciliation.
- Recurring expenses (rent).
- Multi-entity P&L by `company_id` (companies exist for print).
- Journal posting to `ledger_entries` **or** an honest “memo only” label.

**Current limitation**

- Parallel caches (`customers.balance` vs documents) — pick SOT and display it everywhere.
- P&L = invoiced revenue − purchase bills − expenses; unpaid invoices still count as revenue (accrual-ish, not cash).

**Manual work**

- Tally/Excel for GST and bank.
- Mark purchase paid by memory.

**Automation**

- Overdue invoice reminder (rule exists; no cron).
- Daily collection digest.

**Reporting**

- Cash vs accrual toggle missing; no tax report.

| Gap | P | Owner |
|-----|---|--------|
| Label P&L “invoiced revenue” vs cash collected | P0 | Bolt (copy) + Codex if two views |
| Supplier payment RPC | P0 | Codex + Supabase |
| Overdue reminder cron | P0 | Supabase + Codex |
| Recurring expense | P2 | Codex |
| Bank recon | P3 | Business |
| GST returns | P3 | Business — do not build unless asked |
| Journal → ledger | P2 | **Business decision** |

---

## 11. Reports / dashboards

**Already works well**

- Dashboard: follow-ups, appointments, AR, low stock, recent invoices, pending SO/DC counts.
- Reports: sales, P&L, stock valuation (godown), buy vs sell, AR aging, payables; CSV export; date range bar.

**Missing**

- Sales pipeline / unbilled DC / pending inward (operational).
- Gemstone weight vs qty; rate-card leakage; inquiry funnel.
- Saved report packs (weekly email).
- Company/godown filters on every report.

**Current limitation**

- SPA date range is global; easy to misread a report as “all time”.
- Top products by name string, not SKU (variants collapse badly).

**Manual work**

- Excel for anything the six tabs don’t cover.

**UI/UX**

- Tabs + tables; no charts beyond simple bars; not print-friendly as a pack.

| Gap | P | Owner |
|-----|---|--------|
| Ops pack: undelivered SO, unbilled DC, overdue GRN, overdue AR | P0 | Codex + Bolt |
| Variant/SKU in sales mix | P1 | Codex |
| Weekly PDF/email pack | P2 | Supabase + Codex |
| Cash vs invoice P&L | P1 | Business then Codex |

---

## 12. Automation / reminders / notifications

**Already works well**

- Rules UI; `wa.me` / `mailto`; reminder rows; sidebar unread; payment and calendar can fire; duplicate-submit guards on many saves.

**Missing**

- **Actual send** (WhatsApp Cloud / email provider).
- Cron for `stock_low`, `payment_overdue`.
- `invoice_created` on the **live invoice RPC path**.
- `update_status` that actually updates a document (today a no-op).
- In-app notification center beyond reminders table.

**Current limitation**

- Operators think rules “send WhatsApp”; they open a link, if someone clicks.

**Manual work**

- Click every WhatsApp link; watch Dashboard for follow-ups.

| Gap | P | Owner |
|-----|---|--------|
| Fire invoice_created from live create **or** remove the trigger from UI | P0 | Codex |
| Remove or implement `update_status` | P0 | Codex |
| pg_cron / Edge: overdue + low stock + follow-up + T-24h appointment | P1 | Supabase + Codex |
| Honest UI: “Opens WhatsApp” vs “Sends” | P0 | Bolt |
| WhatsApp/email provider | P2 | **Business decision** + Supabase |

---

## 13. Users / roles / approvals

**Already works well**

- Roles: admin / accountant / staff; UI gates (purchase/settings/automation admin; finance accountant+admin).
- `is_erp_staff()` on stock and document RPCs; website users without profile stay out of ERP tables.
- Admin create user / set password functions.

**Missing**

- Approvals: discount below card, stock adjustment, purchase mark-paid, return process.
- Maker-checker for cancel DC/invoice.
- Per-godown or per-company access.
- Session device list / force logout.

**Current limitation**

- RLS is mostly “any staff”. Accountant vs staff is **frontend**.
- Role update from Users tab is a direct table write.

**Manual work**

- Owner reviews discounts on WhatsApp.

| Gap | P | Owner |
|-----|---|--------|
| RLS: only admin updates `user_profiles.role` | P0 | Supabase |
| Staff cannot see `purchase_price` if that is the rule | P1 | **Business** then Codex+RLS |
| Discount/adjustment approval | P1 | Business + Codex |
| Godown-scoped users | P3 | Business |

---

## 14. Search / filters / exports

**Already works well**

- Per-page search; date range bar; CSV on major lists; print.

**Missing**

- **Global search** (customer, SO, invoice, product, inquiry).
- Saved filters; column picker.
- Excel (xlsx) / GST-ready export.
- Document number search from sidebar.

**Current limitation**

- No React Router — cannot share “open invoice INV-…”.
- Refresh always returns to Dashboard.

**UI/UX**

- Keyboard: no `Cmd+K`.

| Gap | P | Owner |
|-----|---|--------|
| Deep links for SO/DC/Invoice/Customer | P0 | Codex |
| Command palette search | P1 | Bolt + Codex |
| xlsx export for reports | P2 | Codex |

---

## 15. Audit trail / security

**Already works well**

- `stock_movements` as qty audit; document cancel RPCs; staff RPC gates; website catalog views intended to hide cost.
- Auth profile load before shell.

**Missing**

- Immutable activity log (user, action, entity, before/after).
- Storage RLS documented in-repo.
- 2FA for admin.
- IP / device alerts.

**Current limitation**

- Hard-delete of cancelled sales docs (if still present) destroys audit.
- Google token storage; CORS `*` on admin functions; `user_metadata` vs `user_profiles`.

| Gap | P | Owner |
|-----|---|--------|
| Never hard-delete financial/stock documents | P0 | Codex |
| `activity_log` for status/price/stock-adjust | P1 | Supabase + Codex |
| Admin 2FA | P2 | Supabase |
| Storage policy review | P1 | Supabase |

---

## 16. Performance

**Already works well**

- Vite SPA; parallel dashboard queries; some `head: true` counts.

**Missing**

- Route-level code split (single ~1 MB JS).
- Server aggregates for reports (client loads invoices then groups).
- Stock check as one RPC not N godown reads.

**Current limitation**

- Full `godown_stock` download on sales/inventory.
- Sidebar 60s poll of invoices + reminders.

| Gap | P | Owner |
|-----|---|--------|
| `check_stock_for_so` single RPC | P1 | Supabase + Codex |
| Report SQL views | P1 | Supabase |
| Manual chunks / lazy pages | P2 | Codex |
| Poll backoff | P2 | Codex |

---

## 17. Mobile / tablet usability

**Already works well**

- Some bottom-sheet modals; horizontal scroll on tables; login works on small screens.

**Missing**

- Collapsible/off-canvas nav on phone (sidebar is desktop ERP).
- Touch-first receive / DC packing.
- Field mode: today’s appointments + one-tap WhatsApp + directions.

**Current limitation**

- Primary use is desktop; phone is “emergency view”, not warehouse floor.

| Gap | P | Owner |
|-----|---|--------|
| Responsive shell (drawer nav, stacked KPIs) | P0 | Bolt |
| Packing/receive tablet layout | P1 | Bolt |
| Field calendar + client card | P1 | Bolt |

---

## 18. Website integration dependencies

**Already works well (ERP side)**

- `show_on_website` lockstep with web meta publish.
- Settings: `shopping_mode`, `website_open`.
- Bundles, shipping weights, public inquiry insert, optional B2C SO insert.
- Catalog views / tighter public reads were added in security migrations — **website must consume views**, not raw `products` cost columns.

**Missing / blocked**

- Runtime verification of the **external** site (not in this repo).
- Availability: site may still use product cache, not godown.
- Checkout may insert SO **without** `create_sales_order` (godown/numbering) — **do not remove without Website + Business**.
- Inquiry table name must match site (`inquiry_leads` vs ERP screen).

**Manual work**

- Staff republishes products; checks site in another tab.
- Website orders may need ERP cleanup (godown, rates).

**Do not implement in the website in this stream.** ERP can: inbox for website SOs, publish checklist, inquiry convert.

| Gap | P | Owner |
|-----|---|--------|
| ERP “Website orders” queue (draft/pending self-insert SOs) | P0 | Codex |
| Confirm inquiry table vs site | P0 | Codex (ERP read) + Website |
| Site reads `website_products` not cost/stock columns | P0 | **Website** |
| Availability = godown or honest “enquire” | P1 | **Business** + Website |
| Checkout via RPC vs direct insert | P1 | **Business** + Website |
| Piece/variant sync to PDP | P2 | Website |

---

## Cross-cutting: leftover hygiene (not new product)

Do these before big features so “next-level” is not built on holes.

| Item | P | Owner |
|------|---|--------|
| Reports/ledger/courier/inquiry query names vs live HOR | P0 | Codex |
| DC line-edit without stock RPC | P0 | Codex |
| Transfer cancel no-op | P0 | Codex |
| Return cancel after process | P0 | Codex |
| Inventory double-submit | P1 | Codex |

---

## A. MUST HAVE (P0)

1. Operational queues: SO to ship, DC to bill, GRN overdue, AR overdue — Dashboard + one report.  
2. Deep links to customer / SO / DC / invoice.  
3. Inquiry → customer convert; phone duplicate warning.  
4. Website-order inbox in ERP (do not change checkout yet).  
5. Invoice automation honesty (fire or remove); WhatsApp labelled as link.  
6. Overdue AR reminder job (reminder row + wa.me).  
7. Supplier payment as a real document.  
8. Courier delivered ↔ DC delivered (after business nod).  
9. Mobile/tablet shell so staff can use CRM and packing on iPad.  
10. One calendar.  
11. Hygiene: no fake cancel, no stock-bypass DC edit, reports on HOR tables.  
12. Website team: catalog views + inquiry table contract (ERP only fixes ERP reads).

## B. SHOULD HAVE (P1)

- Below-card price warning; copy/bulk rate cards; margin leakage report.  
- Recommendation → SO; sales mix by SKU/variant.  
- Piece trail + atomic Inventory piece add; optional piece-at-DC.  
- Pre-appointment reminders; double-booking warn.  
- Activity timeline; stored PDFs.  
- Packing labels; tracking WhatsApp template.  
- Reorder / slow-stock; cash vs invoiced P&L copy.  
- Cron: low stock, follow-ups.  
- Staff vs accountant **RLS** for cost if required.  
- Stock-check RPC; report views.  
- Field calendar UX.  
- **Business:** reservation, partial DC, service invoice without DC, website availability rule.

## C. NICE TO HAVE (P2)

- Quote PDF; credit note; cycle count CSV; barcode.  
- Rate validity/slabs; captcha on inquiries.  
- Meet links; unified attachments; shareable invoice.  
- Carrier webhook; recurring expenses; weekly email pack; xlsx.  
- WhatsApp/email **provider**; 2FA; code splitting.  
- Certificate fields; landed cost.

## D. AUTOMATION OPPORTUNITIES

| Trigger | Action (start with reminder + wa.me; provider later) |
|---------|-----------------------------------------------------|
| Inquiry insert | Notify staff |
| Follow-up date = today | Reminder |
| SO confirmed, no DC in N days | Reminder |
| DC created | Courier draft + “ready to bill” |
| Invoice created | WhatsApp invoice text (after fire is wired) |
| Invoice overdue | Customer chase |
| Payment received | Thank-you (already partially wired) |
| Low stock | Buyer reminder |
| Appointment T-24h | Client reminder |
| Courier AWB | Tracking message |
| Expected delivery slipped | Purchase chase |

Do **not** auto-change document status until `update_status` is specified by business.

## E. UI/UX IMPROVEMENTS

- Drawer nav + stacked KPIs (mobile).  
- Sales/purchase **kanban** or work queues, not only tables.  
- `Cmd+K` search.  
- Split product catalog vs stock.  
- Simple vs gem receive.  
- Print pack: invoice + packing slip + label.  
- Honest Journal and P&L labels.  
- CRM as workspace with durable tabs.  
- Empty/error states already improved; keep using `useAsyncAction` everywhere.

## F. FUTURE / OPTIONAL (P3)

- Full PO module; native WhatsApp inbox; bank recon; GST filing; godown-scoped users; website piece PDP; barcode hardware; maker-checker everywhere; custom accounting periods.

---

## Suggested sequence (still no implementation)

```
Wave 0  Codex hygiene (queries, cancel, DC edit, invoice automation honesty)
Wave 1  Ops queues + deep links + inquiry convert + website-order inbox
Wave 2  Bolt: mobile shell, one calendar, packing print
Wave 3  Supabase cron reminders (overdue, follow-up, low stock, T-24h)
Wave 4  Pricing leakage + supplier payments + piece trail
Wave 5  Business picks: reservation / partial DC / service invoice / WhatsApp API / website checkout RPC
```

**Website work is a parallel owner.** ERP should not block on it except contracts (views, inquiry table, checkout policy).

---

## Honest product verdict

HOR is already a **specialized operator ERP**: gem pieces, vastu CRM, SO→DC→Invoice, godown stock, rate cards, and a shared catalog. That is stronger than a generic starter.

It is **not** yet next-level as a **business system** because:

- Staff still run dispatch, billing, follow-up, and WhatsApp **from memory and the phone**.  
- Automation does not send and often does not fire.  
- There is no global search, no document URLs, no activity log, no warehouse/tablet flow.  
- Website and ERP can disagree on orders, inquiries, and availability.

Next-level means **queues, links, reminders, and honest messaging** on the **current** rules — not a new ERP.
