# S File Project — Complete Setup Guide (বাংলা)

এই সংস্করণে User Portal-এ কোনো storage-provider setup screen, connection URL field বা provider branding নেই। User শুধু Email + Password দিয়ে login request করবে; Admin Panel থেকে অনুমোদন ও ৬-ডিজিটের One-Time Passcode তৈরি হওয়ার পরই User Portal খুলবে।

## 1. Package-এর ফাইল

### GitHub Pages-এ upload করতে হবে
- `index.html`
- `styles.css`
- `app.js`
- `manifest.webmanifest`
- `sw.js`
- `icon-192.png`
- `icon-512.png`

### Backend setup-এর জন্য
- `Code.gs` — Apps Script editor-এ paste করতে হবে; public GitHub repository-তে upload করবেন না।

`README_BN.md` এবং `START_HERE.txt` setup-এর reference।

## 2. নতুন Login System

### Initial Administrator Login
- **Email:** `sudip@celebrity.com`
- **Initial Password:** `Sudip13`

প্রথমবার login করার পর Admin Panel-এর **Admin Password** section থেকে password অবশ্যই পরিবর্তন করবেন। নতুন password কমপক্ষে 8 characters হতে হবে। এই initial password public GitHub repository বা অন্য কারও সঙ্গে share করবেন না।

### User Login Flow
1. Admin Panel → **Create User Account** থেকে user-এর email এবং temporary password তৈরি করুন।
2. User নিজের device-এ portal খুলে Email + Password দিয়ে Continue করবে।
3. Admin Panel → **Login Requests**-এ request দেখা যাবে। Admin **Approve & Generate Code** চাপবে।
4. Admin Panel-এ ৬-ডিজিটের code দেখা যাবে। Copy করে অনুমোদিত User-কে নিরাপদে দিন। Code email-এ পাঠানো হয় না।
5. User portal-এ code লিখে **Verify & Sign In** চাপবে।
6. Code 5 মিনিটে expire হবে এবং একবার ব্যবহার হলেই invalid হয়ে যাবে। 5 বার ভুল code দিলে request lock হবে।

User logout করলে, session expire হলে বা অন্য device/browser থেকে নতুন login করলে আবার Admin Approval লাগবে। Active session সর্বোচ্চ 6 ঘণ্টা থাকে। Admin account সরাসরি Admin Panel-এ login করে; সেটি user approval request নয়।

### Admin Panel-এ যা আছে
- Pending login request দেখা
- User login approve/reject করা
- One-Time Passcode তৈরি, copy এবং revoke করা
- নতুন User Account তৈরি করা
- User password reset করা
- User Account enable/disable করা
- Admin password পরিবর্তন করা
- সব transfer record clear করা (শুধু প্রয়োজন হলে)
- **Open File Portal** দিয়ে Admin account থেকেও file transfer portal ব্যবহার করা

## 3. Backend Setup — একবার করতে হবে

1. যে account-এ private file storage রাখতে চান, সেটি দিয়ে `https://script.google.com/` খুলুন।
2. New project তৈরি করুন।
3. Project-এর `Code.gs`-এর পুরনো code সম্পূর্ণ replace করে এই package-এর `Code.gs` paste করুন এবং Save করুন।
4. Function dropdown থেকে `initializeSystem` নির্বাচন করে **Run** করুন।
5. Google permission চাইলে প্রয়োজনীয় Drive/Sheets permission Allow করুন।
6. Run সফল হলে backend-এর spreadsheet, private storage folder, Users এবং Access Requests tab প্রস্তুত হবে।

**আগের project-এর data থাকলে:** নতুন code পুরনো Script Properties-এর `PFT_SPREADSHEET_ID` এবং `PFT_FOLDER_ID` চিনে reuse করার চেষ্টা করে। তাই পুরনো setup-এর একই Apps Script project-এ code replace করলে আগের file history এবং folder বজায় থাকার কথা। তবু code replace করার আগে পুরনো spreadsheet ও folder-এর backup রাখুন। আলাদা Apps Script project-এ নতুন code বসালে পুরনো properties স্বয়ংক্রিয়ভাবে পাওয়া যাবে না।

## 4. Backend Deploy

1. Apps Script editor থেকে **Deploy → Manage deployments** খুলুন।
2. আগে Web App deployment থাকলে Edit icon চাপুন; নতুন project হলে **New deployment → Web app** বেছে নিন।
3. **Execute as:** Me
4. **Who has access:** Anyone (আপনার Google Workspace policy অনুমতি দিলে)
5. **Version:** New version নির্বাচন করে Deploy করুন।
6. Web App URL copy করুন। URL অবশ্যই `/exec` দিয়ে শেষ হতে হবে; `/dev` URL নয়।

Code.gs বদলানোর পর প্রতিবার deployment-এ New version publish করতে হবে। শুধু Save করলে live backend code বদলাবে না।

## 5. Frontend-এ URL একবার সেট করুন — User-কে নয়

User Portal-এ URL বসানোর কোনো box থাকবে না। Admin/developer হিসেবে আপনাকে source file-এ একবার URL বসাতে হবে:

1. `app.js` খুলুন।
2. একেবারে শুরুর দিকে এই লাইনটি খুঁজুন:

```js
const API_URL = 'PASTE_DEPLOYED_WEB_APP_EXEC_URL_HERE';
```

3. নিজের Web App-এর `/exec` URL বসান:

```js
const API_URL = 'https://script.google.com/macros/s/আপনার_DEPLOYMENT_ID/exec';
```

4. Save করুন। User বা অন্য device-এ URL configure করতে হবে না।

এই endpoint frontend source code-এ থাকবে, কিন্তু কোনো screen-এ দেখানো হবে না। এটি secret password নয়; নিরাপত্তা নির্ভর করবে server-side login, Admin Approval, OTP এবং permission check-এর উপর।

## 6. GitHub Pages-এ Publish

আপনার existing `S-File-Transfer` repository ব্যবহার করতে পারেন। Repository root-এ (একই folder level-এ) এই 7টি frontend file upload/replace করুন:

```text
index.html
styles.css
app.js
manifest.webmanifest
sw.js
icon-192.png
icon-512.png
```

1. GitHub repository খুলুন।
2. **Add file → Upload files** দিয়ে উপরের 7টি file upload/replace করুন।
3. Commit changes করুন।
4. **Settings → Pages** খুলুন।
5. Source হিসেবে **Deploy from a branch**, Branch `main`, folder `/(root)` নির্বাচন করুন।
6. আপনার Pages URL খুলুন। আগের browser cache থেকে পুরনো UI এলে একবার hard refresh করুন; কিছু ক্ষেত্রে service worker update হতে কয়েক মুহূর্ত লাগতে পারে।

**খুব গুরুত্বপূর্ণ:** `Code.gs` public GitHub repository-তে upload করবেন না। এটি কেবল Apps Script editor-এ থাকবে।

## 7. PWA App Install

- **Android:** Chrome-এ portal খুলে Install App চাপুন বা browser-এর Install option ব্যবহার করুন।
- **Windows/Desktop Chrome/Edge:** address bar-এর Install icon বা Install App control ব্যবহার করুন।
- **iPhone/iPad:** Safari → Share → Add to Home Screen।

PWA install এবং offline app shell-এর জন্য GitHub Pages-এর HTTPS address ব্যবহার করুন। File upload/download, login approval এবং OTP verification-এর জন্য internet connection লাগবে। Network না থাকলে active portal session-এ নির্বাচিত file local offline queue-তে রাখতে পারে; connection ফিরে এলে Sync Pending Uploads দিয়ে পাঠানো যাবে।

## 8. File Transfer Features

- একসঙ্গে একাধিক file select বা drag-and-drop upload
- সব সাধারণ/অজানা file format select করা যায়; file type restriction নেই
- Sender/Uploader Name বাধ্যতামূলক
- Transfer Purpose/Description বাধ্যতামূলক
- File History-তে file name, sender, purpose, date/time, size ও format
- Search, type filter, sort
- Download এবং supported file type-এর Preview
- File owner নিজের file delete করতে পারবে; Admin যেকোনো file delete করতে পারবে
- Offline upload queue
- Mobile, tablet এবং desktop responsive UI
- Admin user password reset এবং account enable/disable

## 9. সীমাবদ্ধতা ও নিরাপত্তা

- **Per-file maximum 6 MB**। সব file format select করা যায়, কিন্তু 6 MB-এর বেশি file এই version-এ upload/download করা যাবে না। বড় file-এর জন্য resumable/chunked upload backend দরকার। UI থেকে limit বাড়ালে হবে না।
- Apps Script execution quota, Google account policy, browser restrictions, network speed এবং server availability-এর কারণে প্রতিটি network/device-এ error-free guarantee দেওয়া যায় না। 504 বা timeout হলে আগে ছোট file দিয়ে পরীক্ষা করুন।
- User session সর্বোচ্চ 6 ঘণ্টা। User-এর প্রতিটি নতুন login-এ নতুন admin approval এবং fresh OTP লাগবে।
- OTP 6-digit, 5 মিনিট valid, একবার ব্যবহারযোগ্য এবং 5টি ভুল attempt-এর পর request lock হবে। OTP Admin Panel-এ দেখায়; email পাঠানোর কোনো feature নেই।
- Admin password initial value `Sudip13` হওয়ায় প্রথম login-এর পর সেটি বদলান। Public repository-তে backend code রাখবেন না।
- এই সংস্করণটি একটি ছোট/private team-এর জন্য। অত্যন্ত sensitive corporate data বা বহু-hাজার concurrent user-এর production deployment-এর আগে organization policy, access control এবং security review করান।

## 10. Troubleshooting

**Login করলে service response পাওয়া যাচ্ছে না:** `app.js`-এ `/exec` URL সঠিক কিনা, Web App deployment `Anyone` access-এ আছে কিনা, এবং New version publish হয়েছে কিনা যাচাই করুন।

**Login request Admin Panel-এ দেখাচ্ছে না:** একই backend deployment URL ব্যবহার হচ্ছে কিনা এবং `initializeSystem` সফল হয়েছে কিনা পরীক্ষা করুন। Admin Panel থেকে Refresh চাপুন।

**OTP কাজ করছে না:** code expire হয়েছে কিনা, ভুল করে ৫ বার input হয়েছে কিনা, user password reset/disable হয়েছে কিনা দেখুন। নতুন login request দিন।

**Upload 504/timeout হচ্ছে:** 1 MB-এর ছোট file দিয়ে পরীক্ষা করুন; একসঙ্গে কম file পাঠান; Apps Script → Executions-এ server error দেখুন। 6 MB maximum মানেই প্রতিটি 6 MB upload সব network-এ সফল হবে—এমন guarantee নয়।

**PWA install হচ্ছে না:** HTTPS Pages URL ব্যবহার করুন; manifest এবং icon files repository root-এ আছে কিনা দেখুন; browser PWA support করে কিনা নিশ্চিত করুন।

---

**S File Project**  
**Made By Sudip Biswas (TS Person)**
