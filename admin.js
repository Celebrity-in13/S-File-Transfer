/* ============================================================================
   S FILE PROJECT — ADMIN PORTAL
   Admin sign-in, key management, file history, permanent deletion, backup,
   application limits and activity log.
   ============================================================================ */
(() => {
  "use strict";

  const cfg = window.S_FILE_CONFIG || {};
  const API_URL = `${String(cfg.supabaseUrl || "").replace(/\/$/, "")}/functions/v1/${cfg.functionName || "s-file-api"}`;
  const ANON_KEY = cfg.supabaseAnonKey || "";
  const $ = (id) => document.getElementById(id);
  const state = { client: null, session: null, files: [], keys: [], busy: false, adminHasMore: false };

  const networkState = { lastError: "" };

  // Bound every Supabase request so the Sign In button cannot stay disabled forever.
  async function fetchWithTimeout(input, init = {}, timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await window.fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      const message = error?.name === "AbortError"
        ? `Supabase did not respond within ${Math.round(timeoutMs / 1000)} seconds. Please retry.`
        : `Could not reach Supabase (${error?.message || "network error"}). Check the project URL, internet connection and Edge Function CORS settings.`;
      networkState.lastError = message;
      throw new TypeError(message);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function configReady() {
    return API_URL.startsWith("https://") && ANON_KEY && !String(cfg.supabaseUrl || "").includes("PASTE_") && !ANON_KEY.includes("PASTE_");
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let value = n / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
    return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[unit]}`;
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
  }

  function showToast(message, isError = false) {
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " error" : ""}`;
    toast.textContent = message;
    $("adminToastRegion").append(toast);
    window.setTimeout(() => toast.remove(), 4200);
  }

  function setProgress(percent, title, message) {
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    $("adminProgressPercent").textContent = `${value}%`;
    $("adminProgressBar").style.width = `${value}%`;
    if (title) $("adminProgressTitle").textContent = title;
    if (message) $("adminProgressMessage").textContent = message;
  }

  async function withProgress(title, task, message = "Please keep this page open.") {
    if (state.busy) return task();
    state.busy = true;
    $("adminProgressOverlay").hidden = false;
    setProgress(0, title, message);
    let progress = 4;
    const timer = window.setInterval(() => {
      progress = Math.min(92, progress + Math.max(1, (94 - progress) * .075));
      setProgress(progress, title, message);
    }, 180);
    try {
      const result = await task();
      window.clearInterval(timer);
      setProgress(100, title, "Completed successfully.");
      await new Promise((resolve) => window.setTimeout(resolve, 220));
      return result;
    } finally {
      window.clearInterval(timer);
      $("adminProgressOverlay").hidden = true;
      state.busy = false;
    }
  }

  async function api(action, data = {}) {
    if (!state.client) throw new Error("Supabase client is not initialized. Check config.js and refresh this page.");
    const sessionResult = await state.client.auth.getSession();
    if (sessionResult.error) throw new Error(sessionResult.error.message || "Could not read the sign-in session.");
    const accessToken = sessionResult.data?.session?.access_token || state.session?.access_token;
    const response = await fetchWithTimeout(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: ANON_KEY, Authorization: `Bearer ${accessToken || ""}` },
      body: JSON.stringify({ action, ...data })
    }, 20000);
    let result;
    try { result = await response.json(); } catch { throw new Error(`The server returned an unreadable response (HTTP ${response.status}).`); }
    if (!response.ok) {
      if (response.status === 504) {
        throw new Error("Supabase Edge Function timed out (504). The login check is separate now; retry once. If dashboard loading still times out, check s-file-api Logs for the slow database operation.");
      }
      throw new Error(result.error || `Request failed (${response.status}).`);
    }
    return result;
  }

  function classifyFile(file) {
    const name = String(file.original_name || "").toLowerCase();
    const mime = String(file.mime_type || "").toLowerCase();
    const ext = name.includes(".") ? name.split(".").pop() : "";
    if (mime === "application/pdf" || ext === "pdf") return { kind: "pdf", label: "PDF" };
    if (mime.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "heic", "tif", "tiff"].includes(ext)) return { kind: "image", label: "IMG" };
    if (["xls", "xlsx", "xlsm", "csv", "ods"].includes(ext) || mime.includes("spreadsheet") || mime.includes("excel")) return { kind: "excel", label: "XLS" };
    if (["doc", "docx", "txt", "rtf", "odt", "ppt", "pptx"].includes(ext) || mime.includes("word") || mime.includes("presentation") || mime.startsWith("text/")) return { kind: "doc", label: "DOC" };
    return { kind: "other", label: ext ? ext.slice(0, 4).toUpperCase() : "FILE" };
  }

  function makeCell(primary, secondary = "") {
    const cell = document.createElement("div");
    cell.className = "file-cell";
    const strong = document.createElement("strong");
    strong.textContent = primary;
    cell.append(strong);
    if (secondary) {
      const small = document.createElement("span");
      small.className = "subtle";
      small.textContent = secondary;
      cell.append(small);
    }
    return cell;
  }

  function renderFileHistory() {
    const container = $("adminFileList");
    container.replaceChildren();
    $("adminListCount").textContent = `Showing ${state.files.length}${state.adminHasMore ? "+" : ""} files`;
    $("adminLoadMoreBtn").hidden = !state.adminHasMore;
    if (!state.files.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const strong = document.createElement("strong");
      strong.textContent = "No files found";
      const span = document.createElement("span");
      span.textContent = "New uploads will appear here.";
      empty.append(strong, span);
      container.append(empty);
      return;
    }

    for (const file of state.files) {
      const type = classifyFile(file);
      const row = document.createElement("article");
      row.className = "file-row admin-file-row";
      const main = document.createElement("div");
      main.className = "file-main";
      let icon;
      if (type.kind === "image" && file.preview_url) {
        icon = document.createElement("img");
        icon.className = "file-thumb";
        icon.src = file.preview_url;
        icon.alt = file.original_name;
        icon.loading = "lazy";
        icon.onerror = () => { const fallback = document.createElement("span"); fallback.className = "file-type-icon image"; fallback.textContent = "IMG"; icon.replaceWith(fallback); };
      } else {
        icon = document.createElement("span");
        icon.className = `file-type-icon ${type.kind}`;
        icon.textContent = type.label;
      }
      const content = document.createElement("div");
      content.className = "file-main-text";
      const name = document.createElement("strong");
      name.textContent = file.original_name;
      name.title = file.original_name;
      const description = document.createElement("small");
      description.textContent = file.description || "No description provided";
      content.append(name, description);
      main.append(icon, content);
      const sender = makeCell(file.sender_name || "Unknown", "Sender");
      const size = makeCell(formatBytes(file.size_bytes));
      const date = makeCell(formatDate(file.uploaded_at));
      const actions = document.createElement("div");
      actions.className = "file-actions";

      const preview = document.createElement("button");
      preview.type = "button";
      preview.className = "icon-btn";
      preview.textContent = "◉";
      preview.title = "Preview file";
      preview.addEventListener("click", () => previewAdminFile(file));

      const download = document.createElement("button");
      download.type = "button";
      download.className = "icon-btn";
      download.textContent = "↓";
      download.title = "Download file";
      download.addEventListener("click", () => downloadAdminFile(file));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-btn danger";
      remove.textContent = "×";
      remove.title = "Permanently delete file";
      remove.addEventListener("click", () => deleteFile(file));
      actions.append(preview, download, remove);
      row.append(main, sender, size, date, actions);
      container.append(row);
    }
  }

  async function loadDashboardData(showLoader = true) {
    const task = async () => {
      // One Edge Function request replaces four parallel calls. The backend
      // authenticates once and returns only the first 100 history rows.
      const result = await api("admin-initial-data");
      const dashboard = result.dashboard || {};
      applyDashboard(dashboard);
      state.files = result.files || [];
      state.adminHasMore = Boolean(result.hasMoreFiles);
      state.keys = result.keys || [];
      renderFileHistory();
      renderKeys();
      renderActivity(result.logs || []);
      $("maxFileSize").value = Math.max(1, Math.round((dashboard.maxFileSizeBytes || 52428800) / 1048576));
      $("storageLimit").value = Number(((dashboard.trackedLimitBytes || 1073741824) / 1073741824).toFixed(2));
    };
    if (showLoader) await withProgress("Loading admin dashboard", task, "Fetching storage, file and access details…");
    else await task();
  }

  function applyDashboard(data) {
    const total = Number(data.totalFiles || 0);
    const used = Number(data.trackedBytes || 0);
    const limit = Number(data.trackedLimitBytes || 0);
    const maxFile = Number(data.maxFileSizeBytes || 0);
    const percent = Number(data.usagePercent || 0);
    $("adminTotalFiles").textContent = total.toLocaleString();
    $("adminStorageUsed").textContent = formatBytes(used);
    $("adminStorageLimit").textContent = formatBytes(limit);
    $("adminMaxFile").textContent = formatBytes(maxFile);
    $("storagePercent").textContent = `${percent.toFixed(1)}%`;
    $("storageBar").style.width = `${Math.min(100, percent)}%`;
    $("storageUsedDetail").textContent = formatBytes(used);
    $("storageFreeDetail").textContent = formatBytes(Math.max(0, limit - used));
  }

  async function loadFileHistory() {
    const search = $("adminSearch").value.trim();
    const sender = $("senderFilter").value.trim();
    const from = $("dateFrom").value;
    const to = $("dateTo").value;
    const result = await withProgress("Filtering file history", () => api("admin-list-files", { search, sender, from, to, offset: 0, limit: 500 }), "Searching the stored file history…");
    state.files = result.files || [];
    state.adminHasMore = state.files.length === 500;
    renderFileHistory();
  }

  async function loadMoreAdminFiles() {
    if (!state.adminHasMore) return;
    try {
      await withProgress("Loading more file history", async () => {
        const result = await api("admin-list-files", {
          search: $("adminSearch").value.trim(),
          sender: $("senderFilter").value.trim(),
          from: $("dateFrom").value,
          to: $("dateTo").value,
          offset: state.files.length,
          limit: 500
        });
        const next = result.files || [];
        state.files.push(...next);
        state.adminHasMore = next.length === 500;
        renderFileHistory();
      }, "Loading the next page of file history…");
    } catch (error) { showToast(error.message, true); }
  }

  async function getLink(file, download) {
    return api("admin-file-link", { fileId: file.id, download });
  }

  async function previewAdminFile(file) {
    try {
      const result = await withProgress("Preparing preview", () => getLink(file, false), "Creating a secure preview link…");
      const body = $("adminPreviewBody");
      body.replaceChildren();
      $("adminPreviewTitle").textContent = file.original_name;
      const mime = String(file.mime_type || "").toLowerCase();
      if (mime.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = result.signedUrl;
        img.alt = file.original_name;
        body.append(img);
      } else if (mime === "application/pdf" || file.original_name.toLowerCase().endsWith(".pdf")) {
        const iframe = document.createElement("iframe");
        iframe.src = result.signedUrl;
        iframe.title = file.original_name;
        body.append(iframe);
      } else {
        const message = document.createElement("div");
        message.className = "preview-placeholder";
        message.textContent = "A browser preview is not available for this file type. Use Download File to open it on your device.";
        body.append(message);
      }
      const download = await getLink(file, true);
      $("adminPreviewDownload").href = download.signedUrl;
      $("adminPreviewDownload").download = file.original_name;
      $("adminPreviewDialog").showModal();
    } catch (error) { showToast(error.message, true); }
  }

  async function downloadAdminFile(file) {
    try {
      const result = await withProgress("Preparing download", () => getLink(file, true), "Creating a secure download link…");
      const link = document.createElement("a");
      link.href = result.signedUrl;
      link.target = "_blank";
      link.rel = "noopener";
      link.download = file.original_name;
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) { showToast(error.message, true); }
  }

  async function deleteFile(file) {
    const accepted = window.confirm(`Permanently delete “${file.original_name}”?\n\nThe actual file in Storage and its history record will be removed.`);
    if (!accepted) return;
    try {
      await withProgress("Deleting file permanently", () => api("admin-delete-file", { fileId: file.id }), "Removing the stored object and its history record…");
      showToast("File permanently deleted.");
      await loadDashboardData(false);
    } catch (error) { showToast(error.message, true); }
  }

  function renderKeys() {
    const container = $("keyList");
    container.replaceChildren();
    if (!state.keys.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const strong = document.createElement("strong");
      strong.textContent = "No secret keys created";
      const span = document.createElement("span");
      span.textContent = "Create a key to allow users into the transfer portal.";
      empty.append(strong, span);
      container.append(empty);
      return;
    }
    for (const item of state.keys) {
      const row = document.createElement("article");
      row.className = "key-row";
      const main = document.createElement("div");
      main.className = "key-row-main";
      const symbol = document.createElement("span");
      symbol.className = "key-symbol";
      symbol.textContent = "⌑";
      const textWrap = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = item.label;
      const sub = document.createElement("small");
      sub.textContent = `Created ${formatDate(item.created_at)} · Updated ${formatDate(item.updated_at)}`;
      textWrap.append(title, sub);
      main.append(symbol, textWrap);
      const status = document.createElement("span");
      status.className = `key-status${item.is_active ? "" : " inactive"}`;
      status.textContent = item.is_active ? "Active" : "Inactive";
      const actions = document.createElement("div");
      actions.className = "key-actions";
      const rotate = document.createElement("button");
      rotate.type = "button";
      rotate.className = "btn btn-soft";
      rotate.textContent = "Edit / Rotate";
      rotate.addEventListener("click", () => openKeyDialog(item));
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "btn btn-ghost";
      toggle.textContent = item.is_active ? "Deactivate" : "Activate";
      toggle.addEventListener("click", () => toggleKey(item));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-btn danger";
      remove.textContent = "×";
      remove.title = "Delete secret key";
      remove.addEventListener("click", () => deleteKey(item));
      actions.append(rotate, toggle, remove);
      row.append(main, status, actions);
      container.append(row);
    }
  }

  function openKeyDialog(item = null) {
    $("keyForm").reset();
    $("keyError").textContent = "";
    $("keyId").value = item?.id || "";
    $("keyDialogTitle").textContent = item ? "Edit / Rotate Secret Key" : "Add Secret Key";
    $("keyLabel").value = item?.label || "";
    $("keyValue").value = "";
    $("keyActive").checked = item ? Boolean(item.is_active) : true;
    $("keyValue").placeholder = item ? "Enter a new key to replace the existing one" : "Use at least 16 characters";
    $("keyDialog").showModal();
  }

  async function saveKey(event) {
    event.preventDefault();
    const id = $("keyId").value;
    const label = $("keyLabel").value.trim();
    const keyValue = $("keyValue").value.trim();
    const isActive = $("keyActive").checked;
    $("keyError").textContent = "";
    if (keyValue.length < 16) { $("keyError").textContent = "Use a secret key with at least 16 characters."; return; }
    try {
      await withProgress(id ? "Updating secret key" : "Creating secret key", () => api("admin-save-key", { id, label, keyValue, isActive }), "Saving the secure key record…");
      $("keyDialog").close();
      await loadDashboardData(true);
      showToast(id ? "Secret key updated. Share the new key with authorized users." : "Secret key created. Copy the key from your notes and share it securely.");
      $("keyValue").value = "";
    } catch (error) { $("keyError").textContent = error.message; }
  }

  async function toggleKey(item) {
    try {
      await withProgress("Updating key status", () => api("admin-toggle-key", { id: item.id, isActive: !item.is_active }), "Updating access permissions…");
      await loadDashboardData(true);
      showToast(`Secret key ${item.is_active ? "deactivated" : "activated"}.`);
    } catch (error) { showToast(error.message, true); }
  }

  async function deleteKey(item) {
    if (!window.confirm(`Delete the secret key “${item.label}”? Users with this key will lose access.`)) return;
    try {
      await withProgress("Deleting secret key", () => api("admin-delete-key", { id: item.id }), "Removing this access key…");
      await loadDashboardData(true);
      showToast("Secret key deleted.");
    } catch (error) { showToast(error.message, true); }
  }

  async function saveSetting(form, configKey, inputId, multiplier, max) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const value = Number($(inputId).value);
      if (!Number.isFinite(value) || value <= 0 || (max && value > max)) {
        showToast(`Enter a valid value${max ? ` up to ${max}` : ""}.`, true);
        return;
      }
      try {
        await withProgress("Saving portal settings", () => api("admin-set-config", { configKey, value: Math.round(value * multiplier) }), "Updating the portal configuration…");
        await loadDashboardData(true);
        showToast("Portal setting saved.");
      } catch (error) { showToast(error.message, true); }
    });
  }

  async function downloadBackup() {
    if (!window.JSZip) { showToast("Backup library could not be loaded. Refresh the page and try again.", true); return; }
    try {
      await withProgress("Preparing backup", async () => {
        const manifestResult = await api("admin-backup");
        const files = manifestResult.files || [];
        if (Number(manifestResult.missingCount || 0) > 0 || files.length !== Number(manifestResult.requestedCount || 0)) {
          throw new Error(`Backup could not include every file. ${manifestResult.missingCount || 0} file link(s) were unavailable. Refresh the history and try again.`);
        }
        const zip = new window.JSZip();
        const folder = zip.folder("S-File-Project-Files");
        const manifest = { project: "S File Project", createdAt: manifestResult.createdAt, fileCount: files.length, files: files.map(({ signedUrl, ...metadata }) => metadata) };
        zip.file("manifest.json", JSON.stringify(manifest, null, 2));
        let completed = 0;
        for (let i = 0; i < files.length; i += 3) {
          const batch = files.slice(i, i + 3);
          const downloaded = await Promise.all(batch.map(async (file) => {
            const response = await fetch(file.signedUrl);
            if (!response.ok) throw new Error(`Could not back up ${file.original_name}.`);
            return { file, blob: await response.blob() };
          }));
          for (const item of downloaded) {
            // Filenames originate from portal users; remove path separators and
            // traversal-like segments before placing them inside the ZIP.
            const safeName = String(item.file.original_name || "file")
              .replace(/[\\/:*?"<>|]/g, "_")
              .replace(/\.\./g, "_")
              .slice(0, 220) || "file";
            folder.file(`${item.file.id}_${safeName}`, item.blob);
            completed++;
          }
          const percent = files.length ? Math.min(92, (completed / files.length) * 92) : 90;
          setProgress(percent, "Preparing backup", `Downloaded ${completed} of ${files.length} files…`);
        }
        setProgress(95, "Compressing backup", "Creating the ZIP archive…");
        const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 4 } }, (metadata) => {
          setProgress(95 + metadata.percent * .04, "Compressing backup", `Compressing ${Math.round(metadata.percent)}%…`);
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `S-File-Project-Backup-${new Date().toISOString().slice(0, 10)}.zip`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        showToast(`Backup created with ${files.length} file(s).`);
      }, "Collecting file data and creating a ZIP archive…");
    } catch (error) { showToast(error.message, true); }
  }

  function renderActivity(logs) {
    const container = $("activityList");
    container.replaceChildren();
    if (!logs.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const text = document.createElement("strong");
      text.textContent = "No activity recorded yet";
      empty.append(text);
      container.append(empty);
      return;
    }
    for (const log of logs) {
      const row = document.createElement("div");
      row.className = "activity-row";
      const icon = document.createElement("span");
      icon.className = "activity-icon";
      icon.textContent = log.action.includes("DELETE") ? "×" : log.action.includes("KEY") ? "⌑" : log.action.includes("BACKUP") ? "↓" : "✓";
      const details = document.createElement("div");
      const action = document.createElement("strong");
      action.textContent = String(log.action || "ADMIN ACTION").replaceAll("_", " ");
      const summary = document.createElement("small");
      summary.textContent = JSON.stringify(log.details || {});
      details.append(action, summary);
      const time = document.createElement("time");
      time.textContent = formatDate(log.created_at);
      row.append(icon, details, time);
      container.append(row);
    }
  }

  function switchTab(name) {
    document.querySelectorAll(".admin-tab").forEach((tab) => {
      const active = tab.dataset.tab === name;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".admin-tab-panel").forEach((panel) => {
      const active = panel.id === `tab-${name}`;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
  }

  async function signIn(event) {
    event.preventDefault();
    const button = $("adminLoginBtn");
    const errorBox = $("loginError");
    const originalButtonMarkup = button.innerHTML;
    errorBox.textContent = "";
    networkState.lastError = "";

    if (!configReady()) {
      errorBox.textContent = "Setup incomplete. Check config.js: it must define window.S_FILE_CONFIG as a normal JavaScript object.";
      button.hidden = false;
      button.disabled = false;
      return;
    }
    if (!state.client) {
      errorBox.textContent = "Supabase client is not initialized. Check that the Supabase JS library loaded, then refresh.";
      button.hidden = false;
      button.disabled = false;
      return;
    }

    button.hidden = false;
    button.style.display = "inline-flex";
    button.style.visibility = "visible";
    button.style.opacity = "1";
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Signing in…";

    try {
      const { data, error } = await state.client.auth.signInWithPassword({
        email: $("adminEmail").value.trim(),
        password: $("adminPassword").value
      });
      if (error || !data.session) throw new Error(error?.message || "Sign-in failed. Check the email and password.");
      state.session = data.session;
      await api("admin-authorize");
      // Once the allow-list check succeeds, authentication is complete.
      // A secondary dashboard-data failure must not undo a successful login.
      $("adminLoginSection").hidden = true;
      $("adminDashboard").hidden = false;
      try {
        await loadDashboardData(true);
      } catch (dashboardError) {
        showToast(`Signed in, but dashboard data could not load: ${dashboardError.message}`, true);
      }
      showToast("Welcome to the Admin Portal.");
    } catch (error) {
      // Clear only the local session. A remote logout request here can hang
      // after the real error and leave the Sign In button disabled.
      try { void state.client.auth.signOut({ scope: "local" }).catch(() => {}); } catch { /* keep login responsive */ }
      state.session = null;
      errorBox.textContent = networkState.lastError || error?.message || "Login failed. Please try again.";
      errorBox.setAttribute("role", "alert");
    } finally {
      button.hidden = false;
      button.style.display = "inline-flex";
      button.style.visibility = "visible";
      button.style.opacity = "1";
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = originalButtonMarkup;
    }
  }

  async function signOut() {
    await state.client.auth.signOut();
    state.session = null;
    $("adminDashboard").hidden = true;
    $("adminLoginSection").hidden = false;
    $("adminPassword").value = "";
    showToast("You have been signed out.");
  }

  function init() {
    $("adminYear").textContent = new Date().getFullYear();
    if (!configReady()) $("loginError").textContent = "Setup incomplete. Add the project URL and public key in config.js.";
    if (configReady() && window.supabase?.createClient) {
      state.client = window.supabase.createClient(cfg.supabaseUrl, ANON_KEY, {
        global: { fetch: (input, init) => fetchWithTimeout(input, init, 20000) },
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
    } else {
      $("adminLoginBtn").disabled = true;
    }

    $("adminLoginForm").addEventListener("submit", signIn);
    $("adminLogoutBtn").addEventListener("click", signOut);
    $("adminRefreshBtn").addEventListener("click", async () => {
      try { await loadDashboardData(true); showToast("Dashboard refreshed."); }
      catch (error) { showToast(error.message, true); }
    });
    document.querySelectorAll(".admin-tab").forEach((tab) => tab.addEventListener("click", () => switchTab(tab.dataset.tab)));
    $("applyFiltersBtn").addEventListener("click", () => loadFileHistory().catch((error) => showToast(error.message, true)));
    $("adminLoadMoreBtn").addEventListener("click", loadMoreAdminFiles);
    $("adminSearch").addEventListener("keydown", (event) => { if (event.key === "Enter") loadFileHistory().catch((error) => showToast(error.message, true)); });
    $("backupBtn").addEventListener("click", downloadBackup);
    $("clearAllBtn").addEventListener("click", () => {
      $("clearPhrase").value = "";
      $("confirmClearBtn").disabled = true;
      $("clearConfirm").hidden = false;
      $("clearPhrase").focus();
    });
    $("clearPhrase").addEventListener("input", () => { $("confirmClearBtn").disabled = $("clearPhrase").value.trim() !== "DELETE ALL"; });
    const closeClear = () => { $("clearConfirm").hidden = true; };
    $("closeClearConfirm").addEventListener("click", closeClear);
    $("cancelClearBtn").addEventListener("click", closeClear);
    $("confirmClearBtn").addEventListener("click", async () => {
      if ($("clearPhrase").value.trim() !== "DELETE ALL") return;
      closeClear();
      try {
        const result = await withProgress("Clearing all stored files", () => api("admin-clear-files"), "Deleting file objects and history in batches…");
        await loadDashboardData(true);
        if (result.ok) showToast(`All ${result.deleted} file(s) were permanently deleted.`);
        else showToast(`${result.deleted} of ${result.requested} deleted. Some items need attention: ${(result.failures || []).join("; ")}`, true);
      } catch (error) { showToast(error.message, true); }
    });
    $("addKeyBtn").addEventListener("click", () => openKeyDialog());
    $("keyForm").addEventListener("submit", saveKey);
    document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => $(button.dataset.close).close()));
    saveSetting($("maxFileForm"), "max_file_size_bytes", "maxFileSize", 1048576, 50);
    saveSetting($("storageLimitForm"), "storage_soft_limit_bytes", "storageLimit", 1073741824, 1000);

    if (state.client) {
      state.client.auth.getSession().then(async ({ data }) => {
        if (!data.session) return;
        state.session = data.session;
        try {
          await api("admin-authorize");
          $("adminLoginSection").hidden = true;
          $("adminDashboard").hidden = false;
          await loadDashboardData(true);
        } catch (error) {
          try { void state.client.auth.signOut({ scope: "local" }).catch(() => {}); } catch { /* no-op */ }
          state.session = null;
          $("loginError").textContent = error?.message || "Your previous session is no longer authorized. Please sign in again.";
        }
      });
      state.client.auth.onAuthStateChange((_event, session) => { state.session = session; });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
