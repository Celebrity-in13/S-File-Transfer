# S File Project — Setup Guide (বাংলা)

এই project-এ আছে:

- **User Portal:** Secret Key দিয়ে প্রবেশ, file upload, name/description, search, type/date filter, preview, download, manual refresh এবং প্রতি 25 সেকেন্ডে automatic live sync।
- **Admin Portal:** Email/password login, secret key add/update/activate/deactivate/delete, full file history, filters, backup ZIP, permanent delete এবং Clear All।
- **Private Storage:** File public bucket-এ রাখা হয় না। Browser-এ কখনো service-role key দেওয়া হয় না।
- **PWA:** HTTPS hosting-এ installable app shell, desktop/mobile install prompt যেখানে browser support করে।
- **Progress UI:** Network কাজ চললে 0–100% progress animation দেখায়; upload-এর ক্ষেত্রে browser-এর প্রকৃত upload progress ব্যবহার করে।

> **গুরুত্বপূর্ণ সীমা:** Admin Dashboard-এর Storage Overview হলো এই app-এর private `s-file-storage` bucket-এর actual objects-এর usage এবং Admin-এর সেট করা display capacity। এটি Supabase project-এর সম্পূর্ণ plan quota বা অন্য bucket-এর usage নয়। প্রকৃত account-wide usage Supabase project-এর usage page-এ দেখবেন।

---

## 1. Supabase Project তৈরি করুন

1. Supabase-এ একটি project তৈরি করুন।
2. Project তৈরি হলে **Project URL** এবং **Publishable key** (পুরনো project-এ anon/public key) কপি করে রাখুন।
3. Dashboard থেকে **SQL Editor → New query** খুলুন।
4. এই project-এর `supabase/schema.sql` ফাইলের সম্পূর্ণ SQL copy করে SQL Editor-এ paste করুন এবং **Run** চাপুন।
5. Run সফল হলে Table Editor-এ `admin_users`, `upload_intents`, `files`, `portal_keys`, `app_config`, `audit_logs` table দেখুন। Storage-এ `s-file-storage` bucket তৈরি হয়েছে কি না দেখুন। Bucket অবশ্যই **Private** থাকবে।

### Bucket file-size limit

SQL-এ bucket-এর hard limit 50 MB দেওয়া আছে। Admin Portal থেকে এর চেয়ে কম app-level upload limit সেট করা যাবে। 50 MB-এর বেশি করতে হলে Supabase Storage-এর bucket/project limit আগে বাড়িয়ে SQL এবং Edge Function-এর `DEFAULT_MAX_FILE_SIZE`-ও পরিবর্তন করতে হবে। Free/paid plan-এর বর্তমান সীমা আপনার project plan-এ যাচাই করুন।

---

## 2. Admin Login Account তৈরি করুন

1. Supabase Dashboard → **Authentication → Users** খুলুন।
2. **Add user** নির্বাচন করে Admin-এর email এবং password দিন। Email confirmation চাইলে user-টিকে confirmed হিসেবে তৈরি করুন।
3. Admin-এর email মনে রাখুন। এই email/password দিয়েই `admin.html`-এ login করবেন।
4. SQL Editor-এ নিচের query চালান। `admin@example.com`-এর জায়গায় আপনার তৈরি করা Admin email বসাবেন:

```sql
insert into public.admin_users (user_id, display_name, is_active)
select id, 'Main Administrator', true
from auth.users
where email = 'admin@example.com'
on conflict (user_id) do update
set display_name = excluded.display_name,
    is_active = true;
```

5. Query-তে `INSERT 0 1` বা row updated দেখালে Admin allow-list তৈরি হয়েছে। শুধু Auth user তৈরি করলেই Admin Portal access হবে না; `admin_users` table-এ থাকা বাধ্যতামূলক।

---

## 3. Secure API (Edge Function) Deploy করুন

এই ধাপটি একবার করতে হবে। User Portal বা Admin Portal সরাসরি private Storage বা database table-এ access করে না; API এই কাজ করে। ফাইলের bytes দ্রুত পাঠানোর জন্য API আগে access key যাচাই করে একটি one-file/one-path signed upload URL দেয়; browser সেটি দিয়ে file সরাসরি private Storage-এ পাঠায়, তারপর API file metadata যাচাই করে history-তে save করে। Signed URL দুই ঘণ্টা পর্যন্ত valid থাকে।

### Supabase CLI দিয়ে

আপনার Windows PC-তে Node.js install থাকলে PowerShell/Terminal খুলে:

```bash
npx supabase login
```

Project folder-এ ঢুকে project link করুন:

```bash
npx supabase link --project-ref YOUR_PROJECT_REF
```

`YOUR_PROJECT_REF` পাবেন Project URL থেকে। যেমন URL যদি `https://abcdefghijk.supabase.co` হয়, তাহলে ref হলো `abcdefghijk`।

তারপর function deploy করুন:

```bash
npx supabase functions deploy s-file-api --no-verify-jwt
```

**`--no-verify-jwt` এখানে ইচ্ছাকৃত:** একই API-তে public Secret Key verification এবং Admin JWT verification দুটোই আছে। Public request Supabase Auth JWT ছাড়াই যায়; function-এর ভিতরে Admin JWT আলাদাভাবে verify করা হয়। এই flag বাদ দিলে public Secret Key screen কাজ করবে না।

Supabase Edge Function runtime project URL এবং API keys environment-এ সরবরাহ করে। এই function legacy `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` এবং নতুন `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` JSON variables—দুটো format-ই পড়তে পারে (নতুন key set-এর `default` value ব্যবহার করে)। Deploy-এর পরে Function Logs-এ environment variable missing দেখালে Dashboard → Edge Functions → Secrets-এ প্রয়োজনীয় values যোগ করুন। **Service-role/secret key কখনো `config.js`, HTML, JS বা GitHub repository-তে দেবেন না।**

### Function deployed হয়েছে কি না যাচাই

Supabase Dashboard → **Edge Functions**-এ `s-file-api` দেখুন। Function URL সাধারণত:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/s-file-api
```

---

## 4. Frontend-এ Project URL এবং Publishable Key বসান

Project folder-এর `config.js` খুলুন:

```js
window.S_FILE_CONFIG = {
  supabaseUrl: "PASTE_YOUR_PROJECT_URL_HERE",
  supabaseAnonKey: "PASTE_YOUR_PUBLISHABLE_OR_ANON_KEY_HERE",
  functionName: "s-file-api",
  appName: "S File Project"
};
```

এখানে:

- `supabaseUrl`: আপনার Project URL
- `supabaseAnonKey`: আপনার Publishable key (পুরনো API keys screen হলে anon/public key)

দুটো value-র placeholder বদলে Save করুন। এটি public browser configuration। **কোনো Secret key বা service-role key এখানে বসাবেন না।**

---

## 5. GitHub Pages-এ Website Publish করুন

1. GitHub-এ নতুন repository তৈরি করুন, যেমন `s-file-project`।
2. ZIP extract করে project-এর সব file ও folder repository root-এ upload করুন। `index.html` root-এ থাকতে হবে; শুধু ZIP file upload করলে website চলবে না।
3. GitHub repository → **Settings → Pages** খুলুন।
4. Build and deployment-এ **Deploy from a branch** নির্বাচন করুন।
5. Branch হিসেবে `main` এবং folder হিসেবে `/ (root)` নির্বাচন করে Save করুন।
6. কিছুক্ষণ পরে GitHub Pages URL পাওয়া যাবে। URL হবে সাধারণত:

```text
https://YOUR_GITHUB_USERNAME.github.io/s-file-project/
```

7. এই URL-টি Chrome/Edge-এ খুলে User Portal এবং Admin Portal পরীক্ষা করুন। GitHub Pages URL অবশ্যই HTTPS হতে হবে, কারণ PWA service worker এবং install feature secure context চায়।

### Supabase Auth URL configuration

Supabase Dashboard → Authentication → URL Configuration-এ আপনার GitHub Pages URL-টি Site URL হিসেবে দিন। প্রয়োজন হলে Redirect URLs-এও একই URL যোগ করুন। Admin login password-based; তবুও project URL configuration ঠিক রাখা ভালো।

---

## 6. প্রথম Secret Key তৈরি করুন

1. Published website-এ `/admin.html` খুলুন।
2. Supabase Auth-এ তৈরি করা Admin email/password দিয়ে sign in করুন।
3. **Secret Keys → Add Secret Key** চাপুন।
4. Label দিন (যেমন `Office Users`) এবং অন্তত 16 character-এর (ভালো হলে 20+ random character) Secret Key দিন।
5. Save করে key-টি নিরাপদ জায়গায় লিখে রাখুন। Database-এ শুধু key-এর SHA-256 hash থাকবে; পরে original key দেখা যাবে না। হারিয়ে গেলে Edit / Rotate দিয়ে নতুন key দিতে হবে।
6. User Portal-এর URL এবং Secret Key যাদের দরকার তাদের দিন। URL খুলে Secret Key প্রবেশ করলেই তারা file list দেখতে ও upload/download করতে পারবে।

একই active Secret Key একাধিক user একসঙ্গে ব্যবহার করতে পারবে। আলাদা user group চাইলে আলাদা label/key তৈরি করুন। কোনো key deactivate বা delete করলে সেই key দিয়ে নতুন request আর অনুমোদিত হবে না।

---

## 7. Backup, Delete এবং Storage

- **Download Backup:** Admin Portal → File History → Download Backup চাপুন। একটি ZIP তৈরি হবে, যার মধ্যে stored files এবং `manifest.json` থাকবে। অনেক বড় backup হলে browser memory বা connection-এর সীমা আসতে পারে; বড় archive ভাগ করে backup নেওয়া ভালো।
- **Delete:** প্রতিটি file-এর Delete action আগে Storage object সরায়, তারপর history row মুছে দেয়। Storage delete ব্যর্থ হলে history record রাখা হয় যাতে Admin বুঝতে পারেন।
- **Clear All Files:** Clear All Files চাপুন, `DELETE ALL` লিখুন, তারপর confirm করুন। এটি private Storage bucket-এর বর্তমান সব object (orphan object-সহ), file history এবং upload reservation batch আকারে delete করে। এটি permanent; আগে Backup নিয়ে নিন।
- **In-progress upload note:** দ্রুত upload-এর জন্য server প্রতিটি upload-এর আগে একটি signed upload URL তৈরি করে। Supabase-এর এই URL সর্বোচ্চ 2 ঘণ্টা valid থাকে এবং individual URL আলাদাভাবে revoke করা যায় না। তাই Clear All চলার সময় আগে থেকে তৈরি upload URL কারও কাছে থাকলে সেটি expiry-এর আগে নতুন object তৈরি করতে পারে। পুরোপুরি empty bucket নিশ্চিত করতে চলমান upload বন্ধ করুন; প্রয়োজনে signed URL expiry-এর 2 ঘণ্টা পরে আবার Clear All চালান। সব signed URL একসঙ্গে revoke করতে Storage URL Signing Key rotate/revoke করতে হয়—এতে download/preview signed URL-ও বাতিল হবে।
- **Storage Overview:** Private `s-file-storage` bucket-এর actual object list থেকে byte usage এবং file count গণনা করে। Admin Portal → Portal Settings-এ capacity display limit বদলাতে পারবেন। এটি পুরো project/account quota পরিবর্তন করে না।

---

## 8. PWA Install (Mobile + Computer)

- Chrome/Edge Android এবং desktop-এ browser install prompt সমর্থন করলে **Install App** button থেকে install করা যাবে। Install হয়ে গেলে standalone mode detect হলে button লুকিয়ে যাবে।
- iPhone/iPad-এ Safari খুলে **Share → Add to Home Screen** ব্যবহার করুন। iOS সাধারণত Chrome-এর মতো programmatic one-click install prompt দেয় না; তাই নির্দেশনা দেখানো হয়।
- Installed icon থেকে app খুললে standalone app window-তে খুলবে। তবে সব browser/OS-এ যেকোনো external URL click করলেই installed app force করে খুলবে—এমন universal web standard নেই। এটি device/browser-এর link-handling behavior-এর ওপর নির্ভর করে।
- Service worker শুধু app shell cache করে। User-এর uploaded files বা signed download links cache করে না।

---

## 9. গুরুত্বপূর্ণ Security Notes

1. `config.js`-এ শুধু Project URL এবং Publishable/anon key থাকবে। Service-role key কখনো frontend-এ নয়।
2. `files`, `upload_intents`, `portal_keys`, `admin_users`, `app_config`, `audit_logs` table-এ RLS enabled এবং frontend-এর জন্য কোনো public policy নেই।
3. Storage bucket private; browser সরাসরি bucket list/delete করতে পারে না। Function service role দিয়ে short-lived signed upload/download links তৈরি করে; file bytes signed upload URL দিয়ে private bucket-এ যায়।
4. Secret Key দীর্ঘ ও অনুমান করা কঠিন রাখুন। এটি public access-এর gate, user identity verification নয়—একই key যার কাছে থাকবে সে portal access করতে পারবে।
5. Admin Auth password শক্তিশালী রাখুন এবং Admin access প্রয়োজন না হলে `admin_users.is_active = false` করুন।
6. Project-এ কোনো live Supabase credentials দেওয়া নেই, তাই deployment-এর আগে এই guide অনুসারে আপনার নিজের project-এ integration test করতে হবে।

---

## 10. Project File Map

```text
s-file-project/
├── README.md                  # Bengali setup guide
├── index.html                 # User Portal
├── admin.html                 # Admin Portal
├── styles.css                 # Green + Yellow responsive UI
├── app.js                     # User portal logic
├── admin.js                   # Admin portal logic
├── config.js                  # Public project URL + publishable key
├── manifest.webmanifest       # PWA manifest
├── sw.js                      # App-shell service worker
├── assets/
│   ├── icon-192.png
│   └── icon-512.png
├── .nojekyll
├── .gitignore
└── supabase/
    ├── schema.sql             # Run once in SQL Editor
    ├── config.toml            # Edge Function settings
    └── functions/
        └── s-file-api/
            └── index.ts       # Secure API function
```


## Visual refresh (v2)
The v2 package includes a responsive interface refresh for the User and Admin portals.
After replacing the files in GitHub, allow Pages to deploy, then refresh with Ctrl+F5.
The service-worker cache was also versioned to prevent the previous CSS from remaining active.

Before testing sign-in or opening the portal, update `config.js` with your own Supabase Project URL
and Publishable (or legacy anon public) key. Keep all secret/service-role credentials out of this file.
