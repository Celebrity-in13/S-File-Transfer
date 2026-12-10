# S File Project setup

## 1. Check the project configuration

The included config.js contains the same public project URL and publishable browser key used by the existing S File Project. These values are intended for browser use; the database and storage rules below enforce access.

If you connect a different project, copy config.example.js to config.js and replace both placeholders with that project's URL and publishable/anon key. Never put a secret/service key in config.js or any browser file.

## 2. Create or verify the two sign-in accounts

In the project's Authentication area, enable Email and Password sign-in. Verify or create these users:

- Shared portal account: sudip@celebrity.com. Everyone enters its password as the portal access key.
- Administrator account: sudip13@sfileproject.com. The Admin ID field also accepts Sudip13.

Choose the passwords privately. No password is stored in the source. Email confirmation can be disabled for these fixed accounts if the project requires it.

The shared account is used by all visitors in separate browser sessions. Sender name and upload details are entered by each visitor and are not identity verification.

## 3. Apply the database schema

Open the SQL editor for the file-transfer project and run supabase/schema.sql. It creates or upgrades the tables, enables row-level security, creates private transfer storage and a separate public logo bucket, and adds the file-size/type/batch checks.

This script resets access policies on the app tables and storage objects before creating the project policies. Run it only in the dedicated S File Project database. Any unrelated bucket policies in the same project will need to be restored separately.

After creating the accounts, run these statements in the SQL editor to set their roles:

    update public.profiles
    set role = 'admin', display_name = 'Sudip Biswas'
    where id = (select id from auth.users where email = 'sudip13@sfileproject.com');

    update public.profiles
    set role = 'portal', display_name = 'Shared Portal'
    where id = (select id from auth.users where email = 'sudip@celebrity.com');

Confirm each statement updated one row. Keep the administrator role limited to the owner account.

## 4. Deploy the server functions

Install the Supabase CLI, sign in, and link the project from the project root. Deploy each function:

    supabase login
    supabase link --project-ref YOUR_PROJECT_REF
    supabase functions deploy log-event
    supabase functions deploy admin-update-portal-password
    supabase functions deploy admin-delete-files
    supabase functions deploy storage-overview

The project platform injects its URL and server secret key into Edge Functions. The included functions also support the newer secret-key environment format. Never paste that key into a browser file or commit it.

The password-update function targets sudip@celebrity.com. If your shared Auth account has a different email, set the Edge Function secret PORTAL_ACCOUNT_EMAIL to that address and change portalAccountEmail in js/backend.js to the same address before publishing.

## 5. Publish the static website

Copy every project file to the root of the GitHub Pages deployment, including config.js, js/, assets/, manifest.webmanifest and sw.js. Keep the supabase/ folder in the repository so its SQL and function sources are available for maintenance.

In repository settings, enable Pages for the deployment branch and root folder. The user page is:

    https://celebrity-in13.github.io/S-File-Transfer/index.html

The administrator page is:

    https://celebrity-in13.github.io/S-File-Transfer/admin.html

Use HTTPS. The installable-app feature and service worker require HTTPS (or localhost).

## 6. Set the first admin options

Open admin.html and sign in with the administrator email/password or the ID Sudip13 plus the same password.

In Portal Settings:
- Set the per-file maximum, file count per upload and total size per batch.
- Set allowed extensions, or use * to permit all file types.
- Set the storage capacity reference to the storage allowance shown for the project.
- Upload a logo or enter a direct image URL.
- Pause the portal when you want to block new sign-ins.

In Upload Form, add optional or required questions. In Access Key, set the shared portal password. The UI requires at least 10 characters for a new key.

The Admin dashboard measures actual object bytes across storage buckets. Estimated available space is the configured capacity minus measured usage; the service does not expose a private account-plan quota to browser code.

## 7. Blogger full-screen page

Open blogger-embed-snippet.html, copy its contents, then create a Blogger Page and switch the editor to HTML view before pasting. Publish the page and open it on a phone and computer to confirm it fills the viewport.

The Blogger Install button opens the portal in a new tab first. Browsers do not allow an embedded frame to install itself. iPhone/iPad Safari users can install from the browser share menu using Add to Home Screen.

## 8. Functional launch checklist

- Open the user page and confirm the access-key screen appears.
- Sign in with the shared key in two separate browsers or devices.
- Upload an image, PDF, spreadsheet and one other file; check per-file and batch limits.
- Confirm uploads show the name, description, time, size and device details in the admin history.
- Open the site on another device and confirm new uploads appear live.
- Preview an image/PDF, download a single file and download visible files as a ZIP.
- In admin, test search, date/type filters, metadata export and full backup.
- Delete one test file and confirm it disappears from the library and storage overview.
- Change the access key and sign in with the new key.
- Test logo upload, optional/required form fields, refresh and portal pause.
- Install from a supported browser; confirm the install button hides in standalone mode.
- Test the Blogger iframe on mobile and desktop.

## Notes and browser limits

- The model, operating system and browser are collected from browser-provided information. Some browsers hide the exact computer model.
- A website cannot read MAC addresses or IMEI numbers.
- ZIP backup runs in browser memory and is capped at 750 MB. Export metadata and download files individually if a full archive exceeds that size.
- The metadata JSON export does not contain file binaries. Use Download full backup for a ZIP containing both the history JSON and file contents.
- The shared user account does not provide verified sender identity. Use separate accounts if identity-level accountability is needed.
- For public high-volume use, add rate limiting, retention and malware scanning at the hosting/backend layer.
