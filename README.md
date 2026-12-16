# SWB Cloud File Transfer

A responsive React + TypeScript file-transfer portal powered by Supabase Auth, Database, Storage, Realtime, TUS resumable uploads, and a protected Supabase Edge Function.

## Included

- Password-only shared User Portal and separate Admin sign-in.
- Admin-only shared six-digit password update.
- Multi-file and folder uploads with per-file progress; 100% is shown only after Storage confirms upload and the database completion RPC succeeds.
- Private Storage bucket, RLS policies, generated file codes, search/filter, preview and signed downloads.
- Admin-only hide/unhide, metadata edit and permanent deletion.
- Responsive blue-family UI, animations, GitHub Pages workflow.

## Requirements

- Node.js 22 LTS recommended.
- A Supabase project.
- Supabase CLI authentication for Edge Function deployment.

## Supabase setup

1. Create two confirmed Auth users:
   - Admin: `sudip@celebrity.com`
   - Shared portal: `file@celebrity.com`
2. Run `supabase/migrations/001_initial_schema.sql` in Supabase SQL Editor.
3. Assign their immutable app roles:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'
where lower(email) = lower('sudip@celebrity.com');

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"user"}'
where lower(email) = lower('file@celebrity.com');
```

4. From the project root, login/link and deploy (Windows PowerShell can use the `.cmd` form):

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref YOUR_PROJECT_REF
npx.cmd supabase secrets set PORTAL_USER_EMAIL=file@celebrity.com --project-ref YOUR_PROJECT_REF
npx.cmd supabase functions deploy admin-actions --project-ref YOUR_PROJECT_REF
```

The Admin Function resolves its target shared user by the server-side `PORTAL_USER_EMAIL` secret. Password changes no longer depend on `app_settings.portal_user_id`. The Function checks the caller's JWT and `app_metadata.role === "admin"`, then uses the server-side Supabase secret API key. `verify_jwt = true` is retained in `supabase/config.toml`.

Supabase injects `SUPABASE_SECRET_KEYS` in current projects; legacy projects may expose `SUPABASE_SERVICE_ROLE_KEY`. Both are supported by the Function. Never put a secret/service-role key into frontend environment variables.

## Frontend configuration

Copy `.env.example` to `.env` and fill in the Supabase Publishable Key:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
VITE_PORTAL_LOGIN_EMAIL=file@celebrity.com
VITE_BASE_PATH=/
```

The `VITE_` variables are bundled into the browser. Use only the Supabase Publishable Key here, never a secret/service-role key.

## Local development

```powershell
npm.cmd ci
npm.cmd run dev
```

For a production build:

```powershell
npm.cmd run build
```

## GitHub Pages

1. Push the project source to the `main` branch. Do not commit `.env`, `node_modules`, or `dist`.
2. Add repository Actions Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_PORTAL_LOGIN_EMAIL`
   - optionally `VITE_BASE_PATH` (`/` for custom domain/root hosting)
3. In Settings → Pages, choose GitHub Actions.
4. The included workflow uses `npm ci`, builds the app and deploys `dist/`.

## Large files

The UI, SQL bucket and TUS resumable uploader are configured for up to 1 GiB per file. Supabase plan/global limits still apply. The Free plan caps an individual upload at 50 MB; a paid plan and Storage → Settings global file limit of at least 1 GiB are required for 1 GiB files. Storage quota and egress are separate limits.

## Security notes

- The shared 6-digit user password is a convenience for a trusted small group, not individual identity. Uploader names are self-entered labels.
- Users can upload and download visible files; only Admin can hide, edit metadata or delete files.
- The Admin Function is protected by JWT verification and a server-side app role check.
- Signed links issued before a file is hidden may remain valid until their five-minute expiry.
