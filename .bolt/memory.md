# Project memory

## Product intent & audience

- Vite + React app ("HOR App") backed exclusively by the connected Supabase project `gtyxjbpbsvzdqfiamnvh`. Bolt Cloud Database is not used anywhere; no other Supabase project may be created.
- Content-managed platform for two public sites: "House of Remedies" and "Prachi Ful Fagar" (seeded in `content_sites`), plus business modules (ERP/finance/inventory/CRM/payments) that are off-limits to modification.
- Includes a blog CMS (posts, revisions, slug redirects, per-site public read views, `blog-images` storage bucket) and an AI BYOK feature: admin-configured providers (Groq recommended/free, Gemini, OpenAI, Claude, Mistral, OpenRouter) plus per-user API keys stored encrypted, readable only by server-side edge functions. No automatic fallback to paid providers.

## Brand personality & voice

- Not yet established; two distinct site brands exist in the database.

## Visual design & UX direction

- Blog visibility in the Sidebar is driven by holding any blog permission; the Blog page renders if the user holds at least one access permission.
- Settings → AI Providers is where users configure personal API keys; keys save/test from there once the encryption secret exists.
- Responsive preview across desktop, tablet, and mobile is an expected check for public/blog screens.
- SEO and AI-assist features surface in the blog editor workflow.

## Decisions, constraints & rationale

- Blog permission architecture (fixed via a dedicated migration, applied and verified live): access is controlled solely by explicit admin-granted per-user `blog_permissions` rows — never by role, never by default. Any non-admin with an explicit grant qualifies. Admins retain full control. Enforced consistently in three layers: `has_blog_permission()` SQL function, `AuthContext.tsx`, and `BlogPermissionsTab.tsx`.
- Example of correct grant scoping: Nikhil (nikhil@prachifulagar.app, ERP role `staff`, unchanged) has only View Blog Dashboard, Create Articles, Edit Own Articles, Manage SEO — scoped to site `prachi-ful-fagar`; publish/unpublish, delete, edit-all, restore-revisions, and manage-permissions explicitly false. His shared-AI permission preserved. Grant users by their real account identity; don't change ERP roles to enable Blog access.
- Migrations applied in timestamp order: office-staff helpers (`is_admin()`) → `20261216000000_create_blog_cms.sql` → `20261216000001_create_ai_providers_byok.sql` → blog permission architecture migration. All verified live with RLS enabled on all new tables.
- The Supabase database was found reset to an August state mid-project (blog/AI tables and helper migrations vanished; ERP data intact). Migrations were re-applied and verified. Treat DB state as unreliable until re-verified each session.
- Hardening migration added: blog trigger functions and permission helpers restricted from direct `anon`/external calls.
- Edge functions `ai-credentials` and `blog-ai-assist` are deployed and active, shared provider module bundled. New function deploys may need a file-touch marker to trigger change detection; a `config.toml` was created listing all five functions.
- `AI_CREDENTIALS_ENCRYPTION_KEY` must exist in Supabase Edge Function Secrets (via Bolt Secrets UI or dashboard). **User must add it**; key saving fails with a clear error until then.
- BYOK keys never logged or echoed; credentials table fully closed to browsers, only server functions read it, scoped to the signed-in user. Public sites can only read their own published articles.
- Do not modify either public website, ERP/finance/inventory/CRM/payment workflows, or disable RLS. Never claim deployment/verification without checking the live Supabase project.
- Migration calls can time out silently — always verify table creation afterwards rather than trusting the response.

## Open questions & assumptions

- "Prachi Ful Fagar" (Gujarati name) may require multilingual content support — unconfirmed.
- Nikhil's fix verified via DB checks, tests, typecheck, lint, and build; a visual sign-in click-through (sidebar visibility, create/edit with AI, absence of publish/delete controls) still needs manual confirmation.
- User has not yet confirmed adding `AI_CREDENTIALS_ENCRYPTION_KEY`; final BYOK save/test flow remains unverified until then.
- Admin role assignment for real users may still be pending; only helper functions confirmed in place.