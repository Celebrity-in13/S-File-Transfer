# SWB Cloud File Transfer — বাংলা Setup Guide (Fresh Build)

এই Project-এ React/Vite frontend, Supabase SQL migration, Admin Edge Function এবং GitHub Pages workflow আছে। ZIP Extract করার পর নিচের ধাপগুলো ক্রমানুসারে করুন।

## 0. ZIP Extract ও নিরাপত্তা

1. ZIP Extract করুন। Project folder-এর নাম `swb-file-transfer` থাকবে।
2. `.env` ফাইল ZIP-এ রাখা হয়নি। `.env.example` থেকে নিজের `.env` তৈরি করবেন।
3. `node_modules`, Supabase CLI-এর `.temp` এবং account credentials ZIP-এ রাখা হয়নি।
4. Supabase Publishable Key frontend-এ ব্যবহার করা যায়, কিন্তু Secret/Service Role Key কখনো `.env`, GitHub Variables বা browser code-এ দেবেন না।

## 1. Supabase Project ও Auth Users

আপনার Supabase Project URL:

```text
https://wlzxukfjfoshyyxnmzkl.supabase.co
```

Project Settings → API Keys থেকে **Publishable Key** কপি করুন।

Supabase → Authentication → Users → Add user থেকে দুটি confirmed account তৈরি করুন:

**Admin**

- Email: `sudip@celebrity.com`
- Password: Admin-এর জন্য আপনার নির্বাচিত শক্তিশালী password
- Confirm user: enabled

**Shared User**

- Email: `file@celebrity.com`
- Password: যেকোনো temporary 6-digit password
- Confirm user: enabled

Public Sign-ups বন্ধ রাখুন। User Portal-এ ব্যবহারকারী শুধু ৬ digit password দেবে; app ভিতরে `file@celebrity.com` Auth email ব্যবহার করবে।

## 2. Database ও Storage তৈরি

Supabase Dashboard → SQL Editor → New Query খুলুন। এই Project-এর ফাইলটি সম্পূর্ণ Run করুন:

```text
supabase/migrations/001_initial_schema.sql
```

সফল হলে Table Editor-এ `files` এবং `app_settings` Table, আর Storage → Buckets-এ `shared-files` নামে **Private** bucket থাকবে। SQL migration-এ RLS policies, upload completion RPC, file numbering ও Storage policies তৈরি হয়।

> Migration আগে সফলভাবে চালানো থাকলে সাধারণত আবার Run করার প্রয়োজন নেই। Existing production data থাকলে SQL পরিবর্তনের আগে backup নিন।

## 3. Admin ও User Role Assign

দুটি Auth account তৈরি হওয়ার পর SQL Editor-এ Run করুন:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where lower(email) = lower('sudip@celebrity.com');

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"user"}'::jsonb
where lower(email) = lower('file@celebrity.com');

select email, raw_app_meta_data ->> 'role' as app_role
from auth.users
where lower(email) in (lower('sudip@celebrity.com'), lower('file@celebrity.com'));
```

দুটি row-তে যথাক্রমে `admin` ও `user` role দেখতে হবে। Role পরিবর্তনের পরে সংশ্লিষ্ট account থেকে Sign out করে আবার Login করুন।

**গুরুত্বপূর্ণ:** নতুন Admin Function Password Update-এর জন্য `app_settings.portal_user_id`-এর উপর নির্ভর করে না। এটি নিচে সেট করা server-side `PORTAL_USER_EMAIL` দিয়ে Auth user খুঁজে নেয়। তাই আগের মতো আলাদা করে `portal_user_id` link না থাকলেও Password Update কাজ করবে। `app_settings` table compatibility-এর জন্য রাখা আছে।

## 4. Windows-এ Supabase CLI Link ও Edge Function Secret

Node.js LTS install করুন। PowerShell-এ Project Folder খুলুন:

```powershell
cd "$HOME\Downloads\SWB_Cloud_File_Transfer_Project\swb-file-transfer"
```

যদি Supabase CLI login আগে করা থাকে, আবার login দরকার নেই। না হলে:

```powershell
npx.cmd supabase login
```

Project Link (শুধু project ref ব্যবহার করবেন, URL নয়):

```powershell
npx.cmd supabase link --project-ref wlzxukfjfoshyyxnmzkl
```

এখন server-side secret email সেট করুন:

```powershell
npx.cmd supabase secrets set PORTAL_USER_EMAIL=file@celebrity.com --project-ref wlzxukfjfoshyyxnmzkl
```

এরপর Admin Function Deploy করুন:

```powershell
npx.cmd supabase functions deploy admin-actions --project-ref wlzxukfjfoshyyxnmzkl
```

Deployment সফল হলে Supabase Dashboard → Edge Functions-এ `admin-actions` দেখা যাবে। `supabase/config.toml`-এ `verify_jwt = true` আছে; এটি বন্ধ করবেন না। Function নিজেও caller-এর JWT যাচাই করে `app_metadata.role = admin` নিশ্চিত করে।

নতুন Supabase project-এ Edge Function স্বয়ংক্রিয়ভাবে `SUPABASE_SECRET_KEYS` পায়; legacy project-এ `SUPABASE_SERVICE_ROLE_KEY` থাকতে পারে। Function এই দুটির supported fallback ব্যবহার করে। Secret key কখনো frontend-এ বসাবেন না।

## 5. Frontend `.env` তৈরি

Project root-এ PowerShell চালান:

```powershell
Copy-Item .env.example .env
notepad .env
```

ফাইলের মানগুলো এভাবে দিন:

```env
VITE_SUPABASE_URL=https://wlzxukfjfoshyyxnmzkl.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
VITE_PORTAL_LOGIN_EMAIL=file@celebrity.com
VITE_BASE_PATH=/
```

`YOUR_SUPABASE_PUBLISHABLE_KEY`-এর জায়গায় Dashboard-এর Publishable Key বসান। `.env` Save করে Close করুন। **Secret/Service Role key এখানে দেবেন না।**

## 6. Local Website চালান

PowerShell-এ Project root থেকেই চালান:

```powershell
npm.cmd ci
npm.cmd run dev
```

Terminal-এ Vite যে URL দেখাবে (সাধারণত `http://localhost:5173/`) Chrome-এ খুলুন। PowerShell window খোলা রাখতে হবে; `Ctrl+C` দিলে server বন্ধ হয়।

Production build পরীক্ষা করতে:

```powershell
npm.cmd run build
```

Build successful হলে `dist/` folder তৈরি হবে।

## 7. Password Update ও Admin Function Test

1. Website-এ Admin Panel নির্বাচন করুন।
2. Admin email/password দিয়ে Login করুন।
3. Set User Password খুলে নতুন ৬ digit password দিন।
4. Save চাপুন।
5. User Portal থেকে Logout করে নতুন password দিয়ে Login পরীক্ষা করুন।

নতুন Function response-এ `function_version: swb-admin-actions-2026-12-16-r2` থাকে। Error message-এ এই version না থাকলে browser পুরোনো Edge Function response পাচ্ছে—তখন Function deploy target ও Dashboard deployment version যাচাই করুন।

Admin actions:

- Set User Password: শুধু Admin করতে পারবে। Server-side `PORTAL_USER_EMAIL` নির্ধারণ করে কোন Auth user-এর password বদলাবে।
- All Files: Search/filter, preview, download।
- Hide/Unhide: একক বা bulk action।
- Edit details: file name, uploader name, description।
- Delete: শুধু Admin; Storage object ও database record remove হয়।

## 8. GitHub Pages-এ Live করুন

1. GitHub-এ নতুন Repository তৈরি করুন, যেমন `SWB-Cloud-File-Transfer`।
2. Project root-এর সব source file push করুন। `.env`, `node_modules`, `dist` Upload করবেন না। `.gitignore` এগুলো বাদ রাখে।
3. Repository → Settings → Secrets and variables → Actions → Variables-এ নিচের Variables যোগ করুন:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://wlzxukfjfoshyyxnmzkl.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable Key |
| `VITE_PORTAL_LOGIN_EMAIL` | `file@celebrity.com` |
| `VITE_BASE_PATH` | সাধারণ Project site হলে খালি রাখুন; custom domain/root হলে `/` |

4. Repository → Settings → Pages → Source-এ **GitHub Actions** নির্বাচন করুন।
5. `main` branch-এ push করুন। Actions workflow `npm ci`, production build এবং Pages deployment চালাবে।
6. Workflow green হলে Pages URL খুলুন। Project site-এর base path workflow repository name থেকে তৈরি করে।

## 9. 1 GB File Upload

Frontend, SQL bucket limit এবং TUS resumable upload 1 GB file size target ধরে তৈরি। Supabase account-এর plan/global cap-ও 1 GB বা তার বেশি হতে হবে। Free plan-এ per-file cap 50 MB; 1 GB upload-এর জন্য eligible paid plan এবং Storage → Settings → Global file size limit পরিবর্তন প্রয়োজন। Storage quota ও bandwidth আলাদা।

## 10. সমস্যা হলে দ্রুত পরীক্ষা

**Password update-এ `PORTAL_USER_EMAIL is missing`:** Step 4-এর `supabase secrets set` command চালান।

**Configured portal user not found:** Authentication → Users-এ `file@celebrity.com` আছে কি না দেখুন; `.env`-এর `VITE_PORTAL_LOGIN_EMAIL` এবং Edge Function secret একই হতে হবে।

**Role error:** Step 3-এর SQL আবার Run করুন, তারপর Admin ও User sign out/in করুন।

**পুরোনো “shared portal user has not been linked yet” message:** এই fresh Function version ওই পুরোনো message ফেরত দেয় না। Step 4-এর Deploy command সঠিক Project Ref-এ চালান; function response-এ `function_version` মিলিয়ে দেখুন।

**401/403:** Admin account-এর `app_metadata.role` `admin` কি না, Function `verify_jwt = true` কি না এবং Admin নতুন করে Login করেছে কি না দেখুন।

**Upload fails:** Storage bucket private আছে কি না, SQL policies সফলভাবে তৈরি হয়েছে কি না, user session active কি না এবং plan/global file size limit পরীক্ষা করুন।

**Localhost বন্ধ:** PowerShell-এ `npm.cmd run dev` আবার চালান; Browser-এ terminal-এ দেখানো সঠিক port ব্যবহার করুন।

## নিরাপত্তা নোট

- Shared 6-digit password ছোট অনুমোদিত টিমের জন্য সুবিধাজনক, কিন্তু ব্যক্তিগত account-এর মতো শক্তিশালী নয়। Admin এটি নিয়মিত বদলাবেন।
- Upload form-এর নাম user-entered label; verified identity নয়।
- Admin password বা Supabase Secret/Service Role Key frontend/GitHub-এ রাখবেন না।
- Hide করার আগে তৈরি signed URL expiry পর্যন্ত (এই app-এ ৫ মিনিট) কাজ করতে পারে।
- Browser বহু file download-এর permission চাইতে পারে।
- File preview browser support-এর উপর নির্ভর করে; অন্যান্য format download করে খুলতে হবে।

### সহজ Deploy (ঐচ্ছিক PowerShell Script)

Project root থেকে নিচের script চালালে `PORTAL_USER_EMAIL` secret সেট করে Admin Function deploy করবে:

```powershell
.\scripts\deploy-admin-function.ps1
```

Script-এর Project Ref ও portal email আপনার Supabase project-এর সঙ্গে মিলিয়ে নেবেন।
