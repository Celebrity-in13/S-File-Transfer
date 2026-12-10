/* Admin console: settings, storage details, complete history and safe file maintenance. */
import { supabase, adminAccountEmail, adminLoginId } from "./backend.js";
import { $, escapeHtml, prettySize, prettyDate, fileCategory, fileTag, toast, setStatus, showError, startLoading } from "./common.js";

const BUCKET = "shared-files";
const ZIP_MEMORY_LIMIT = 750 * 1024 * 1024;
const PAGE_SIZE = 50;
let allFiles = [], settings = {}, fields = [], activity = [], storage = null, page = 0, previewRender = 0;

function setting(key, fallback) {
  return settings[key] === undefined || settings[key] === null || settings[key] === "" ? fallback : settings[key];
}
async function readRows(table, configure) {
  let offset = 0, result = [];
  while (true) {
    let query = supabase.from(table).select("*");
    if (configure) query = configure(query);
    const response = await query.range(offset, offset + 999);
    if (response.error) throw response.error;
    result = result.concat(response.data || []);
    if (!response.data || response.data.length < 1000) return result;
    offset += 1000;
  }
}
async function verifyAdmin() {
  const userResult = await supabase.auth.getUser();
  if (!userResult.data.user || userResult.error) return false;
  const response = await supabase.from("profiles").select("role").eq("id", userResult.data.user.id).single();
  if (response.error || response.data.role !== "admin") {
    await supabase.auth.signOut();
    return false;
  }
  return true;
}
function setNotice(message, type) {
  const el = $("adminNotice");
  if (!message) { el.classList.add("hidden"); el.textContent = ""; return; }
  el.textContent = message;
  el.className = "admin-notice" + (type ? " " + type : "");
  el.classList.remove("hidden");
}
async function loadAll(showProgress = false) {
  const loader = showProgress ? startLoading("Refreshing your admin workspace…") : null;
  try {
    const [fileRows, settingRows, customRows, logRows] = await Promise.all([
      readRows("files", (q) => q.eq("deleted", false).order("created_at", { ascending: false })),
      supabase.from("app_settings").select("key,value"),
      supabase.from("custom_fields").select("*").order("sort_order"),
      readRows("activity_logs", (q) => q.order("created_at", { ascending: false }))
    ]);
    if (settingRows.error) throw settingRows.error;
    if (customRows.error) throw customRows.error;
    allFiles = fileRows;
    settings = Object.fromEntries((settingRows.data || []).map((x) => [x.key, x.value]));
    fields = customRows.data || [];
    activity = logRows;
    const storageResult = await supabase.functions.invoke("storage-overview");
    storage = storageResult.error ? null : storageResult.data;
    setNotice(storageResult.error ? "Live storage details are not available yet. Deploy the storage-overview function from the setup guide." : "", storageResult.error ? "" : "");
    renderOverview();
    renderSettings();
    renderFields();
    renderHistory();
    renderActivity();
    $("lastUpdated").textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (loader) loader.finish("Dashboard refreshed");
  } catch (error) {
    if (loader) loader.finish("Refresh stopped");
    throw error;
  }
}
function activityFor(fileId) {
  return activity.find((entry) => Array.isArray(entry.file_ids) && entry.file_ids.includes(fileId));
}
function localDateKey(value) {
  const d = new Date(value);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function storageNumbers() {
  const exactBytes = Number(storage?.total_bytes || 0);
  const configuredMb = Number(setting("storage_capacity_mb", 5120));
  const capacityBytes = configuredMb * 1048576;
  return { exactBytes, capacityBytes, remainingBytes: Math.max(0, capacityBytes - exactBytes), ratio: capacityBytes ? Math.min(100, exactBytes / capacityBytes * 100) : 0 };
}
function renderOverview() {
  const usage = storageNumbers();
  $("aTotalFiles").textContent = allFiles.length.toLocaleString();
  $("aStorageUsed").textContent = prettySize(usage.exactBytes);
  $("aStorageObjects").textContent = (storage?.object_count || 0).toLocaleString() + " stored objects";
  const today = localDateKey(Date.now());
  $("aToday").textContent = allFiles.filter((file) => localDateKey(file.created_at) === today).length.toLocaleString();
  const active = setting("portal_enabled", true) !== false;
  $("aPortalState").textContent = active ? "Active" : "Paused";
  $("aAccessNote").textContent = active ? "Shared access key enabled" : "New portal sign-ins paused";
  $("portalStatusBadge").classList.toggle("paused", !active);
  $("portalStatusBadge").innerHTML = "<i></i> Portal " + (active ? "active" : "paused");
  $("storageUsedBig").textContent = prettySize(usage.exactBytes);
  $("storageCapacity").textContent = prettySize(usage.capacityBytes);
  $("storageAvailable").textContent = prettySize(usage.remainingBytes);
  $("storageFileCount").textContent = (storage?.object_count || 0).toLocaleString();
  $("storageMeterBar").style.width = usage.ratio.toFixed(1) + "%";
  $("storageBuckets").innerHTML = (storage?.buckets || []).map((bucket) => '<div class="storage-bucket-row"><span><strong>' + escapeHtml(bucket.name) + '</strong><small>' + Number(bucket.object_count || 0).toLocaleString() + ' objects · ' + (bucket.public ? "Public" : "Private") + ' · Item limit ' + (bucket.file_size_limit ? prettySize(bucket.file_size_limit) : "None") + '</small></span><strong>' + prettySize(bucket.bytes || 0) + '</strong></div>').join("");
  const recent = allFiles.slice(0, 6);
  $("recentTable").innerHTML = recent.length
    ? '<table class="data-table"><thead><tr><th>File</th><th>Sender</th><th>Size</th><th>Received</th><th></th></tr></thead><tbody>' + recent.map((file) =>
        '<tr><td><strong>' + escapeHtml(file.original_name) + '</strong></td><td>' + escapeHtml(file.sender_name) + '</td><td>' + prettySize(file.size_bytes) + '</td><td>' + prettyDate(file.created_at) + '</td><td><button class="btn outline" data-goto="history" type="button">History</button></td></tr>'
      ).join("") + '</tbody></table>'
    : '<p class="muted small">New files will appear here after the first upload.</p>';
}
function filteredHistory() {
  const term = $("historySearch").value.trim().toLowerCase();
  const from = $("dateFrom").value, to = $("dateTo").value, category = $("historyType").value;
  return allFiles.filter((file) => {
    const extra = Object.values(file.extra_fields || {}).join(" ");
    const haystack = [file.original_name, file.sender_name, file.description, extra].join(" ").toLowerCase();
    const day = localDateKey(file.created_at);
    return (!term || haystack.includes(term)) && (!from || day >= from) && (!to || day <= to) &&
      (!category || fileCategory(file.original_name, file.mime_type) === category);
  });
}
async function signedUrl(file) {
  const result = await supabase.storage.from(BUCKET).createSignedUrl(file.storage_path, 300);
  if (result.error) throw result.error;
  return result.data.signedUrl;
}
async function renderHistory() {
  const renderId = ++previewRender;
  const matches = filteredHistory();
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  page = Math.max(0, Math.min(page, pages - 1));
  const visible = matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  $("historyCount").textContent = matches.length.toLocaleString() + " file" + (matches.length === 1 ? "" : "s") + " · Page " + (page + 1) + " of " + pages;
  $("historyPrev").disabled = page === 0;
  $("historyNext").disabled = page >= pages - 1;
  if (!visible.length) {
    $("historyRows").innerHTML = '<tr><td colspan="7" class="muted">No files match these filters.</td></tr>';
    return;
  }
  $("historyRows").innerHTML = visible.map((file) => {
    const record = activityFor(file.id);
    const device = file.device || record?.device || {};
    const model = device.model || device.platform || "Unknown device";
    const os = device.os || device.platform || "";
    const browser = device.browser || "Browser not reported";
    const ip = record?.ip_address || "Not available";
    return '<tr><td><div class="history-file"><span class="history-thumb" data-thumb="' + escapeHtml(file.id) + '">' + fileTag(file) + '</span><span><strong class="history-file-name" title="' + escapeHtml(file.original_name) + '">' + escapeHtml(file.original_name) + '</strong><small>' + escapeHtml(file.mime_type || "File") + '</small></span></div></td>' +
      '<td><span class="history-sender"><strong>' + escapeHtml(file.sender_name) + '</strong><small>' + escapeHtml(file.description || "No note") + '</small></span></td><td>' + prettySize(file.size_bytes) + '</td>' +
      '<td><span class="device-cell"><strong>' + escapeHtml(model) + '</strong><small>' + escapeHtml(os + (browser ? " · " + browser : "")) + '</small></span></td><td class="network-cell">' + escapeHtml(ip) + '</td><td>' + prettyDate(file.created_at) + '</td>' +
      '<td><div class="row-actions"><button class="row-action" data-preview="' + escapeHtml(file.id) + '" type="button">Preview</button><button class="row-action" data-download="' + escapeHtml(file.id) + '" type="button">Get</button><button class="row-action delete" data-delete="' + escapeHtml(file.id) + '" type="button">Delete</button></div></td></tr>';
  }).join("");
  const thumbs = visible.filter((f) => fileCategory(f.original_name, f.mime_type) === "image");
  const queue = [...thumbs];
  await Promise.all(Array.from({ length: Math.min(8, queue.length) }, async () => {
    while (queue.length) {
      const file = queue.shift();
      try {
        const url = await signedUrl(file);
        if (renderId !== previewRender) return;
        const box = $("historyRows").querySelector('[data-thumb="' + CSS.escape(file.id) + '"]');
        if (box) box.innerHTML = '<img src="' + escapeHtml(url) + '" alt="">';
      } catch {}
    }
  }));
}
function renderSettings() {
  $("maxFileMb").value = setting("max_file_mb", 50);
  $("maxFiles").value = setting("max_files_per_upload", 10);
  $("maxTotalMb").value = setting("max_total_mb", 200);
  $("storageCapacityMb").value = setting("storage_capacity_mb", 5120);
  $("allowedTypes").value = setting("allowed_extensions", "*");
  $("portalEnabled").value = String(setting("portal_enabled", true) !== false);
  $("logoUrl").value = setting("logo_url", "").startsWith("./assets/logo.svg") ? "" : setting("logo_url", "");
  $("adminLogo").src = setting("logo_url", "./assets/logo.svg");
}
function renderFields() {
  $("customFieldList").innerHTML = fields.length ? fields.map((field) =>
    '<div class="custom-field-row"><div><strong>' + escapeHtml(field.label) + '</strong><small>' +
    escapeHtml(field.field_type) + " · " + (field.required ? "Required" : "Optional") + " · " + (field.enabled ? "Shown on portal" : "Hidden") +
    '</small></div><div class="custom-field-actions"><button data-edit-field="' + escapeHtml(field.id) + '" type="button">Edit</button><button data-toggle-field="' + escapeHtml(field.id) + '" type="button">' + (field.enabled ? "Hide" : "Show") + '</button><button data-remove-field="' + escapeHtml(field.id) + '" type="button">Delete</button></div></div>'
  ).join("") : '<p class="muted small">No extra fields. Add one above whenever the upload form needs more context.</p>';
}
function renderActivity() {
  $("activityTable").innerHTML = activity.length ? '<table class="data-table"><thead><tr><th>Transfer</th><th>Network address</th><th>Device details</th><th>Files</th><th>Date & time</th></tr></thead><tbody>' +
    activity.map((entry) => {
      const d = entry.device || {};
      return '<tr><td><strong>' + escapeHtml(entry.event_type || "Transfer") + '</strong></td><td>' + escapeHtml(entry.ip_address || "Not available") + '</td><td>' +
        escapeHtml([d.model || d.platform || "Unknown device", d.os, d.browser].filter(Boolean).join(" · ")) +
        '<br><small>' + escapeHtml(d.user_agent || entry.user_agent || "") + '</small></td><td>' + (entry.file_ids || []).length + '</td><td>' + prettyDate(entry.created_at) + '</td></tr>';
    }).join("") + '</tbody></table>' : '<p class="muted small">No transfer records yet.</p>';
}
function switchTab(name) {
  document.querySelectorAll(".admin-tab").forEach((el) => el.classList.add("hidden"));
  $("tab-" + name).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((el) => el.classList.toggle("active", el.dataset.tab === name));
  const titles = { overview: "Overview", history: "File history", access: "Access key", settings: "Portal settings", fields: "Upload form", activity: "Device & IP log" };
  $("adminPageTitle").textContent = titles[name] || "Overview";
  $("adminSectionCrumb").textContent = name.toUpperCase();
  if (name === "history") renderHistory();
}
function saveJson(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function downloadFullBackup() {
  const used = allFiles.reduce((sum, f) => sum + Number(f.size_bytes || 0), 0);
  if (used > ZIP_MEMORY_LIMIT) throw new Error("The file archive is larger than this browser can safely bundle. Export the history and download files separately.");
  const loader = startLoading("Preparing your full backup…");
  try {
    const module = await import("https://esm.sh/jszip@3.10.1");
    const zip = new module.default();
    zip.file("file-history.json", JSON.stringify({ exported_at: new Date().toISOString(), files: allFiles, settings, custom_fields: fields }, null, 2));
    const folder = zip.folder("files");
    for (let i = 0; i < allFiles.length; i++) {
      const file = allFiles[i];
      $("loadingLabel").textContent = "Downloading file " + (i + 1) + " of " + allFiles.length + "…";
      const pct = Math.round(i / Math.max(1, allFiles.length) * 70);
      $("loadingBar").style.width = pct + "%"; $("loadingPercent").textContent = pct + "%";
      const response = await supabase.storage.from(BUCKET).download(file.storage_path);
      if (response.error) throw response.error;
      const directory = folder.folder(file.id);
      directory.file(file.original_name.replace(/[\\\\/:*?"<>|]/g, "_"), response.data);
    }
    $("loadingLabel").textContent = "Compressing the backup…";
    const blob = await zip.generateAsync({ type: "blob" }, (meta) => {
      const pct = 70 + Math.round(meta.percent * .3);
      $("loadingBar").style.width = pct + "%"; $("loadingPercent").textContent = pct + "%";
    });
    saveBlob(blob, "s-file-full-backup-" + new Date().toISOString().slice(0, 10) + ".zip");
    loader.finish("Backup ready");
  } catch (error) { loader.finish("Backup stopped"); throw error; }
}
async function signedDownload(file) {
  const response = await supabase.storage.from(BUCKET).download(file.storage_path);
  if (response.error) throw response.error;
  saveBlob(response.data, file.original_name);
}
async function preview(file) {
  if (!file) return;
  $("adminPreviewTitle").textContent = file.original_name;
  $("adminPreviewMeta").textContent = prettySize(file.size_bytes) + " · " + file.sender_name + " · " + prettyDate(file.created_at);
  const body = $("adminPreviewBody"); body.replaceChildren();
  const category = fileCategory(file.original_name, file.mime_type);
  if (["image","pdf","media"].includes(category)) {
    const url = await signedUrl(file);
    let element;
    if (category === "image") { element = document.createElement("img"); element.alt = file.original_name; }
    else if (category === "pdf") { element = document.createElement("iframe"); element.title = "PDF preview"; }
    else { element = document.createElement("video"); element.controls = true; }
    element.src = url; body.append(element);
  } else {
    body.innerHTML = '<div class="preview-placeholder"><div class="file-thumb">' + fileTag(file) + '</div><h3>Preview in another app</h3><p class="muted small">Download this file to open it with a compatible application.</p></div>';
  }
  $("adminPreviewDownload").onclick = () => signedDownload(file).catch((e) => toast("Download failed: " + e.message));
  $("adminPreviewDialog").showModal();
}
async function deleteFiles(ids) {
  const result = await supabase.functions.invoke("admin-delete-files", { body: ids.length ? { file_ids: ids } : { clear_all: true } });
  if (result.error) throw result.error;
  if (result.data?.error) throw new Error(result.data.error);
  await loadAll();
}
async function adminLogin(event) {
  event.preventDefault(); $("adminLoginError").textContent = "";
  const identity = $("adminId").value.trim();
  const email = identity.toLowerCase() === adminLoginId.toLowerCase() ? adminAccountEmail : identity;
  const loader = startLoading("Opening the admin workspace…");
  try {
    const response = await supabase.auth.signInWithPassword({ email, password: $("adminPassword").value });
    if (response.error) throw new Error("ID or password was not accepted.");
    if (!await verifyAdmin()) throw new Error("This account does not have administrator access.");
    $("adminLogin").classList.add("hidden"); $("adminApp").classList.remove("hidden");
    await loadAll();
    loader.finish("Workspace ready");
  } catch (error) {
    loader.finish("Sign-in stopped");
    showError("adminLoginError", error.message);
  }
}
$("adminLoginForm").addEventListener("submit", adminLogin);
$("adminLogout").addEventListener("click", async () => { await supabase.auth.signOut(); location.reload(); });
$("adminRefresh").addEventListener("click", () => loadAll(true).then(() => toast("Dashboard refreshed.")).catch((e) => toast("Refresh failed: " + e.message)));
document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => switchTab(button.dataset.tab)));
document.querySelectorAll("[data-goto]").forEach((button) => button.addEventListener("click", () => switchTab(button.dataset.goto)));
$("historySearch").addEventListener("input", () => { page = 0; renderHistory(); });
$("dateFrom").addEventListener("change", () => { page = 0; renderHistory(); });
$("dateTo").addEventListener("change", () => { page = 0; renderHistory(); });
$("historyType").addEventListener("change", () => { page = 0; renderHistory(); });
$("historyReset").addEventListener("click", () => { $("historySearch").value = ""; $("dateFrom").value = ""; $("dateTo").value = ""; $("historyType").value = ""; page = 0; renderHistory(); });
$("historyPrev").addEventListener("click", () => { if (page > 0) { page--; renderHistory(); } });
$("historyNext").addEventListener("click", () => { page++; renderHistory(); });
$("metadataBackupBtn").addEventListener("click", () => {
  saveJson({ exported_at: new Date().toISOString(), files: allFiles, settings, custom_fields: fields }, "s-file-history-" + new Date().toISOString().slice(0, 10) + ".json");
});
$("fullBackupBtn").addEventListener("click", () => downloadFullBackup().catch((e) => toast("Backup failed: " + e.message)));
$("historyRows").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-delete],[data-preview],[data-download]");
  if (!button) return;
  const file = allFiles.find((item) => item.id === button.dataset.delete || item.id === button.dataset.preview || item.id === button.dataset.download);
  if (!file) return;
  if (button.dataset.delete) {
    if (!confirm("Permanently delete " + file.original_name + " from the file store and history?")) return;
    button.disabled = true;
    try { await deleteFiles([file.id]); toast("File permanently deleted."); }
    catch (error) { button.disabled = false; toast("Delete failed: " + error.message); }
  } else if (button.dataset.preview) preview(file).catch((e) => toast("Preview failed: " + e.message));
  else signedDownload(file).catch((e) => toast("Download failed: " + e.message));
});
$("closeAdminPreview").addEventListener("click", () => $("adminPreviewDialog").close());
$("adminPreviewDialog").addEventListener("click", (event) => { if (event.target === $("adminPreviewDialog")) $("adminPreviewDialog").close(); });
$("clearFilesBtn").addEventListener("click", async () => {
  if (!allFiles.length) return toast("The library is already empty.");
  if (!confirm("Permanently clear every file and its history from storage? This cannot be undone.")) return;
  const loader = startLoading("Removing files from the library…");
  try { await deleteFiles([]); loader.finish("Library cleared"); toast("All shared files are permanently deleted."); }
  catch (error) { loader.finish("Clear stopped"); toast("Could not clear files: " + error.message); }
});
$("settingsForm").addEventListener("submit", async (event) => {
  event.preventDefault(); setStatus("settingsMessage", "");
  const values = {
    max_file_mb: Number($("maxFileMb").value),
    max_files_per_upload: Number($("maxFiles").value),
    max_total_mb: Number($("maxTotalMb").value),
    storage_capacity_mb: Number($("storageCapacityMb").value),
    allowed_extensions: $("allowedTypes").value.trim() || "*",
    portal_enabled: $("portalEnabled").value === "true",
    logo_url: $("logoUrl").value.trim() || "./assets/logo.svg"
  };
  if (values.max_total_mb < values.max_file_mb) return setStatus("settingsMessage", "Total upload size must be at least as large as one file.", "error");
  const logo = $("logoFile").files[0];
  if (logo) {
    if (logo.size > 5 * 1024 * 1024) return setStatus("settingsMessage", "Logo must be 5 MB or smaller.", "error");
    const ext = logo.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = "logos/" + crypto.randomUUID() + "." + ext;
    const upload = await supabase.storage.from("portal-assets").upload(path, logo, { contentType: logo.type, upsert: false });
    if (upload.error) return setStatus("settingsMessage", upload.error.message, "error");
    values.logo_url = supabase.storage.from("portal-assets").getPublicUrl(path).data.publicUrl;
  }
  try {
    for (const [key, value] of Object.entries(values)) {
      const response = await supabase.from("app_settings").upsert({ key, value }, { onConflict: "key" });
      if (response.error) throw response.error;
    }
    $("logoFile").value = "";
    setStatus("settingsMessage", "Portal settings saved.", "success");
    await loadAll();
    toast("Portal settings are live.");
  } catch (error) { setStatus("settingsMessage", error.message, "error"); }
});
$("accessForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const first = $("newPortalPassword").value, second = $("confirmPortalPassword").value;
  if (first !== second) return setStatus("accessMessage", "The access keys do not match.", "error");
  if (first.length < 10) return setStatus("accessMessage", "Use at least 10 characters.", "error");
  setStatus("accessMessage", "");
  const loader = startLoading("Updating the shared access key…");
  try {
    const result = await supabase.functions.invoke("admin-update-portal-password", { body: { password: first } });
    if (result.error) throw result.error;
    if (result.data?.error) throw new Error(result.data.error);
    $("accessForm").reset();
    loader.finish("Access key updated");
    setStatus("accessMessage", "The new access key is active for future sign-ins.", "success");
  } catch (error) {
    loader.finish("Update stopped");
    setStatus("accessMessage", error.message, "error");
  }
});
$("fieldForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const label = $("newFieldLabel").value.trim();
  const result = await supabase.from("custom_fields").insert({
    label, field_type: $("newFieldType").value, required: $("newFieldRequired").checked, enabled: true, sort_order: fields.length
  });
  if (result.error) return toast("Could not add field: " + result.error.message);
  event.target.reset();
  await loadAll();
  toast("Upload form field added.");
});
$("customFieldList").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-edit-field],[data-toggle-field],[data-remove-field]");
  if (!button) return;
  const field = fields.find((item) => item.id === button.dataset.editField || item.id === button.dataset.toggleField || item.id === button.dataset.removeField);
  if (!field) return;
  try {
    if (button.dataset.editField) {
      const label = prompt("Edit the upload field label:", field.label);
      if (label === null || !label.trim()) return;
      const result = await supabase.from("custom_fields").update({ label: label.trim() }).eq("id", field.id);
      if (result.error) throw result.error;
    } else if (button.dataset.toggleField) {
      const result = await supabase.from("custom_fields").update({ enabled: !field.enabled }).eq("id", field.id);
      if (result.error) throw result.error;
    } else {
      if (!confirm("Delete the upload field “" + field.label + "”? Saved file answers will remain in file history.")) return;
      const result = await supabase.from("custom_fields").delete().eq("id", field.id);
      if (result.error) throw result.error;
    }
    await loadAll();
    toast("Upload form updated.");
  } catch (error) { toast("Could not update field: " + error.message); }
});
(async () => {
  try {
    if (await verifyAdmin()) {
      $("adminLogin").classList.add("hidden"); $("adminApp").classList.remove("hidden");
      await loadAll();
    }
  } catch (error) { console.warn("Admin session was not restored.", error); }
})();
