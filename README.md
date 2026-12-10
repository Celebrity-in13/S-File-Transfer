# S File Project

A responsive file-transfer portal with a shared access key, live file library, administrator workspace and installable web app. It is built as a lightweight static site with a private file store and server-side administrator actions.

## Included

- User portal with shared-key sign-in, multi-file upload, per-file progress, image/PDF/media preview, individual downloads and ZIP download for visible results.
- Live library with search, type filters, sorting, refresh and automatic update notifications.
- Admin portal with file history, image previews, sender/date/type filters, device and network details, per-file permanent deletion, clear-all, history export and full backup ZIP.
- Transfer limits, allowed extensions, public logo upload, portal pause control and configurable extra upload fields.
- Installable web app manifest, service worker shell cache, green and yellow theme and responsive phone/tablet/desktop layouts.
- Database schema, storage policies and four server functions in the supabase folder.
- Blogger full-screen embed code in blogger-embed-snippet.html.

## Start here

Read SETUP.md before publishing. The current project URL and browser-safe public key are already in config.js from the existing project. Never put a secret/service key in this folder.

The project does not include admin or shared access passwords. Create or verify the two Auth users in the setup guide and assign their profile roles before opening the portal.

## Main files

- index.html — user-facing file portal
- admin.html — administrator workspace
- styles.css — responsive design tokens and layouts
- js/backend.js — shared client configuration and account aliases
- js/common.js — formatting, device details and install behavior
- js/portal.js — access, uploads, search, previews and downloads
- js/admin.js — settings, history, storage and maintenance actions
- supabase/schema.sql — table migration, role policies and storage rules
- supabase/functions — trusted server actions
- config.js — project URL and public browser key
- config.example.js — blank configuration template
- blogger-embed-snippet.html — code to paste into a Blogger Page

## Browser privacy

The portal records browser-provided device details and the network address received by the server. Browsers do not expose a device MAC address or IMEI. Exact hardware model details vary by browser and device.

Install prompts are supported where the browser exposes them. iPhone and iPad Safari require the browser's Add to Home Screen action; a website cannot force that system dialog. When embedded in Blogger, the Install button opens the portal in a new tab first.

Storage usage is measured from stored objects. The capacity value in Portal Settings is an administrator-configured reference, because a public website cannot safely read the account's private plan quota. Set that reference to the actual plan/bucket allowance shown in the storage dashboard.
