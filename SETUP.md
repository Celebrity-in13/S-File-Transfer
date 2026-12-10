# S File Project — Setup Guide

A responsive file-transfer portal built for GitHub Pages / static hosting with Supabase Auth, Database, Storage, Realtime and Edge Functions.

## 1. Important account model

This project uses two Supabase Auth accounts:
- **Shared portal account**: email `portal@sfileproject.com`. All visitors enter the shared password on the user portal. They then upload with their own sender name and description.
- **Admin account**: email alias `sudip13@sfileproject.com`. Admin can also type `Sudip13` in the Admin ID field. Use a strong password you set privately.

The credentials supplied in chat are not embedded in the source files. Change any temporary password before publishing. Never publish a Supabase `service_role` key.

## 2. Create the Supabase project

1. Create a Supabase project.
2. Open **Project Settings → API** and copy the Project URL and publishable/anon key.
3. Copy `config.example.js` to `config.js`, then paste the URL and public key.
4. Open **Authentication → Providers → Email**. Enable Email/Password. For these fixed accounts, you may turn off email confirmation during setup.
5. In **Authentication → Users**, create:
   - `portal@sfileproject.com` with the shared portal password you choose.
   - `sudip13@sfileproject.com` with your private admin password.
6. Copy both user UUIDs from the Users page.

## 3. Create tables and policies

1. Open **SQL Editor** in Supabase.
2. Run all SQL in `supabase/schema.sql`.
3. Replace the two example UUIDs in the final UPDATE statements with the real UUIDs and run:
   ```sql
   update public.profiles set role='admin', display_name='Sudip13'
   where id='YOUR_ADMIN_AUTH_USER_UUID';

   update public.profiles set role='portal', display_name='Shared Portal'
   where id='YOUR_PORTAL_AUTH_USER_UUID';
   ```
4. Confirm the private `shared-files` Storage bucket exists.

## 4. Deploy Edge Functions

Install the Supabase CLI and sign in, then from this project folder:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy log-event
supabase functions deploy admin-update-portal-password
```
The functions use the project's built-in environment variables. Do not put the service-role key in browser code.

## 5. Publish on GitHub Pages

1. Add `config.js` (created in step 2) to the project root.
2. Upload the project files to a GitHub repository.
3. In repository **Settings → Pages**, select the deployment branch and root folder.
4. Open the published URL. The user portal is `https://YOUR-SITE/`; Admin is `https://YOUR-SITE/admin.html`.
5. Use HTTPS. PWA installation requires HTTPS (or localhost).

## 6. Admin Portal

- Admin ID: `Sudip13` (or `sudip13@sfileproject.com`)
- Password: the private password configured for the admin Auth user.
- Change shared portal password from **Portal Settings**. The Edge Function checks the admin role before changing it.
- File History supports JSON metadata backup and permanent deletion.
- Logo can be set by URL or uploaded. For uploaded logos, the file is placed in Storage. If you want a public logo URL, use a separate public `brand-assets` bucket in production; do not make the private transfer bucket public.

## 7. Included features

- Shared password gate for all portal visitors
- Multi-file upload, per-file and batch limits
- File name, sender name, description, date/time and size
- Search, type filter, sorting and manual refresh
- Live updates through Supabase Realtime
- Image and PDF preview; other files show a download prompt
- Multi-file download individually; bulk ZIP can be added as a follow-up enhancement
- Admin settings, custom upload fields, file history, backup export and deletion
- Responsive layout and PWA install prompt
- Server-side IP and browser/device audit logging

## 8. Important technical limitations and production notes

- A normal website cannot read a device's MAC address or IMEI. These are blocked by browser and mobile operating-system privacy protections. The project records the IP address visible to the server-side Edge Function and browser/device user-agent details. IP may be a shared network/VPN address and is not a reliable identity.
- File metadata backup JSON does **not** include the actual binary file contents. For a full backup, separately download the Storage objects or configure a scheduled server-side backup.
- Browsers cannot guarantee a true progress percentage for every upload with the simple Supabase SDK flow used here; this interface displays step-based progress across the selected files.
- The portal uses one shared account for all users, so the authentication identity is shared. The sender name is user-entered and is not verified. For stronger accountability, use individual user accounts.
- Set Supabase Storage file size limits to match your plan and test large uploads. The UI limit is not a substitute for server-side quotas.
- GitHub Pages is static hosting; it cannot keep secrets. All privileged actions must stay inside Supabase Edge Functions.
- The current bulk transfer workflow supports selecting and uploading many files. A one-click ZIP download for all selected files is not included in this first build.
- For a high-volume public service, add rate limiting, malware scanning, file retention rules, storage quotas and automated backup before launch.

## 9. Suggested first launch test

1. Sign in to the user portal with the shared portal password.
2. Upload a small PDF, an image and an Excel file.
3. Open a second browser/device and check live refresh.
4. Test preview and download.
5. Sign in at `/admin.html`, change limits and verify the user portal reflects them.
6. Change the shared password and test the new password.
7. Test on an iPhone/Android browser and install the PWA.
