# Verification notes — SWB Cloud fresh build

Checks completed in the preparation environment:

- Frontend TypeScript project check (`tsc -b`): passed.
- Admin Edge Function TypeScript syntax transpilation: passed.
- Configuration references checked: only `file@celebrity.com` is used as the default shared user email.
- Old misleading “shared portal user has not been linked yet” text removed from the project source.
- `.env`, `node_modules`, Supabase local `.temp` metadata and cached build artifacts are excluded from the delivery ZIP.
- GitHub Pages workflow now uses `npm ci` for lockfile-based installs.

Not completed in this environment:

- A full Vite production build could not be run because the uploaded `node_modules` was installed for Windows and lacked the Linux Rollup optional binary. A fresh `npm ci` attempt in the preparation environment timed out while reaching the package registry. The delivered ZIP intentionally contains no `node_modules`; run `npm.cmd ci` on the target Windows laptop before local testing. GitHub Actions also installs from `package-lock.json` on its Linux runner.
- Live Supabase integration tests (Auth password change, Storage upload, hide/delete) require access to the user's Supabase project and were not run here.

Do not treat this as a guarantee of zero runtime errors. Complete the Supabase setup and test on the user's project before publishing to production.
