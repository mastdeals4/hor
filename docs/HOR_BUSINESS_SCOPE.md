# HOR Business Scope

Date: 2026-08-24

HOR is a small-business ERP operated by 2–3 staff. Its job is to make product
sales, stock, simple finance, CRM/service work, and customer history reliable
with very few clicks. The external website remains a separate application and
is out of scope for this pass.

## Locked business rules

- Sales is exactly **SO → DC → Invoice**: SO does not deduct stock, DC is the
  physical stock event, and Invoice is financial-only.
- Purchasing remains **PO/purchase record → Stock Inward** for physical stock.
- Direct opening stock and adjustment remain available and distinct from
  purchasing.
- Physical stock remains `godown_stock.quantity`, dimensioned by product ×
  godown × variant; caches and movement history retain their existing roles.
- Customer pricing remains customer rate card → last customer/product rate →
  selling price.
- Gemstone piece identity remains in `product_units`.
- No reservations, batches, manufacturing, enterprise warehouse workflow,
  closed-ledger redesign, or native WhatsApp inbox is introduced.

## Scope classification

| Area | Classification | Scope decision |
|---|---|---|
| Inventory correctness and atomic stock events | KEEP / FIX | Highest priority; use the existing kernel and RPCs. |
| SO → DC → Invoice reliability | KEEP / FIX | Preserve the current sequence and statuses. |
| Purchase → Stock Inward | KEEP / FIX | Preserve partial/final receiving and remaining quantity. |
| Direct stock entry | KEEP / FIX | Keep available; prevent duplicate submissions and surface errors. |
| Customer outstanding and payments | KEEP / FIX | Improve reliability without changing accounting meaning. |
| Pending operational queues | KEEP / ADD | Use existing Dashboard/Sales/Purchase data; no new workflow. |
| Website-order visibility in HOR | KEEP / FIX | Preserve current integration; external website changes are deferred. |
| Inquiry → customer conversion and history | KEEP / SIMPLIFY | Reduce re-entry only where existing CRM fields support it. |
| Follow-ups, reminders, low-stock, overdue visibility | KEEP / FIX | Practical operational aids for a small team. |
| Enterprise accounting, reservations, batches, manufacturing, GST filing | NOT NEEDED | Outside HOR’s current business scope. |
| Native WhatsApp inbox and external website redesign | NOT NEEDED | Requires a separate product/integration decision. |

## P0 completion boundary

The current stabilization completes the safe P0 reliability work: stock kernel
and atomic operations, sales/purchase caller protection, direct-stock duplicate
guards, visible failures, customer-rate consistency, pending dispatch/payment
visibility, and preserved document history. Remaining yellow items are only
business decisions, external-system work, privileged testing, or historical
evidence—not speculative enterprise features.
