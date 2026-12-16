# Project memory

## Product intent & audience

- Vite + React app backed by Supabase (Postgres + storage).
- Content-managed website for two sites: "House of Remedies" and "Prachi Ful Fagar" (seeded in `content_sites`).
- Includes a blog CMS (posts, revisions, slug redirects, public read-only views, blog image storage bucket).
- Includes an AI providers BYOK feature: admin-configured providers (Groq, Gemini, OpenAI, Anthropic, Mistral, OpenRouter) plus per-user API keys stored encrypted, readable only by server functions.

## Brand personality & voice

- Not yet established; two distinct site brands exist in the database.

## Visual design & UX direction

- Blog and settings screens fetch data directly from Supabase tables; they fail if migrations are missing (e.g., missing `content_sites` table).
- Auth/permissions modeled in DB via an `is_admin()` helper function and role setup (office_staff migration).

## Decisions, constraints & rationale

- Database migrations are applied manually via Supabase, in filename order by timestamp prefix.
- Migration dependency chain matters: blog CMS migration requires `is_admin()` from an earlier Dec 14 office-staff migration; that prerequisite was applied first (2026-12-16 session).
- Applied migrations: `20261216000000_create_blog_cms.sql`, `20261216000001_create_ai_providers_byok.sql` (both verified in DB).
- BYOK keys must never be logged or echoed; only server functions decrypt them.
- Migration calls can time out without clear feedback — always verify table creation after applying rather than trusting the response.

## Open questions & assumptions

- The "Prachi Ful Fagar" content (Gujarati name) may require multilingual content support — unconfirmed.
- Admin role assignment for real users may still be pending; only the helper function is confirmed in place.