/* User portal: shared-key sign-in, multi-file uploads and the live library. */
import { supabase, projectUrl, publicKey, portalAccountEmail } from "./backend.js";
import { $, escapeHtml, prettySize, prettyDate, fileCategory, fileTag, toast, setStatus, showError, startLoading, collectDeviceInfo, setupInstallButton } from "./common.js";

const BUCKET = "shared-files";
const ZIP_MEMORY_LIMIT = 750 * 1024 * 1024;
let allFiles = [], settings = {}, customFields = [], selectedFiles = [], liveChannel = null, refreshTimer = null, visibleFileLimit = 36, thumbObserver = null;

function setting(key, fallback) {
  return settings[key] === undefined || settings[key] === null || settings[key] === "" ? fallback : settings[key];
}
async function profile() {
  const result = await supabase.auth.getUser();
  if (!result.data.user || result.error) return null;
  const response = await supabase.from("profiles").select("role,display_name").eq("id", result.data.user.id).single();
  if (response.error) throw response.error;
  return { user: result.data.user, role: response.data.role };
}
async function rows(table, configure) {
  let start = 0, result = [];
  while (true) {
    let query = supabase.from(table).select("*");
    if (configure) query = configure(query);
    const page = await query.range(start, start + 999);
    if (page.error) throw page.error;
    result = result.concat(page.data || []);
    if (!page.data || page.data.length < 1000) return result;
    start += 1000;
  }
}
async function loadSettings() {
  const response = await supabase.from("app_settings").select("key,value");
  if (response.error) throw response.error;
  settings = Object.fromEntries((response.data || []).map((item) => [item.key, item.value]));
  $("storageLimit").textContent = Number(setting("max_file_mb", 50)) + " MB";
  const logo = setting("logo_url", "./assets/logo.svg");
  $("brandLogo").src = logo;
  $("gateLogo").src = logo;
}
async function loadFields() {
  const response = await supabase.from("custom_fields").select("id,label,field_type,required").eq("enabled", true).order("sort_order");
  if (response.error) throw response.error;
  customFields = response.data || [];
  $("customFields").innerHTML = customFields.map((field) => {
    const id = escapeHtml(field.id), label = escapeHtml(field.label);
    const required = field.required ? " required" : "";
    const control = field.field_type === "textarea"
      ? '<textarea id="custom-' + id + '" data-custom-id="' + id + '" maxlength="500" placeholder="Your answer"' + required + '></textarea>'
      : '<input id="custom-' + id + '" data-custom-id="' + id + '" type="' + (field.field_type === "date" ? "date" : "text") + '" maxlength="240" placeholder="Your answer"' + required + '>';
    return '<div class="field"><label for="custom-' + id + '">' + label + (field.required ? ' <span class="required-mark">*</span>' : '') + '</label>' + control + '</div>';
  }).join("");
}
async function loadFiles() {
  allFiles = await rows("files", (query) => query.eq("deleted", false).order("created_at", { ascending: false }));
  $("fileCount").textContent = allFiles.length.toLocaleString();
  renderFiles();
}
function currentList() {
  const term = $("searchInput").value.trim().toLowerCase(), category = $("typeFilter").value;
  const list = allFiles.filter((file) => {
    const extra = Object.values(file.extra_fields || {}).join(" ");
    const haystack = [file.original_name, file.sender_name, file.description, extra].join(" ").toLowerCase();
    return (!term || haystack.includes(term)) && (!category || fileCategory(file.original_name, file.mime_type) === category);
  });
  const sort = $("sortFilter").value;
  if (sort === "oldest") list.sort((a,b) => new Date(a.created_at) - new Date(b.created_at));
  if (sort === "name") list.sort((a,b) => a.original_name.localeCompare(b.original_name));
  if (sort === "largest") list.sort((a,b) => Number(b.size_bytes) - Number(a.size_bytes));
  return list;
}
function renderFiles() {
  const list = currentList();
  $("resultCount").textContent = list.length.toLocaleString();
  $("downloadVisibleBtn").disabled = !list.length;
  $("clearFiltersBtn").classList.toggle("hidden", !($("searchInput").value || $("typeFilter").value));
  const visible = list.slice(0, visibleFileLimit);
  $("fileGrid").innerHTML = visible.map((file) => {
    const category = fileCategory(file.original_name, file.mime_type);
    return '<article class="file-card"><div class="file-card-head"><div class="file-thumb" data-user-thumb="' + escapeHtml(file.id) + '">' + fileTag(file) + '</div><div class="file-copy"><strong class="file-title" title="' + escapeHtml(file.original_name) + '">' + escapeHtml(file.original_name) + '</strong><div class="file-sub">' + prettySize(file.size_bytes) + ' · ' + escapeHtml(category.toUpperCase()) + '</div></div></div>' +
      '<p class="file-desc">' + escapeHtml(file.description || "No note was added.") + '</p><div class="file-meta"><span>By ' + escapeHtml(file.sender_name) + '</span><span>' + prettyDate(file.created_at) + '</span></div>' +
      '<div class="file-actions"><button class="btn outline" data-preview="' + escapeHtml(file.id) + '" type="button">Preview</button><button class="btn primary" data-download="' + escapeHtml(file.id) + '" type="button">Download</button></div></article>';
  }).join("");
  $("loadMoreWrap").classList.toggle("hidden", visible.length >= list.length);
  $("loadMoreBtn").textContent = "Load more files (" + Math.min(36, list.length - visible.length) + " more)";
  $("emptyState").classList.toggle("hidden", list.length > 0);
  $("emptyTitle").textContent = allFiles.length ? "No matching files" : "The library is ready";
  $("emptyText").textContent = allFiles.length ? "Try a different search or filter." : "Share a file to start the collection.";
  observeImagePreviews(visible);
}
function observeImagePreviews(visibleFiles) {
  if (thumbObserver) thumbObserver.disconnect();
  const images = visibleFiles.filter((file) => fileCategory(file.original_name, file.mime_type) === "image");
  const apply = async (element) => {
    const file = allFiles.find((item) => item.id === element.dataset.userThumb);
    if (!file) return;
    try {
      const url = await signedUrl(file);
      if (!element.isConnected) return;
      element.innerHTML = '<img src="' + escapeHtml(url) + '" alt="' + escapeHtml(file.original_name) + '" loading="lazy">';
    } catch {}
  };
  if (!("IntersectionObserver" in window)) { images.slice(0, 8).forEach((file) => { const el = $("fileGrid").querySelector('[data-user-thumb="' + CSS.escape(file.id) + '"]'); if (el) apply(el); }); return; }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) { observer.unobserve(entry.target); apply(entry.target); }
  }, { rootMargin: "160px" });
  thumbObserver = observer;
  for (const file of images) { const el = $("fileGrid").querySelector('[data-user-thumb="' + CSS.escape(file.id) + '"]'); if (el) observer.observe(el); }
}
async function refreshPortal() {
  await Promise.all([loadSettings(), loadFields(), loadFiles()]);
}
function subscribeLive() {
  if (liveChannel) supabase.removeChannel(liveChannel);
  liveChannel = supabase.channel("s-file-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "files" }, () => loadFiles().catch((e) => toast("Could not refresh files: " + e.message)))
    .on("postgres_changes", { event: "*", schema: "public", table: "app_settings" }, () => loadSettings().catch(() => toast("Could not refresh portal settings.")))
    .on("postgres_changes", { event: "*", schema: "public", table: "custom_fields" }, () => loadFields().catch(() => toast("Could not refresh the upload form.")))
    .subscribe();
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => loadFiles().catch(() => {}), 45000);
}
async function signedUrl(file) {
  const result = await supabase.storage.from(BUCKET).createSignedUrl(file.storage_path, 300);
  if (result.error) throw result.error;
  return result.data.signedUrl;
}
function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function downloadOne(file) {
  if (!file) return;
  const result = await supabase.storage.from(BUCKET).download(file.storage_path);
  if (result.error) throw result.error;
  saveBlob(result.data, file.original_name);
}
async function preview(file) {
  if (!file) return;
  $("previewTitle").textContent = file.original_name;
  $("previewMeta").textContent = prettySize(file.size_bytes) + " · Shared by " + file.sender_name + " · " + prettyDate(file.created_at);
  const body = $("previewBody");
  body.replaceChildren();
  const category = fileCategory(file.original_name, file.mime_type);
  if (["image","pdf","media"].includes(category)) {
    const url = await signedUrl(file);
    let element;
    if (category === "image") { element = document.createElement("img"); element.alt = file.original_name; }
    else if (category === "pdf") { element = document.createElement("iframe"); element.title = "PDF preview"; }
    else { const ext = file.original_name.split(".").pop().toLowerCase(); element = document.createElement(["mp3","wav","m4a"].includes(ext) ? "audio" : "video"); element.controls = true; }
    element.src = url;
    body.append(element);
  } else {
    body.innerHTML = '<div class="preview-placeholder"><div class="file-thumb">' + fileTag(file) + '</div><h3>Preview in another app</h3><p class="muted small">Download this file to open it with a compatible application.</p></div>';
  }
  $("previewDownload").onclick = () => downloadOne(file).catch((e) => toast("Download failed: " + e.message));
  $("previewDialog").showModal();
}
async function downloadZip(fileList, filename) {
  const total = fileList.reduce((sum, file) => sum + Number(file.size_bytes || 0), 0);
  if (total > ZIP_MEMORY_LIMIT) throw new Error("This selection is too large to bundle in a browser. Download files individually.");
  const loading = startLoading("Preparing " + fileList.length + " files…");
  try {
    const module = await import("https://esm.sh/jszip@3.10.1");
    const zip = new module.default(), folder = zip.folder("S File Project");
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i], pct = Math.round(i / fileList.length * 80);
      $("loadingLabel").textContent = "Downloading file " + (i + 1) + " of " + fileList.length + "…";
      $("loadingBar").style.width = pct + "%"; $("loadingPercent").textContent = pct + "%";
      const result = await supabase.storage.from(BUCKET).download(file.storage_path);
      if (result.error) throw result.error;
      folder.file(String(i + 1).padStart(3, "0") + "-" + file.original_name.replace(/[\\\\/:*?"<>|]/g, "_"), result.data);
    }
    $("loadingLabel").textContent = "Building your download…";
    const blob = await zip.generateAsync({ type: "blob" }, (meta) => {
      const value = 80 + Math.round(meta.percent * .2);
      $("loadingBar").style.width = value + "%"; $("loadingPercent").textContent = value + "%";
    });
    saveBlob(blob, filename);
    loading.finish("Download ready");
  } catch (error) {
    loading.finish("Download stopped");
    throw error;
  }
}
function uploadObject(path, file, accessToken, onProgress) {
  return new Promise((resolve, reject) => {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const xhr = new XMLHttpRequest();
    xhr.open("POST", projectUrl + "/storage/v1/object/" + BUCKET + "/" + encodedPath);
    xhr.setRequestHeader("apikey", publicKey);
    xhr.setRequestHeader("Authorization", "Bearer " + accessToken);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded); };
    xhr.onerror = () => reject(new Error("Network connection interrupted during upload."));
    xhr.onabort = () => reject(new Error("Upload was cancelled."));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else { let message = "Upload failed (" + xhr.status + ")."; try { message = JSON.parse(xhr.responseText).message || message; } catch {} reject(new Error(message)); }
    };
    xhr.send(file);
  });
}
function mergeSelection(files) {
  const seen = new Set(selectedFiles.map((f) => [f.name, f.size, f.lastModified].join(":")));
  for (const file of files) {
    const key = [file.name, file.size, file.lastModified].join(":");
    if (!seen.has(key)) { seen.add(key); selectedFiles.push(file); }
  }
  drawQueue();
}
function drawQueue() {
  $("fileQueue").classList.toggle("hidden", !selectedFiles.length);
  $("selectedFiles").textContent = selectedFiles.length
    ? selectedFiles.length + " file" + (selectedFiles.length === 1 ? "" : "s") + " selected · " + prettySize(selectedFiles.reduce((n,f) => n + f.size, 0))
    : "Any file type supported by this portal";
  $("fileQueue").innerHTML = selectedFiles.map((file, index) =>
    '<div class="queue-row"><span class="queue-type">' + escapeHtml(fileTag({ original_name: file.name, mime_type: file.type })) + '</span><span class="queue-copy"><strong>' + escapeHtml(file.name) + '</strong><small>' + prettySize(file.size) + '</small></span><button class="queue-remove" data-remove-file="' + index + '" type="button" aria-label="Remove ' + escapeHtml(file.name) + '">×</button></div>'
  ).join("");
}
async function recordUpload(ids, device) {
  const session = await supabase.auth.getSession();
  if (!session.data.session) return;
  try {
    await fetch(projectUrl + "/functions/v1/log-event", {
      method: "POST",
      headers: { Authorization: "Bearer " + session.data.session.access_token, "Content-Type": "application/json", apikey: publicKey },
      body: JSON.stringify({ event_type: "upload", file_ids: ids, device })
    });
  } catch (error) { console.warn("Transfer log could not be sent.", error); }
}
async function submitUploads(event) {
  event.preventDefault();
  const maxBytes = Number(setting("max_file_mb", 50)) * 1048576;
  const maxCount = Number(setting("max_files_per_upload", 10));
  const maxTotal = Number(setting("max_total_mb", 200)) * 1048576;
  const total = selectedFiles.reduce((n, f) => n + f.size, 0);
  if (!selectedFiles.length) return setStatus("uploadStatus", "Choose at least one file.", "error");
  if (selectedFiles.length > maxCount) return setStatus("uploadStatus", "Choose no more than " + maxCount + " files at once.", "error");
  if (selectedFiles.some((f) => f.size > maxBytes)) return setStatus("uploadStatus", "Each file must be " + setting("max_file_mb",50) + " MB or smaller.", "error");
  if (total > maxTotal) return setStatus("uploadStatus", "The total upload must be " + setting("max_total_mb",200) + " MB or smaller.", "error");
  const allowed = String(setting("allowed_extensions","*")).split(",").map((x) => x.trim().toLowerCase());
  if (!allowed.includes("*") && selectedFiles.some((f) => !allowed.includes(f.name.split(".").pop().toLowerCase()))) return setStatus("uploadStatus", "One or more file types are not allowed.", "error");
  const sender = $("senderName").value.trim(), description = $("description").value.trim();
  if (!sender || !description) return setStatus("uploadStatus", "Add your name and a short note before uploading.", "error");
  const extras = {};
  for (const field of customFields) {
    const input = $("custom-" + field.id);
    if (field.required && !input.value.trim()) return setStatus("uploadStatus", "Complete the required field: " + field.label, "error");
    if (input.value.trim()) extras[field.id] = input.value.trim();
  }
  const sessionResult = await supabase.auth.getSession(), userResult = await supabase.auth.getUser();
  const session = sessionResult.data.session, user = userResult.data.user;
  if (!session || !user) return setStatus("uploadStatus", "Your session ended. Enter the access key again.", "error");
  const device = await collectDeviceInfo(), batchId = crypto.randomUUID();
  const chosen = [...selectedFiles], ids = [];
  let bytesDone = 0;
  $("uploadBtn").disabled = true; $("progressWrap").classList.remove("hidden"); setStatus("uploadStatus", "");
  $("progressBar").style.width = "0%"; $("progressPercent").textContent = "0%";
  try {
    for (let i = 0; i < chosen.length; i++) {
      const file = chosen[i], id = crypto.randomUUID();
      const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0,12) : "bin";
      const path = new Date().getFullYear() + "/" + id + "." + (ext || "bin");
      $("progressText").textContent = "Uploading " + (i + 1) + " of " + chosen.length + ": " + file.name;
      await uploadObject(path, file, session.access_token, (loaded) => {
        const pct = Math.min(99, Math.round((bytesDone + loaded) / total * 100));
        $("progressBar").style.width = pct + "%"; $("progressPercent").textContent = pct + "%";
      });
      const inserted = await supabase.from("files").insert({
        id, batch_id: batchId, storage_path: path, original_name: file.name, mime_type: file.type || "application/octet-stream",
        size_bytes: file.size, sender_name: sender, description, extra_fields: extras, uploader_id: user.id, device
      }).select("id").single();
      if (inserted.error) { await supabase.storage.from(BUCKET).remove([path]); throw inserted.error; }
      ids.push(inserted.data.id);
      bytesDone += file.size;
      const pct = Math.round(bytesDone / total * 100);
      $("progressBar").style.width = pct + "%"; $("progressPercent").textContent = pct + "%";
    }
    await recordUpload(ids, device);
    await loadFiles();
    $("uploadForm").reset(); selectedFiles = []; drawQueue();
    setStatus("uploadStatus", ids.length + " file" + (ids.length === 1 ? "" : "s") + " shared successfully.", "success");
    toast("Your files are now in the shared library.");
  } catch (error) {
    if (ids.length) {
      await recordUpload(ids, device);
      await loadFiles().catch(() => {});
      selectedFiles = chosen.slice(ids.length);
      drawQueue();
    }
    const prefix = ids.length ? ids.length + " file(s) finished before the next upload stopped. " : "";
    setStatus("uploadStatus", prefix + (error.message || "The upload could not be completed."), "error");
  } finally {
    $("uploadBtn").disabled = false;
    $("progressBar").style.width = "100%"; $("progressPercent").textContent = "100%"; $("progressText").textContent = "Transfer complete";
    setTimeout(() => $("progressWrap").classList.add("hidden"), 1800);
  }
}
async function unlock(password) {
  const login = await supabase.auth.signInWithPassword({ email: portalAccountEmail, password });
  if (login.error) throw new Error("That access key did not match. Check it and try again.");
  const current = await profile();
  if (!current || !["portal","admin"].includes(current.role)) {
    await supabase.auth.signOut();
    throw new Error("This account is not enabled for the file portal.");
  }
  await loadSettings();
  if (settings.portal_enabled === false) {
    await supabase.auth.signOut();
    throw new Error("The portal is temporarily paused by the administrator.");
  }
  $("gate").classList.add("hidden"); $("portal").classList.remove("hidden");
  await Promise.all([loadFields(), loadFiles()]);
  subscribeLive();
}
$("gateForm").addEventListener("submit", async (event) => {
  event.preventDefault(); $("gateError").textContent = "";
  const loader = startLoading("Opening the shared library…");
  try { await unlock($("gatePassword").value); loader.finish("Your files are ready"); }
  catch (error) { loader.finish("Could not open the portal"); showError("gateError", error.message); }
});
$("revealKey").addEventListener("click", () => {
  const input = $("gatePassword"), show = input.type === "password";
  input.type = show ? "text" : "password"; $("revealKey").textContent = show ? "Hide" : "Show";
});
$("logoutBtn").addEventListener("click", async () => { await supabase.auth.signOut(); location.reload(); });
$("refreshBtn").addEventListener("click", async () => {
  const loader = startLoading("Refreshing the shared library…");
  try { await refreshPortal(); loader.finish("File list refreshed"); toast("Everything is up to date."); }
  catch (error) { loader.finish("Refresh stopped"); toast("Could not refresh: " + error.message); }
});
$("searchInput").addEventListener("input", () => { visibleFileLimit = 36; renderFiles(); });
$("typeFilter").addEventListener("change", () => { visibleFileLimit = 36; renderFiles(); });
$("sortFilter").addEventListener("change", () => { visibleFileLimit = 36; renderFiles(); });
$("clearFiltersBtn").addEventListener("click", () => { $("searchInput").value = ""; $("typeFilter").value = ""; visibleFileLimit = 36; renderFiles(); });
$("loadMoreBtn").addEventListener("click", () => { visibleFileLimit += 36; renderFiles(); });
$("browseFiles").addEventListener("click", () => $("fileInput").click());
$("dropzone").addEventListener("click", (event) => { if (!event.target.closest("button")) $("fileInput").click(); });
$("dropzone").addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); $("fileInput").click(); } });
$("fileInput").addEventListener("change", () => { mergeSelection([...$("fileInput").files]); $("fileInput").value = ""; });
$("fileQueue").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-file]");
  if (button) { selectedFiles.splice(Number(button.dataset.removeFile), 1); drawQueue(); }
});
$("dropzone").addEventListener("dragover", (event) => { event.preventDefault(); $("dropzone").classList.add("dragover"); });
$("dropzone").addEventListener("dragleave", () => $("dropzone").classList.remove("dragover"));
$("dropzone").addEventListener("drop", (event) => { event.preventDefault(); $("dropzone").classList.remove("dragover"); mergeSelection([...event.dataTransfer.files]); });
$("uploadForm").addEventListener("submit", submitUploads);
$("fileGrid").addEventListener("click", (event) => {
  const previewButton = event.target.closest("[data-preview]"), downloadButton = event.target.closest("[data-download]");
  if (previewButton) preview(allFiles.find((file) => file.id === previewButton.dataset.preview)).catch((e) => toast("Preview could not be opened: " + e.message));
  if (downloadButton) downloadOne(allFiles.find((file) => file.id === downloadButton.dataset.download)).catch((e) => toast("Download failed: " + e.message));
});
$("closePreview").addEventListener("click", () => $("previewDialog").close());
$("previewDialog").addEventListener("click", (event) => { if (event.target === $("previewDialog")) $("previewDialog").close(); });
$("downloadVisibleBtn").addEventListener("click", async () => {
  try { await downloadZip(currentList(), "s-file-shared-files.zip"); }
  catch (error) { toast("Bundle could not be prepared: " + error.message); }
});
$("searchInput").addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("searchInput").focus(); }
});
setupInstallButton();
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
(async () => {
  try {
    const current = await profile();
    if (!current || !["portal","admin"].includes(current.role)) return;
    const loader = startLoading("Getting your files ready…");
    await loadSettings();
    if (settings.portal_enabled === false) { await supabase.auth.signOut(); loader.finish("Portal paused"); return; }
    $("gate").classList.add("hidden"); $("portal").classList.remove("hidden");
    await Promise.all([loadFields(), loadFiles()]);
    subscribeLive(); loader.finish("Your files are ready");
  } catch (error) { console.warn("The saved sign-in could not be restored.", error); }
})();
