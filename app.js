/* S File Project frontend. Configure the service endpoint here once before publishing. */
(() => {
  'use strict';

  // Paste the deployed Web App /exec endpoint here once. Users never see or enter it.
  const API_URL = 'https://script.google.com/macros/s/AKfycbxL_aeznORlmUUjVeuneVeuaeoj_7kCSUYk4aRyC9Z6YEpc2F15E4YuwJh_dzEGCqlB5Q/exec';
  const PORTAL_MODE = document.body.dataset.portal || 'user';
  const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
  const SESSION_KEY = 'sfp_session_v2';
  const PENDING_KEY = 'sfp_pending_login_v2';
  const DB_NAME = 'sfp_offline_queue_v2';
  const DB_STORE = 'uploads';

  const $ = (id) => document.getElementById(id);
  const state = {
    token: '', email: '', role: '', requestId: '', pendingEmail: '',
    files: [], currentBlob: null, currentName: '', currentObjectUrl: '',
    deferredInstallPrompt: null, dbPromise: null, apiReady: false
  };

  function show(id) { $(id)?.classList.remove('view-hidden'); }
  function hide(id) { $(id)?.classList.add('view-hidden'); }
  function toast(message, isError = false) {
    const el = $('toast');
    el.textContent = String(message || '');
    el.classList.toggle('error', !!isError);
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.remove('show'), 3600);
  }
  function setNetwork(online) {
    const el = $('networkStatus');
    el.classList.toggle('online', !!online);
    el.classList.toggle('offline', !online);
    el.querySelector('span').textContent = online ? 'Online' : 'Offline';
    if (!online) show('offlineBanner'); else hide('offlineBanner');
  }
  function endpointReady() {
    return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(API_URL);
  }
  function makeRequestId() {
    const bytes = new Uint8Array(18);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  function apiCall(fields, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
      if (!endpointReady()) return reject(new Error('The portal service is not configured yet. Please contact the administrator.'));
      if (!navigator.onLine) return reject(new Error('You are offline. Reconnect and try again.'));
      const requestId = makeRequestId();
      const frame = document.createElement('iframe');
      frame.name = 'sfp_frame_' + requestId;
      frame.title = 'Secure service response';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:absolute;width:1px;height:1px;left:-10000px;top:-10000px;border:0;opacity:0';
      const form = document.createElement('form');
      form.method = 'POST'; form.action = API_URL; form.target = frame.name;
      form.enctype = 'application/x-www-form-urlencoded'; form.acceptCharset = 'UTF-8';
      // Keep the application's requestId (for OTP approval) intact.
      // bridgeRequestId is only for matching the iframe response to this API call.
      const payload = Object.assign({}, fields, { bridgeRequestId: requestId });
      Object.keys(payload).forEach((name) => {
        const input = document.createElement('input');
        input.type = 'hidden'; input.name = name;
        input.value = String(payload[name] == null ? '' : payload[name]);
        form.appendChild(input);
      });
      let settled = false;
      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        clearTimeout(timer);
        try { form.remove(); frame.remove(); } catch (_) {}
      };
      const finish = (fn, value) => {
        if (settled) return;
        settled = true; cleanup(); fn(value);
      };
      const onMessage = (event) => {
        const data = event && event.data;
        if (!data || data.channel !== 'sfp-bridge' || data.requestId !== requestId) return;

        // Apps Script HTMLService can deliver its response from a nested
        // googleusercontent.com frame. In that case event.source is not the
        // outer form iframe's WindowProxy. Accept only the exact random
        // request nonce and either that iframe or Google's response origin.
        let trustedGoogleOrigin = false;
        if (event.origin === 'null') {
          // Some sandboxed Apps Script responses have an opaque origin.
          // The 144-bit per-request nonce above is still required.
          trustedGoogleOrigin = true;
        } else {
          try {
            const host = new URL(event.origin).hostname.toLowerCase();
            trustedGoogleOrigin = host === 'script.google.com' || host === 'googleusercontent.com' || host.endsWith('.googleusercontent.com');
          } catch (_) {}
        }
        if (event.source !== frame.contentWindow && !trustedGoogleOrigin) return;

        const result = data.payload;
        if (!result || result.ok !== true) finish(reject, new Error((result && result.error) || 'The request could not be completed.'));
        else finish(resolve, result);
      };
      const timer = setTimeout(() => finish(reject, new Error('The service did not respond in time. Please retry.')), timeoutMs);
      window.addEventListener('message', onMessage);
      document.body.appendChild(frame); document.body.appendChild(form);
      try { form.submit(); } catch (err) { finish(reject, err); }
    });
  }

  function storeSession(token, email, role) {
    state.token = token; state.email = email; state.role = role;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, email, role }));
  }
  function clearSession() {
    state.token = ''; state.email = ''; state.role = '';
    localStorage.removeItem(SESSION_KEY);
  }
  function loadSession() {
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (saved && saved.token && saved.email && saved.role) {
        state.token = saved.token; state.email = saved.email; state.role = saved.role;
      }
    } catch (_) { localStorage.removeItem(SESSION_KEY); }
    try {
      const pending = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
      if (pending && pending.requestId) { state.requestId = pending.requestId; state.pendingEmail = pending.email || ''; }
    } catch (_) { localStorage.removeItem(PENDING_KEY); }
  }
  function savePending(requestId, email) {
    state.requestId = requestId; state.pendingEmail = email;
    localStorage.setItem(PENDING_KEY, JSON.stringify({ requestId, email }));
  }
  function clearPending() {
    state.requestId = ''; state.pendingEmail = '';
    localStorage.removeItem(PENDING_KEY);
  }
  function showLogin() {
    hide('adminView'); hide('fileView'); hide('approvalView'); show('loginView');
  }
  function showApproval(email, message) {
    hide('loginView'); hide('adminView'); hide('fileView'); show('approvalView');
    $('approvalEmail').textContent = email || state.pendingEmail || '—';
    $('approvalMessage').textContent = message || 'Your request is waiting for administrator approval. Enter the six-digit passcode when it is provided.';
    $('otpInput').value = '';
  }
  async function enterAdmin() {
    hide('loginView'); hide('approvalView'); hide('fileView'); show('adminView');
    $('adminEmailLabel').textContent = state.email;
    await refreshAdminData();
  }
  async function enterFilePortal() {
    hide('loginView'); hide('approvalView'); hide('adminView'); show('fileView');
    $('currentUser').textContent = state.email;
    $('userAvatar').textContent = (state.email || 'U').slice(0, 1).toUpperCase();
    $('senderName').value = $('senderName').value || state.email.split('@')[0];
    if (state.role === 'ADMIN') show('returnAdmin'); else hide('returnAdmin');
    try { await refreshFiles(); } catch (err) { toast(err.message, true); }
    await refreshQueueCount();
    try { await syncQueue(false); } catch (_) {}
  }

  // ---------------- Authentication & access approval ----------------
  $('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('loginSubmit');
    button.disabled = true; button.textContent = 'Checking…';
    try {
      const email = $('loginEmail').value.trim().toLowerCase();
      const result = await apiCall({ action: 'loginStart', email, password: $('loginPassword').value, portal: PORTAL_MODE }, 45000);
      $('loginPassword').value = '';
      if (result.admin) {
        if (PORTAL_MODE !== 'admin') throw new Error('Administrator account detected. Please use the Admin Portal URL.');
        storeSession(result.token, result.email, 'ADMIN'); clearPending();
        toast('Administrator signed in.'); await enterAdmin();
      } else if (result.pendingApproval) {
        if (PORTAL_MODE !== 'user') throw new Error('User accounts must sign in through the User File Transfer Portal.');
        savePending(result.requestId, result.email);
        showApproval(result.email, 'Your login request is now visible in the Admin Panel. Ask the administrator to approve it and share the six-digit passcode.');
        toast('Login request submitted.');
      } else {
        throw new Error('The login request could not be started.');
      }
    } catch (err) { toast(err.message, true); }
    finally { button.disabled = false; button.textContent = 'Continue'; }
  });

  $('otpForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.requestId) return toast('Please submit your email and password again.', true);
    const otp = $('otpInput').value.trim();
    const button = $('otpSubmit'); button.disabled = true; button.textContent = 'Verifying…';
    try {
      if (PORTAL_MODE !== 'user') throw new Error('OTP verification is available only in the User Portal.');
      const result = await apiCall({ action: 'verifyOtp', requestId: state.requestId, otp }, 45000);
      clearPending(); storeSession(result.token, result.email, 'USER');
      toast('Access approved. Welcome.'); await enterFilePortal();
    } catch (err) { toast(err.message, true); }
    finally { button.disabled = false; button.textContent = 'Verify & Sign In'; }
  });
  $('backToLogin').addEventListener('click', () => { clearPending(); showLogin(); });

  async function logout() {
    const token = state.token;
    clearSession();
    hide('adminView'); hide('fileView'); showLogin();
    if (token && navigator.onLine && endpointReady()) {
      try { await apiCall({ action: 'logout', token }, 12000); } catch (_) {}
    }
    toast('You have been signed out.');
  }
  $('adminLogout').addEventListener('click', logout);
  $('adminOpenFiles').addEventListener('click', enterFilePortal);
  $('userLogout').addEventListener('click', logout);
  $('returnAdmin').addEventListener('click', enterAdmin);

  // ---------------- Admin Panel ----------------
  async function refreshAdminData() {
    if (!state.token || state.role !== 'ADMIN') return;
    try {
      const data = await apiCall({ action: 'adminData', token: state.token }, 45000);
      renderRequests(data.requests || []); renderUsers(data.users || []);
    } catch (err) {
      toast(err.message, true);
      if (/session/i.test(err.message)) { clearSession(); showLogin(); }
    }
  }
  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }
  function makeNode(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function renderRequests(requests) {
    const host = $('requestsList'); host.replaceChildren();
    if (!requests.length) { host.appendChild(makeNode('div', 'empty-state', 'No active login requests.')); return; }
    requests.slice().reverse().forEach((request) => {
      const row = makeNode('article', 'request-row');
      const info = makeNode('div', 'request-info');
      info.append(makeNode('strong', '', request.email), makeNode('small', '', 'Requested: ' + formatDate(request.requestedAt)));
      const actions = makeNode('div', 'request-actions');
      if (request.status === 'PENDING') {
        const approve = makeNode('button', 'btn btn-primary', 'Approve & Generate Code');
        approve.type = 'button'; approve.addEventListener('click', () => approveRequest(request.requestId, approve));
        const reject = makeNode('button', 'btn btn-light', 'Reject');
        reject.type = 'button'; reject.addEventListener('click', () => rejectRequest(request.requestId));
        actions.append(approve, reject);
      } else if (request.status === 'OTP_ISSUED') {
        const code = makeNode('span', 'otp-box', request.otp || '------');
        const copy = makeNode('button', 'btn btn-light', 'Copy Code');
        copy.type = 'button'; copy.addEventListener('click', () => copyText(request.otp));
        const reject = makeNode('button', 'btn btn-light', 'Revoke');
        reject.type = 'button'; reject.addEventListener('click', () => rejectRequest(request.requestId));
        actions.append(code, copy, reject);
      }
      row.append(info, actions); host.appendChild(row);
    });
  }
  async function approveRequest(requestId, button) {
    button.disabled = true;
    try {
      const result = await apiCall({ action: 'approveLogin', token: state.token, requestId }, 30000);
      toast('Passcode generated for ' + result.email + '. It expires in five minutes.');
      await refreshAdminData();
    } catch (err) { toast(err.message, true); button.disabled = false; }
  }
  async function rejectRequest(requestId) {
    try { await apiCall({ action: 'rejectLogin', token: state.token, requestId }); toast('Login request rejected.'); await refreshAdminData(); }
    catch (err) { toast(err.message, true); }
  }
  async function copyText(value) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(String(value || ''));
      else { const field = document.createElement('textarea'); field.value = String(value || ''); document.body.appendChild(field); field.select(); document.execCommand('copy'); field.remove(); }
      toast('Passcode copied. Share it only with the requesting user.');
    } catch (_) { toast('Copy failed. Select and copy the code manually.', true); }
  }
  function renderUsers(users) {
    const host = $('usersList'); host.replaceChildren();
    if (!users.length) { host.appendChild(makeNode('div', 'empty-state', 'No accounts found.')); return; }
    users.forEach((user) => {
      const row = makeNode('article', 'user-row');
      const info = makeNode('div', 'user-info');
      info.append(makeNode('strong', '', user.email), makeNode('small', '', user.role + ' · ' + (user.active ? 'Active' : 'Disabled')));
      const actions = makeNode('div', 'user-actions');
      if (user.role !== 'ADMIN') {
        const reset = makeNode('button', 'btn btn-light', 'Reset Password');
        reset.type = 'button'; reset.addEventListener('click', () => resetUserPassword(user.email));
        const toggle = makeNode('button', 'btn btn-light', user.active ? 'Disable' : 'Enable');
        toggle.type = 'button'; toggle.addEventListener('click', () => changeUserStatus(user.email, !user.active));
        actions.append(reset, toggle);
      } else actions.appendChild(makeNode('small', '', 'Administrator account'));
      row.append(info, actions); host.appendChild(row);
    });
  }
  $('createUserForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter; if (button) button.disabled = true;
    try {
      await apiCall({ action: 'createUser', token: state.token, email: $('newUserEmail').value.trim(), password: $('newUserPassword').value }, 30000);
      $('createUserForm').reset(); toast('User account created.'); await refreshAdminData();
    } catch (err) { toast(err.message, true); }
    finally { if (button) button.disabled = false; }
  });
  async function resetUserPassword(email) {
    const password = window.prompt('Enter a new temporary password for ' + email + ' (at least 8 characters):');
    if (password === null) return;
    if (password.length < 8) return toast('Password must contain at least 8 characters.', true);
    try { await apiCall({ action: 'updateUserPassword', token: state.token, email, newPassword: password }, 30000); toast('User password updated. Share the new password securely.'); await refreshAdminData(); }
    catch (err) { toast(err.message, true); }
  }
  async function changeUserStatus(email, active) {
    try { await apiCall({ action: 'setUserActive', token: state.token, email, active: String(active) }, 30000); toast(active ? 'Account enabled.' : 'Account disabled.'); await refreshAdminData(); }
    catch (err) { toast(err.message, true); }
  }
  $('adminPasswordForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const next = $('adminNewPassword').value;
    if (next !== $('adminConfirmPassword').value) return toast('New passwords do not match.', true);
    const button = event.submitter; if (button) button.disabled = true;
    try {
      await apiCall({ action: 'changePassword', token: state.token, currentPassword: $('adminCurrentPassword').value, newPassword: next }, 30000);
      $('adminPasswordForm').reset(); toast('Admin password updated. Please sign in again.'); await logout();
    } catch (err) { toast(err.message, true); }
    finally { if (button) button.disabled = false; }
  });
  $('refreshAdmin').addEventListener('click', refreshAdminData);
  $('clearAllFiles').addEventListener('click', async () => {
    const confirmText = window.prompt('This permanently clears all transfer records from the portal. Type DELETE ALL FILES to continue:');
    if (confirmText !== 'DELETE ALL FILES') return toast('Action cancelled.');
    try { const result = await apiCall({ action: 'clearAll', token: state.token, confirmText }, 120000); toast(result.message || 'All records cleared.'); }
    catch (err) { toast(err.message, true); }
  });

  // ---------------- File list and transfer tools ----------------
  function formatBytes(bytes) {
    const n = Number(bytes || 0); if (!n) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB']; const index = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
    return (n / Math.pow(1024, index)).toFixed(index ? 1 : 0) + ' ' + units[index];
  }
  function fileIcon(file) {
    const mime = String(file.mimeType || '').toLowerCase(); const ext = String(file.extension || '').toLowerCase();
    if (mime.startsWith('image/')) return '▧'; if (mime === 'application/pdf' || ext === 'pdf') return 'PDF';
    if (/sheet|excel|csv/.test(mime + ext)) return 'XLS'; if (/word|document|docx/.test(mime + ext)) return 'DOC';
    if (/zip|compressed|archive/.test(mime + ext)) return 'ZIP'; return 'FILE';
  }
  function isDocumentType(file) {
    const m = String(file.mimeType || '').toLowerCase(); const e = String(file.extension || '').toLowerCase();
    return /pdf|word|document|sheet|excel|text|csv|presentation|powerpoint/.test(m + e);
  }
  function renderFiles() {
    const host = $('fileList'); host.replaceChildren();
    const query = $('searchFiles').value.trim().toLowerCase();
    const filter = $('filterType').value; const sort = $('sortFiles').value;
    let files = state.files.filter(file => {
      const text = [file.name, file.senderName, file.purpose, file.extension].join(' ').toLowerCase();
      if (query && !text.includes(query)) return false;
      const mime = String(file.mimeType || '').toLowerCase();
      if (filter === 'image' && !mime.startsWith('image/')) return false;
      if (filter === 'pdf' && mime !== 'application/pdf' && String(file.extension).toLowerCase() !== 'pdf') return false;
      if (filter === 'document' && !isDocumentType(file)) return false;
      if (filter === 'other' && (mime.startsWith('image/') || isDocumentType(file))) return false;
      return true;
    });
    files.sort((a, b) => {
      if (sort === 'oldest') return new Date(a.uploadedAt) - new Date(b.uploadedAt);
      if (sort === 'name') return String(a.name).localeCompare(String(b.name));
      if (sort === 'size') return Number(b.size) - Number(a.size);
      return new Date(b.uploadedAt) - new Date(a.uploadedAt);
    });
    hide('emptyFiles');
    if (!files.length) {
      show('emptyFiles'); $('emptyFiles').querySelector('strong').textContent = state.files.length ? 'No matching files' : 'No files yet';
      $('emptyFiles').querySelector('span').textContent = state.files.length ? 'Try another search or filter.' : 'Uploaded files will appear here.';
    }
    files.forEach(file => {
      const row = makeNode('article', 'file-row');
      const main = makeNode('div', 'file-main');
      const icon = makeNode('div', 'file-icon', fileIcon(file));
      const info = makeNode('div', 'file-info');
      info.appendChild(makeNode('div', 'file-name', file.name));
      const meta = formatBytes(file.size) + ' · ' + (file.extension || 'FILE') + ' · ' + formatDate(file.uploadedAt) + ' · Sender: ' + (file.senderName || file.uploadedBy || '—');
      info.appendChild(makeNode('div', 'file-meta', meta));
      if (file.purpose) info.appendChild(makeNode('div', 'file-purpose', 'Purpose: ' + file.purpose));
      main.append(icon, info);
      const actions = makeNode('div', 'file-actions');
      const preview = makeNode('button', 'mini-btn', 'Preview'); preview.type = 'button'; preview.addEventListener('click', () => previewFile(file));
      const download = makeNode('button', 'mini-btn', 'Download'); download.type = 'button'; download.addEventListener('click', () => downloadFile(file));
      actions.append(preview, download);
      if (state.role === 'ADMIN' || String(file.uploadedBy).toLowerCase() === state.email.toLowerCase()) {
        const del = makeNode('button', 'mini-btn danger', 'Delete'); del.type = 'button'; del.addEventListener('click', () => deleteFile(file)); actions.appendChild(del);
      }
      row.append(main, actions); host.appendChild(row);
    });
    $('fileListFooter').textContent = 'Showing ' + files.length + ' of ' + state.files.length + ' files';
    updateStats();
  }
  function updateStats() {
    $('statFiles').textContent = String(state.files.length);
    $('statSize').textContent = formatBytes(state.files.reduce((sum, file) => sum + Number(file.size || 0), 0));
  }
  async function refreshFiles() {
    const result = await apiCall({ action: 'list', token: state.token }, 60000);
    state.files = Array.isArray(result.files) ? result.files : [];
    try { localStorage.setItem('sfp_cached_files_v2', JSON.stringify(state.files)); } catch (_) {}
    renderFiles();
  }
  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read ' + file.name + '.'));
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.readAsDataURL(file);
    });
  }
  function base64ToBlob(base64, mimeType) {
    const binary = atob(base64); const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
  }
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = filename || 'download'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function fetchFileBlob(file) {
    const result = await apiCall({ action: 'download', token: state.token, fileId: file.id }, 120000);
    return { blob: base64ToBlob(result.file.base64, result.file.mimeType), name: result.file.name, mimeType: result.file.mimeType };
  }
  async function downloadFile(file) {
    try { const result = await fetchFileBlob(file); triggerDownload(result.blob, result.name); }
    catch (err) { toast(err.message, true); }
  }
  async function previewFile(file) {
    try {
      const result = await fetchFileBlob(file);
      state.currentBlob = result.blob; state.currentName = result.name;
      if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
      state.currentObjectUrl = URL.createObjectURL(result.blob);
      const host = $('previewContent'); host.replaceChildren();
      $('previewTitle').textContent = result.name;
      if (result.mimeType.startsWith('image/')) {
        const img = document.createElement('img'); img.src = state.currentObjectUrl; img.alt = result.name; host.appendChild(img);
      } else if (result.mimeType === 'application/pdf') {
        const iframe = document.createElement('iframe'); iframe.src = state.currentObjectUrl; iframe.title = result.name; host.appendChild(iframe);
      } else if (result.mimeType.startsWith('text/')) {
        const text = await result.blob.text(); host.appendChild(makeNode('pre', '', text.slice(0, 100000)));
      } else {
        const info = makeNode('div', 'empty-state');
        info.append(makeNode('strong', '', 'Preview is not available for this file type.'), makeNode('span', '', formatBytes(file.size) + ' · ' + (file.extension || 'FILE')));
        host.appendChild(info);
      }
      show('previewModal');
    } catch (err) { toast(err.message, true); }
  }
  function closePreview() {
    hide('previewModal');
    if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
    state.currentObjectUrl = ''; state.currentBlob = null;
  }
  $('closePreview').addEventListener('click', closePreview);
  $('previewModal').addEventListener('click', (event) => { if (event.target.hasAttribute('data-close-preview')) closePreview(); });
  $('downloadPreview').addEventListener('click', () => { if (state.currentBlob) triggerDownload(state.currentBlob, state.currentName); });
  async function deleteFile(file) {
    if (!window.confirm('Delete "' + file.name + '" from the transfer history?')) return;
    try { await apiCall({ action: 'delete', token: state.token, fileId: file.id }, 45000); toast('File deleted.'); await refreshFiles(); }
    catch (err) { toast(err.message, true); }
  }

  // ---------------- Offline upload queue ----------------
  function openQueueDb() {
    if (state.dbPromise) return state.dbPromise;
    state.dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('Offline file queue is not supported in this browser.'));
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Could not open the offline upload queue.'));
    });
    return state.dbPromise;
  }
  async function queuePut(file, metadata) {
    const db = await openQueueDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put({ id: makeRequestId(), name: file.name, blob: file, senderName: metadata.senderName, purpose: metadata.purpose, createdAt: Date.now() });
      tx.oncomplete = resolve; tx.onerror = () => reject(new Error('Could not save this file in the offline queue.'));
    });
  }
  async function queueAll() {
    const db = await openQueueDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
      request.onsuccess = () => resolve(request.result || []); request.onerror = () => reject(new Error('Could not read the offline upload queue.'));
    });
  }
  async function queueRemove(id) {
    const db = await openQueueDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite'); tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = resolve; tx.onerror = () => reject(new Error('Could not update the offline queue.'));
    });
  }
  async function refreshQueueCount() {
    try { $('statQueue').textContent = String((await queueAll()).length); }
    catch (_) { $('statQueue').textContent = '0'; }
  }
  function setProgress(message, percent) {
    show('uploadProgress'); $('progressText').textContent = message;
    $('progressValue').textContent = Math.round(percent) + '%';
    $('progressBar').style.width = Math.max(0, Math.min(100, percent)) + '%';
  }
  function hideProgress() { hide('uploadProgress'); $('progressBar').style.width = '0%'; }
  async function uploadFileObject(file, metadata) {
    if (file.size > MAX_UPLOAD_BYTES) throw new Error(file.name + ' is larger than the 6 MB per-file limit.');
    const data = await fileToBase64(file);
    return apiCall({ action: 'upload', token: state.token, fileName: file.name, mimeType: file.type || 'application/octet-stream', fileData: data, senderName: metadata.senderName, purpose: metadata.purpose }, 180000);
  }
  async function handleFiles(fileList) {
    const files = Array.from(fileList || []); if (!files.length) return;
    const senderName = $('senderName').value.trim(); const purpose = $('transferPurpose').value.trim();
    if (!senderName) { toast('Enter the sender name before uploading.', true); $('senderName').focus(); return; }
    if (!purpose) { toast('Enter the transfer purpose before uploading.', true); $('transferPurpose').focus(); return; }
    const metadata = { senderName: senderName.slice(0, 80), purpose: purpose.slice(0, 300) };
    let done = 0;
    for (const file of files) {
      try {
        if (file.size > MAX_UPLOAD_BYTES) throw new Error(file.name + ' is larger than the 6 MB limit.');
        if (!navigator.onLine) {
          await queuePut(file, metadata); toast(file.name + ' added to the offline queue.');
        } else {
          setProgress('Preparing ' + file.name, Math.floor(done / files.length * 100));
          try { await uploadFileObject(file, metadata); }
          catch (err) {
            if (!navigator.onLine) { await queuePut(file, metadata); toast(file.name + ' added to the offline queue.'); }
            else throw err;
          }
        }
      } catch (err) { toast(err.message, true); }
      done++; setProgress('Processed ' + done + ' of ' + files.length, done / files.length * 100);
    }
    $('fileInput').value = ''; setTimeout(hideProgress, 900);
    await refreshQueueCount(); if (navigator.onLine) { try { await refreshFiles(); } catch (err) { toast(err.message, true); } }
  }
  async function syncQueue(showToast = true) {
    if (!navigator.onLine || !state.token) return;
    let items; try { items = await queueAll(); } catch (err) { if (showToast) toast(err.message, true); return; }
    if (!items.length) { if (showToast) toast('There are no pending uploads.'); await refreshQueueCount(); return; }
    let completed = 0;
    for (const item of items) {
      try {
        setProgress('Syncing ' + item.name, completed / items.length * 100);
        await uploadFileObject(item.blob, { senderName: item.senderName || state.email, purpose: item.purpose || 'Offline transfer' });
        await queueRemove(item.id); completed++;
      } catch (err) { toast('Sync stopped: ' + err.message, true); break; }
    }
    setProgress('Synced ' + completed + ' of ' + items.length, completed / items.length * 100);
    setTimeout(hideProgress, 900); await refreshQueueCount();
    if (completed) { await refreshFiles(); if (showToast && completed === items.length) toast('All pending uploads synced.'); }
  }

  $('browseFiles').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', event => handleFiles(event.target.files));
  $('syncQueue').addEventListener('click', () => syncQueue(true));
  const dropZone = $('dropZone');
  ['dragenter', 'dragover'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.remove('dragover'); }));
  dropZone.addEventListener('drop', event => handleFiles(event.dataTransfer.files));
  $('refreshFiles').addEventListener('click', async () => { try { await refreshFiles(); toast('File history refreshed.'); } catch (err) { toast(err.message, true); } });
  $('searchFiles').addEventListener('input', renderFiles); $('filterType').addEventListener('change', renderFiles); $('sortFiles').addEventListener('change', renderFiles);
  $('userPasswordForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const next = $('userNewPassword').value;
    const button = event.submitter; if (button) button.disabled = true;
    try {
      await apiCall({ action: 'changePassword', token: state.token, currentPassword: $('userCurrentPassword').value, newPassword: next }, 30000);
      $('userPasswordForm').reset(); toast('Password updated. Please sign in again.'); await logout();
    } catch (err) { toast(err.message, true); }
    finally { if (button) button.disabled = false; }
  });

  // ---------------- PWA install & app lifecycle ----------------
  $('installApp').addEventListener('click', async () => {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      try { await state.deferredInstallPrompt.userChoice; } catch (_) {}
      state.deferredInstallPrompt = null; $('installApp').textContent = 'App Install';
    } else {
      toast('To install on iPhone/iPad: tap Share, then choose Add to Home Screen. On desktop, use the browser Install option.');
    }
  });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); state.deferredInstallPrompt = event;
    $('installApp').innerHTML = '<span aria-hidden="true">⇩</span> Install App';
  });
  window.addEventListener('appinstalled', () => { state.deferredInstallPrompt = null; toast('S File Project installed.'); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
  window.addEventListener('online', async () => {
    setNetwork(true);
    if (state.token && state.role === 'USER') { try { await refreshFiles(); await syncQueue(false); } catch (err) { if (/session/i.test(err.message)) { clearSession(); showLogin(); toast('Your session expired. Please sign in again.', true); } } }
    if (state.token && state.role === 'ADMIN') refreshAdminData();
  });
  window.addEventListener('offline', () => setNetwork(false));

  // ---------------- Startup ----------------
  async function boot() {
    setNetwork(navigator.onLine);
    if (!endpointReady()) {
      showLogin();
      $('loginSubmit').disabled = true;
      $('loginSubmit').textContent = 'Service Not Configured';
      const note = document.querySelector('.auth-card .helper-note');
      if (note) note.textContent = 'This portal is waiting for its administrator to finish the initial service setup.';
      return;
    }
    loadSession();
    if (state.token && navigator.onLine) {
      try {
        await apiCall({ action: 'ping' }, 25000);
        if (state.role === 'ADMIN' && PORTAL_MODE === 'admin') await enterAdmin();
        else if (state.role === 'USER' && PORTAL_MODE === 'user') await enterFilePortal();
        else { clearSession(); showLogin(); toast(PORTAL_MODE === 'admin' ? 'Use an administrator account on this portal.' : 'Use the User File Transfer Portal with a user account.', true); }
        return;
      } catch (_) { clearSession(); }
    }
    if (state.requestId && PORTAL_MODE === 'user') showApproval(state.pendingEmail, 'Your login request is waiting for administrator approval. Enter the six-digit passcode after it is provided.');
    else showLogin();
  }
  boot();
})();
