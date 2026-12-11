/* ============================================================================
   S FILE PROJECT — USER PORTAL
   Main user-facing features: access-key gate, search, filters, upload, preview,
   download, refresh, install prompt and visible loading progress.
   ============================================================================ */
(() => {
  "use strict";

  const cfg = window.S_FILE_CONFIG || {};
  const API_URL = `${String(cfg.supabaseUrl || "").replace(/\/$/, "")}/functions/v1/${cfg.functionName || "s-file-api"}`;
  const ANON_KEY = cfg.supabaseAnonKey || "";
  const SESSION_KEY = "sfile_portal_key";
  const $ = (id) => document.getElementById(id);
  const state = { portalKey: "", files: [], deferredInstallPrompt: null, searchTimer: null, busy: false, hasMore: false, summary: null };

  const accessGate = $("accessGate");
  const userPortal = $("userPortal");
  const fileList = $("fileList");
  const progressOverlay = $("progressOverlay");

  function configReady() {
    return API_URL.startsWith("https://") && ANON_KEY && !cfg.supabaseUrl.includes("PASTE_") && !ANON_KEY.includes("PASTE_");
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

  function formatDate(value, includeTime = true) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, includeTime
      ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
      : { day: "2-digit", month: "short", year: "numeric" }).format(date);
  }

  function showToast(message, isError = false) {
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " error" : ""}`;
    toast.textContent = message;
    $("toastRegion").append(toast);
    window.setTimeout(() => toast.remove(), 3800);
  }

  function setProgress(percent, title, message) {
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    $("progressPercent").textContent = `${value}%`;
    $("progressBar").style.width = `${value}%`;
    if (title) $("progressTitle").textContent = title;
    if (message) $("progressMessage").textContent = message;
  }

  async function withProgress(title, task, message = "Please keep this page open.") {
    if (state.busy) return task();
    state.busy = true;
    progressOverlay.hidden = false;
    setProgress(0, title, message);
    let progress = 4;
    const timer = window.setInterval(() => {
      progress = Math.min(92, progress + Math.max(1, (94 - progress) * 0.075));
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
      progressOverlay.hidden = true;
      state.busy = false;
    }
  }

  async function api(action, data = {}) {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: ANON_KEY },
      body: JSON.stringify({ action, ...data })
    });
    let result;
    try { result = await response.json(); } catch { throw new Error("The server returned an unreadable response."); }
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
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

  function getFilteredFiles() {
    const type = $("typeFilter").value;
    const range = $("dateFilter").value;
    const now = Date.now();
    return state.files.filter((file) => {
      const kind = classifyFile(file).kind;
      if (type === "pdf" && kind !== "pdf") return false;
      if (type === "image" && kind !== "image") return false;
      if (type === "excel" && kind !== "excel") return false;
      if (type === "document" && kind !== "doc") return false;
      if (type === "other" && !["other"].includes(kind)) return false;
      if (range !== "all") {
        const days = range === "today" ? 1 : Number(range);
        const uploaded = new Date(file.uploaded_at).getTime();
        const start = new Date();
        if (range === "today") start.setHours(0, 0, 0, 0);
        else start.setTime(now - days * 86400000);
        if (!Number.isFinite(uploaded) || uploaded < start.getTime()) return false;
      }
      return true;
    });
  }

  function makeFileCell(primary, secondary = "") {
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

  function renderFiles() {
    const rows = getFilteredFiles();
    fileList.replaceChildren();
    const totalFiles = Number(state.summary?.total_files ?? state.files.length);
    const totalBytes = Number(state.summary?.total_bytes ?? state.files.reduce((sum, file) => sum + Number(file.size_bytes || 0), 0));
    const latestAt = state.summary?.latest_upload || state.files[0]?.uploaded_at;
    $("userFileCount").textContent = totalFiles.toLocaleString();
    $("userStorage").textContent = formatBytes(totalBytes);
    $("latestActivity").textContent = latestAt ? formatDate(latestAt, false) : "No files yet";
    $("listCount").textContent = `Showing ${rows.length} of ${state.files.length}${state.hasMore ? "+" : ""} loaded files`;
    $("loadMoreBtn").hidden = !state.hasMore;

    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const icon = document.createElement("div");
      icon.className = "empty-icon";
      icon.textContent = "▤";
      const strong = document.createElement("strong");
      strong.textContent = state.files.length ? "No matching files" : "No files have been shared yet";
      const text = document.createElement("span");
      text.textContent = state.files.length ? "Try changing your search or filters." : "Be the first to add a file to this shared space.";
      empty.append(icon, strong, text);
      fileList.append(empty);
      return;
    }

    for (const file of rows) {
      const type = classifyFile(file);
      const row = document.createElement("article");
      row.className = "file-row";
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
      const textWrap = document.createElement("div");
      textWrap.className = "file-main-text";
      const name = document.createElement("strong");
      name.title = file.original_name;
      name.textContent = file.original_name;
      const desc = document.createElement("small");
      desc.textContent = file.description || "No description provided";
      textWrap.append(name, desc);
      main.append(icon, textWrap);

      const sender = makeFileCell(file.sender_name || "Unknown", "Sender");
      const size = makeFileCell(formatBytes(file.size_bytes));
      const date = makeFileCell(formatDate(file.uploaded_at), "Uploaded");
      const actions = document.createElement("div");
      actions.className = "file-actions";
      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "icon-btn";
      previewBtn.title = "Preview file";
      previewBtn.setAttribute("aria-label", `Preview ${file.original_name}`);
      previewBtn.textContent = "◉";
      previewBtn.addEventListener("click", () => previewFile(file));
      const downloadBtn = document.createElement("button");
      downloadBtn.type = "button";
      downloadBtn.className = "icon-btn";
      downloadBtn.title = "Download file";
      downloadBtn.setAttribute("aria-label", `Download ${file.original_name}`);
      downloadBtn.textContent = "↓";
      downloadBtn.addEventListener("click", () => downloadFile(file));
      actions.append(previewBtn, downloadBtn);
      row.append(main, sender, size, date, actions);
      fileList.append(row);
    }
  }

  async function refreshFiles(showLoader = true) {
    const search = $("searchInput").value.trim();
    const load = async () => {
      const [result, summaryResult] = await Promise.all([
        api("list-files", { portalKey: state.portalKey, search, offset: 0, limit: 500 }),
        api("portal-summary", { portalKey: state.portalKey })
      ]);
      state.files = result.files || [];
      state.summary = summaryResult.summary || null;
      state.hasMore = state.files.length === 500;
      renderFiles();
    };
    if (showLoader) await withProgress("Refreshing file history", load, "Fetching the latest shared files…");
    else await load();
  }

  async function refreshLiveFiles() {
    if (!state.portalKey || userPortal.hidden || document.hidden || state.busy) return;
    try {
      $("liveStatusLabel").textContent = "Syncing…";
      const [result, summaryResult] = await Promise.all([
        api("list-files", {
          portalKey: state.portalKey,
          search: $("searchInput").value.trim(),
          offset: 0,
          limit: 500,
          includePreviews: false
        }),
        api("portal-summary", { portalKey: state.portalKey })
      ]);
      state.summary = summaryResult.summary || state.summary;
      const previous = new Map(state.files.map((file) => [file.id, file]));
      const fresh = result.files || [];
      // Treat the server response as authoritative so files deleted by an
      // administrator disappear from this portal on the next live refresh.
      // Reuse existing signed thumbnails to avoid issuing a new URL each poll.
      state.files = fresh.map((file) => ({
        ...file,
        preview_url: previous.get(file.id)?.preview_url || file.preview_url
      }));
      state.hasMore = fresh.length === 500;
      renderFiles();
      $("liveStatusLabel").textContent = "Live Portal";
    } catch {
      $("liveStatusLabel").textContent = "Reconnecting…";
    }
  }

  async function loadMoreFiles() {
    if (!state.hasMore) return;
    try {
      await withProgress("Loading more files", async () => {
        const result = await api("list-files", {
          portalKey: state.portalKey,
          search: $("searchInput").value.trim(),
          offset: state.files.length,
          limit: 500
        });
        const next = result.files || [];
        state.files.push(...next);
        state.hasMore = next.length === 500;
        renderFiles();
      }, "Loading the next page of file history…");
    } catch (error) { showToast(error.message, true); }
  }

  async function enterPortal(key) {
    await withProgress("Checking access key", async () => {
      await api("verify-key", { portalKey: key });
      state.portalKey = key;
      sessionStorage.setItem(SESSION_KEY, key);
      accessGate.hidden = true;
      userPortal.hidden = false;
      await refreshFiles(false);
    }, "Verifying your access and loading the portal…");
  }

  function lockPortal() {
    state.portalKey = "";
    state.files = [];
    sessionStorage.removeItem(SESSION_KEY);
    userPortal.hidden = true;
    accessGate.hidden = false;
    $("portalKey").value = "";
    $("accessError").textContent = "";
    renderFiles();
  }

  async function previewFile(file) {
    try {
      const result = await withProgress("Preparing file preview", () => api("file-link", {
        portalKey: state.portalKey, fileId: file.id, download: false
      }), "Creating a secure preview link…");
      const body = $("previewBody");
      body.replaceChildren();
      $("previewTitle").textContent = file.original_name;
      const mime = String(file.mime_type || "").toLowerCase();
      if (mime.startsWith("image/")) {
        const image = document.createElement("img");
        image.src = result.signedUrl;
        image.alt = file.original_name;
        body.append(image);
      } else if (mime === "application/pdf" || file.original_name.toLowerCase().endsWith(".pdf")) {
        const frame = document.createElement("iframe");
        frame.src = result.signedUrl;
        frame.title = file.original_name;
        body.append(frame);
      } else {
        const placeholder = document.createElement("div");
        placeholder.className = "preview-placeholder";
        placeholder.textContent = "A browser preview is not available for this file type. Use Download File to open it on your device.";
        body.append(placeholder);
      }
      const download = await api("file-link", { portalKey: state.portalKey, fileId: file.id, download: true });
      $("previewDownload").href = download.signedUrl;
      $("previewDownload").download = file.original_name;
      $("previewDialog").showModal();
    } catch (error) { showToast(error.message, true); }
  }

  async function downloadFile(file) {
    try {
      const result = await withProgress("Preparing download", () => api("file-link", {
        portalKey: state.portalKey, fileId: file.id, download: true
      }), "Creating a secure download link…");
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

  function uploadToSignedUrl(signedUrl, file) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      // Match the Supabase signed-upload request format while using XHR so the
      // browser can report actual bytes sent for the 0–100% progress bar.
      formData.append("cacheControl", "3600");
      formData.append("", file, file.name);
      xhr.open("PUT", signedUrl, true);
      xhr.setRequestHeader("apikey", ANON_KEY);
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.min(94, (event.loaded / event.total) * 94);
          setProgress(percent, "Uploading your file", `${formatBytes(event.loaded)} of ${formatBytes(event.total)} uploaded…`);
        }
      };
      xhr.upload.onload = () => setProgress(95, "Saving file history", "Upload received. Verifying the stored file…");
      xhr.onerror = () => reject(new Error("Network error while uploading. Please check your connection and try again."));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
          return;
        }
        let message = `Storage upload failed (${xhr.status}).`;
        try {
          const response = JSON.parse(xhr.responseText || "{}");
          message = response.message || response.error || message;
        } catch { /* Use the generic upload error. */ }
        reject(new Error(message));
      };
      xhr.send(formData);
    });
  }

  async function handleUpload(event) {
    event.preventDefault();
    const file = $("fileInput").files[0];
    const senderName = $("senderName").value.trim();
    const description = $("fileDescription").value.trim();
    $("uploadError").textContent = "";
    if (!file) { $("uploadError").textContent = "Please choose a file."; return; }
    if (!senderName) { $("uploadError").textContent = "Please enter your name."; return; }

    let uploadId = "";
    progressOverlay.hidden = false;
    setProgress(0, "Preparing secure upload", "Checking the access key and file size…");
    state.busy = true;
    $("uploadSubmit").disabled = true;
    try {
      const reservation = await api("prepare-upload", {
        portalKey: state.portalKey,
        fileName: file.name,
        senderName,
        description,
        sizeBytes: file.size,
        mimeType: file.type || "application/octet-stream"
      });
      uploadId = reservation.uploadId;
      setProgress(2, "Uploading your file", "Secure upload link created. Starting transfer…");
      await uploadToSignedUrl(reservation.signedUrl, file);
      setProgress(96, "Saving file history", "Verifying the stored object and saving file details…");
      const result = await api("complete-upload", { portalKey: state.portalKey, uploadId });
      uploadId = "";
      setProgress(100, "Upload complete", "Your file is now available in the shared portal.");
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      $("uploadDialog").close();
      $("uploadForm").reset();
      $("selectedFileName").textContent = "Click to browse or drop a file here";
      $("selectedFileMeta").textContent = "Any file type · Maximum size set by administrator";
      await refreshFiles(false);
      showToast(`${result.file?.original_name || "File"} uploaded successfully.`);
    } catch (error) {
      $("uploadError").textContent = error.message;
      showToast(error.message, true);
      if (uploadId) {
        setProgress(97, "Cleaning up upload", "Removing an incomplete upload reservation…");
        await api("cancel-upload", { portalKey: state.portalKey, uploadId }).catch(() => {});
      }
    } finally {
      progressOverlay.hidden = true;
      state.busy = false;
      $("uploadSubmit").disabled = false;
    }
  }

  function setupInstall() {
    const button = $("installBtn");
    const isInstalled = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    button.hidden = isInstalled;
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.deferredInstallPrompt = event;
      button.hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      state.deferredInstallPrompt = null;
      button.hidden = true;
      showToast("S File Project installed successfully.");
    });
    button.addEventListener("click", async () => {
      if (state.deferredInstallPrompt) {
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        return;
      }
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      $("installHelpText").textContent = isIOS
        ? "In Safari, tap Share, then choose ‘Add to Home Screen’. Follow the prompts to install the app."
        : "Open your browser menu and choose ‘Install app’ or ‘Add to Home Screen’. Some browsers only support manual installation.";
      $("installHelp").hidden = false;
    });
  }

  function setupPWA() {
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      window.addEventListener("load", async () => {
        try {
          const registration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
          await registration.update();
        } catch (error) {
          console.warn("S File Project service worker registration failed:", error);
        }
      });
    }
  }

  function init() {
    $("currentYear").textContent = new Date().getFullYear();
    setupInstall();
    setupPWA();

    if (!configReady()) {
      $("accessError").textContent = "Portal setup is incomplete. The administrator must add the project URL and public key in config.js.";
    }

    $("accessForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!configReady()) return;
      const key = $("portalKey").value.trim();
      $("accessError").textContent = "";
      try { await enterPortal(key); }
      catch (error) { $("accessError").textContent = error.message; }
    });

    $("toggleKeyVisibility").addEventListener("click", () => {
      const field = $("portalKey");
      field.type = field.type === "password" ? "text" : "password";
      $("toggleKeyVisibility").textContent = field.type === "password" ? "Show" : "Hide";
    });
    $("refreshBtn").addEventListener("click", async () => {
      try { await refreshFiles(true); showToast("File history refreshed."); }
      catch (error) { showToast(error.message, true); }
    });
    $("lockBtn").addEventListener("click", lockPortal);
    $("addFileBtn").addEventListener("click", () => {
      $("uploadError").textContent = "";
      $("uploadDialog").showModal();
    });
    $("uploadForm").addEventListener("submit", handleUpload);
    $("fileInput").addEventListener("change", () => {
      const file = $("fileInput").files[0];
      if (!file) return;
      $("selectedFileName").textContent = file.name;
      $("selectedFileMeta").textContent = `${formatBytes(file.size)} · ${file.type || "Unknown file type"}`;
    });
    const dropZone = document.querySelector(".drop-zone");
    ["dragenter", "dragover"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.add("dragover");
    }));
    ["dragleave", "drop"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.remove("dragover");
    }));
    dropZone.addEventListener("drop", (event) => {
      const files = event.dataTransfer?.files;
      if (!files?.length) return;
      $("fileInput").files = files;
      $("fileInput").dispatchEvent(new Event("change", { bubbles: true }));
    });
    $("searchInput").addEventListener("input", () => {
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(async () => {
        try { await refreshFiles(true); } catch (error) { showToast(error.message, true); }
      }, 350);
    });
    $("typeFilter").addEventListener("change", renderFiles);
    $("dateFilter").addEventListener("change", renderFiles);
    $("loadMoreBtn").addEventListener("click", loadMoreFiles);

    document.querySelectorAll("[data-close]").forEach((button) => {
      button.addEventListener("click", () => $(button.dataset.close).close());
    });
    $("closeInstallHelp").addEventListener("click", () => { $("installHelp").hidden = true; });
    $("installHelpOkay").addEventListener("click", () => { $("installHelp").hidden = true; });

    // Poll for uploads/deletions from other users every 25 seconds while the portal is visible.
    window.setInterval(refreshLiveFiles, 25000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !userPortal.hidden) refreshLiveFiles();
    });

    // Restore only this tab's temporary access key. It is not written to localStorage.
    const savedKey = sessionStorage.getItem(SESSION_KEY);
    if (savedKey && configReady()) {
      enterPortal(savedKey).catch(() => {
        sessionStorage.removeItem(SESSION_KEY);
        state.portalKey = "";
        accessGate.hidden = false;
        userPortal.hidden = true;
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
