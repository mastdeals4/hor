# Project memory

## Product intent & audience

- Vite + React app ("HOR App") backed exclusively by the connected Supabase project `gtyxjbpbsvzdqfiamnvh`. Bolt Cloud Database is not used; no other Supabase project may be created. Repo: `mastdeals4/hor`, branch `main` (distinct from HOR Website frontend repo `mastdeals4/horweb` and the Prachi website repo — both off-limits).
- Content-managed platform for two public sites: "House of Remedies" and "Prachi Ful Fagar" (seeded in `content_sites`), plus business modules (ERP/finance/inventory/CRM/payments) that are off-limits to modification.
- Blog CMS (posts, revisions, slug redirects, per-site public read views, `blog-images` bucket) with AI BYOK: admin-configured providers (Groq recommended/free, Gemini, OpenAI, Claude, Mistral, OpenRouter). Company AI credentials now live in Supabase Vault, read only by server-side edge functions; no fallback to paid providers. Blog AI Polish (`polish_article`) returns suggestions only for editor approval — never auto-saves/publishes; per-user cooldown enforced.
- Central Website Settings feature: `website_public_settings` (admin-only writes, RLS on) + `public_website_settings` view (restricted anonymous read). Coexists with legacy `public.settings` (`shopping_mode`, `website_open`) — do not duplicate or replace.

## Brand personality & voice

- Not yet established; two distinct site brands exist in the database.

## Visual design & UX direction

- Sidebar blog visibility driven by holding any blog permission; Blog page renders with at least one access permission.
- Settings → AI Providers is where admins save company provider keys; save/test fails with a clear error until credentials exist.
- Responsive preview across desktop, tablet, mobile is an expected check for public/blog screens; SEO and AI-assist surface in the blog editor workflow.

## Decisions, constraints & rationale

- Blog permissions: solely explicit admin-granted per-user `blog_permissions` rows — never by role or default. Enforced in three layers: `has_blog_permission()` SQL, `AuthContext.tsx`, `BlogPermissionsTab.tsx`. Grant by real account identity; don't alter ERP roles to grant blog access. Example: Nikhil (ERP role `staff`) has View Blog Dashboard, Create Articles, Edit Own Articles, Manage SEO scoped to `prachi-ful-fagar` only; publish/delete/edit-all/restore-revisions/manage-permissions explicitly false.
- Migrations applied in order: office-staff helpers (`is_admin()`) → blog CMS → AI BYOK → blog permissions → hardening (blog triggers/helpers restricted from direct `anon` calls) → `20261217000004_create_website_public_settings.sql` (applied 16 Dec 2026; live history max was `20261216124914`, so no ordering conflict; the deployment tool prefixed its own timestamp, consistent with existing rows). All verified live with RLS enabled.
- Edge functions `ai-credentials` and `blog-ai-assist` deployed with the shared provider module (`supabase/functions/_shared/`); JWT verification intact, unauthenticated calls return 401. New deploys may need a file-touch marker for change detection; `config.toml` lists all five functions. Single AI-credentials system only — no second one.
- Production DB was reset once to an older state mid-project (blog/AI migrations vanished; ERP data intact) and migrations were re-applied. Treat DB state as unreliable until re-verified each session. Migration calls can time out silently — always verify table creation afterward.
- Never: reset the DB, drop/recreate tables, reapply applied migrations, touch accounting data/formulas/tax/payment logic, disable RLS, modify either public website or ERP modules, or rewrite migration history without approval. Never claim deployment/verification without checking the live project. Stop and report on conflicts/missing dependencies rather than forcing.
- BYOK/company keys never logged or echoed; credentials table closed to browsers, read only by server functions scoped to the signed-in user. Public sites read only their own published articles.

## Open questions & assumptions

- "Prachi Ful Fagar" may require multilingual content support — unconfirmed.
- Admin must save a Groq key in Settings → AI Providers (zero providers configured as of last session); AI features unverified end-to-end until then.
- Admin website-settings saving via UI needs a visual click-through; write policy verified in DB only.
- Nikhil's blog flow verified via DB/tests/typecheck/lint/build; a signed-in visual click-through (sidebar, create/edit with AI, absence of publish/delete controls) still needs manual confirmation.
- Admin role assignment for real users may still be pending; only helper functions confirmed in place.