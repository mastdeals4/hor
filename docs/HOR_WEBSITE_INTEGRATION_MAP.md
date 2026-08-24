# HOR External Website Integration Map

Date: 2026-08-23  
Scope: read-only repository/migration/document inspection. The external website source is not present in this HOR repository, and no connected GitHub/website source was available. Therefore live frontend consumption is not independently verified.

## Catalog and visibility

| Website | Supabase/HOR object | Fields consumed | Purpose | Public/private | Current dependency | Proposed replacement | Verified? |
|---|---|---|---|---|---|---|---:|
| External catalog/list/detail | `products` | `id`, `name`, `sku`, `category`, `unit`, `selling_price`, `image_url`, `description`, `short_description`, optional `specs`/`tags`, `show_on_website`; audit also confirms current public rows include all columns, including `purchase_price` and `stock_quantity` | Product identity, display, pricing, catalog listing/detail, fallback image | Public anon/authenticated under `products_public_read` | YES — documented in `WEBSITE_UPDATES_NEEDED.md` and `20260502000004_website_rls_policies.sql`; external runtime not inspected | `website_products`, but only after external website migration and verification | NO (contract documented, runtime source unavailable) |
| External variant picker/detail | `product_variants` | `id`, `product_id`, `name`, `sku`, `selling_price`, `is_active`; current policy also exposes `stock_quantity` | Variant identity, pricing, availability | Public anon/authenticated under `product_variants_public_read` | YES — migration policy/documented website dependency | `website_product_variants` with non-sensitive `is_available`, after website migration | NO |
| Product publication | `products.show_on_website` + `product_web_meta.is_published` | `show_on_website`; web metadata publish flag | Hide/unpublish catalog products while retaining ERP rows | Public filtering / public web metadata | YES — Inventory writes both flags in lockstep; handoff requires website filter | Keep existing fields and behavior; safe view can enforce active/show flag | YES for ERP-side linkage; NO for external runtime |
| Website metadata/slugs | `product_web_meta` | `product_id`, `slug`, `tagline`, `vastu_direction`, `vastu_benefit`, `placement_note`, `where_to_use`, `expected_results`, `is_published` | SEO, slug routes, Vastu content, publishing | Public only when `is_published=true` | YES — explicit policy and handoff query | Preserve table; do not rename or replace | YES (migration/policy) |
| Product images | `product_images` + storage URLs | `product_id`, `url`, `alt_text`, `sort_order`, `is_primary`, `created_at` | Gallery/detail/card images; fallback `products.image_url` | Public policy currently permits all image rows, including unpublished parents | YES — explicit handoff and policy | Gate by existing active/show publication rule only after website dependency verification | YES for schema; NO for external runtime |
| Public availability | `products.stock_quantity` (documented current behavior) and possibly `product_variants.stock_quantity` | Cached numeric stock fields | Existing website availability representation, if rendered | Public today; contains internal quantity | YES — audit states website may read product cache; exact UI use unverified | Non-sensitive `is_available` representation is only a proposal, not yet a verified contract | NO |
| Website categories | `products.category`, `product_sub_category`, product/web metadata | Category/subcategory values and product IDs | Listing/search/filter taxonomy | Public via catalog | YES — fields/migrations exist; external query not available | Preserve field names and values | NO |

## Website settings and customer flows

| Website | Supabase/HOR object | Fields consumed | Purpose | Public/private | Current dependency | Proposed replacement | Verified? |
|---|---|---|---|---|---|---|---:|
| Site switch/cart switch | `settings` | `key`, `value`; keys `website_open`, `shopping_mode` | Maintenance mode and checkout enablement | Public `settings_public_read` currently exposes entire table | YES — explicit handoff and seed migration | `website_settings` with only the two keys, pending website migration | YES for keys; NO for external runtime |
| Customer signup | Supabase Auth + signup trigger metadata | `signup_source='website'`, email/name/phone/city metadata | Create website customer without `user_profiles` ERP row | Public customer auth flow | YES — handoff and `handle_new_user`/customer trigger migrations | Preserve exact metadata contract | YES (documented/migrations); NO runtime |
| Customer self-profile | `customers` | email/name/phone/address/category/B2C fields | Website account/profile | Authenticated self-scoped | YES — `customers_self_read/update/insert` policies | Preserve policies and field names | NO |
| Customer pricing | `customer_rate_cards`, `customer_product_last_rates` | Customer/product IDs, `rate`/`last_rate`, active state | B2B/customer-specific display pricing | Authenticated self-read; ERP writes | YES — handoff, policy, and ERP service | Preserve `customer_rate_cards.rate`; no public catalog exposure | NO |
| Inquiry form | `inquiry_leads` | name, phone, email, product_id/product_name, message, source, status | Public inquiry submission | Public insert; ERP read | YES — explicit policy and handoff | Preserve public insert and status values | YES for schema/policy; NO runtime |
| Website checkout | `sales_orders` + `sales_order_items` direct insert policies | Customer ID, status (`draft`/`pending`), order/customer fields; item product/variant/quantity/price fields | Optional website order creation when shopping mode is on | Authenticated customer insert | YES — `sales_orders_self_insert` and `sales_order_items_self_insert`; audit explicitly identifies direct insert bypass of `create_sales_order` | **Do not remove or replace without approval** | YES for policy/documentation; NO runtime |
| Customer order history | `sales_orders`, `sales_order_items`, `invoices`, `delivery_challans` | Customer-scoped document/item fields | My Account order/invoice/DC views | Authenticated self-read | YES — explicit self-read policies and handoff | Preserve table/RPC names | NO |

## RPC/API contract

| Website | Supabase/HOR object | Fields consumed | Purpose | Public/private | Current dependency | Proposed replacement | Verified? |
|---|---|---|---|---|---|---|---:|
| Website auth | Supabase Auth | signup metadata and JWT email | Signup/login/session | Public/authenticated | YES in handoff | Preserve | NO runtime |
| Website checkout | No confirmed RPC; direct table inserts documented | See checkout row above | Create draft/pending SO and items | Authenticated customer | YES — direct insert policies; `create_sales_order` is ERP RPC in HOR | Do not force RPC without business review | YES from repo audit; NO external runtime |
| ERP document flow | `create_sales_order`, `create_delivery_challan`, `create_invoice`, cancellation RPCs | JSON payloads/document IDs | ERP-only SO→DC→Invoice | Private ERP | YES for ERP frontend; no evidence external site calls these | Preserve names/signatures | YES for ERP source; NO external runtime |

## Uncertainty and required next step

The external website repository/source, deployment configuration, and runtime network/API traces are unavailable. The map therefore distinguishes documented dependencies from runtime verification. In particular, exact usage of `products.stock_quantity`, nested product/variant queries, public settings reads, image policy behavior, and customer pricing display is **UNKNOWN**.

The staged `website_products`, `website_product_variants`, and `website_settings` objects are **not confirmed integration contracts**. They must not replace or invalidate existing table/policy access until the website owner provides the website source or confirms a migration and completes the catalog/checkout verification checklist.

`BUSINESS RULE CHANGE — REQUIRES REVIEW`: removing `sales_orders_self_insert` or changing checkout from direct inserts to `create_sales_order` remains explicitly deferred.

