
/* Small shared helpers keep formatting and install behavior consistent across pages. */
export const $ = (id) => document.getElementById(id);
export const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const prettySize = (bytes = 0) => {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + " MB";
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + " GB";
};
export const prettyDate = (value) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const dateStamp = (value) => new Date(value).toLocaleDateString();
export const extensionOf = (name = "") => name.includes(".") ? name.split(".").pop().toLowerCase() : "";
export function fileCategory(name = "", mime = "") {
  const ext = extensionOf(name);
  if (mime.startsWith("image/") || ["png","jpg","jpeg","gif","webp","svg","heic","avif"].includes(ext)) return "image";
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (["xls","xlsx","csv","ods"].includes(ext)) return "spreadsheet";
  if (["doc","docx","txt","rtf","ppt","pptx","odt","odp"].includes(ext)) return "document";
  if (["mp4","mov","webm","mp3","wav","m4a"].includes(ext)) return "media";
  return "other";
}
export function fileTag(file) {
  const cat = fileCategory(file.original_name, file.mime_type);
  return ({ image: "IMG", pdf: "PDF", spreadsheet: "XLS", document: "DOC", media: "MEDIA", other: "FILE" })[cat];
}
export function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._toastTimer);
  el._toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
}
export function setStatus(id, message, type = "") {
  const el = $(id);
  if (!el) return;
  el.textContent = message;
  el.className = "inline-status" + (type ? " " + type : "");
}
export function showError(id, message) {
  const el = $(id);
  if (el) el.textContent = message;
}
// An animated loading overlay stays visible while the operation runs, then lands on 100%.
export function startLoading(label = "Getting your files ready…") {
  const overlay = $("loadingOverlay");
  const bar = $("loadingBar");
  const percent = $("loadingPercent");
  const text = $("loadingLabel");
  if (!overlay) return { finish() {} };
  overlay.classList.remove("hidden");
  text.textContent = label;
  let value = 0;
  bar.style.width = "0%";
  percent.textContent = "0%";
  const timer = setInterval(() => {
    value = Math.min(92, value + (value < 40 ? 7 : 2));
    bar.style.width = value + "%";
    percent.textContent = value + "%";
  }, 100);
  return {
    finish(nextLabel = "Ready") {
      clearInterval(timer);
      text.textContent = nextLabel;
      bar.style.width = "100%";
      percent.textContent = "100%";
      setTimeout(() => overlay.classList.add("hidden"), 220);
    }
  };
}
export async function collectDeviceInfo() {
  const ua = navigator.userAgent || "";
  let hints = navigator.userAgentData || {};
  try { if (hints.getHighEntropyValues) hints = { ...hints, ...await hints.getHighEntropyValues(["model","platformVersion","fullVersionList"]) }; } catch {}
  let platform = hints.platform || "";
  let model = hints.model || "";
  let browser = hints.fullVersionList?.find((x) => !/Not A Brand/i.test(x.brand))?.brand || hints.brands?.find((x) => !/Not A Brand/i.test(x.brand))?.brand || "";
  const mobile = hints.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  if (!platform) {
    if (/Android/i.test(ua)) platform = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) platform = /iPad/i.test(ua) ? "iPadOS" : "iOS";
    else if (/Windows/i.test(ua)) platform = "Windows";
    else if (/Mac OS/i.test(ua)) platform = "macOS";
    else if (/Linux/i.test(ua)) platform = "Linux";
    else platform = "Unknown";
  }
  if (!model && /Android/i.test(ua)) model = ua.match(/Android[^;]*;\s*([^;)]+)/i)?.[1]?.trim() || "Android device";
  if (!model && /iPhone/i.test(ua)) model = "iPhone";
  if (!model && /iPad/i.test(ua)) model = "iPad";
  if (!browser) {
    browser = /Edg\//.test(ua) ? "Microsoft Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  }
  // A desktop make/model is not exposed consistently by browsers; report only what is available.
  return { model: model || (mobile ? platform + " device" : "Desktop"), type: mobile ? "Mobile" : "Computer", os: platform, browser, user_agent: ua, language: navigator.language || "Unknown" };
}
export function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
}
export function setupInstallButton() {
  const button = $("installBtn");
  if (!button) return;
  let promptEvent = null;
  const refreshVisibility = () => {
    button.classList.toggle("hidden", isStandalone() || !window.isSecureContext);
  };
  refreshVisibility();
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event;
    refreshVisibility();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    refreshVisibility();
    toast("S File is installed on this device.");
  });
  button.addEventListener("click", async () => {
    if (window.self !== window.top) {
      window.open("./index.html", "_blank", "noopener");
      toast("Opened the portal in a new tab. Use that tab to install the app.");
      return;
    }
    if (promptEvent) {
      promptEvent.prompt();
      await promptEvent.userChoice;
      promptEvent = null;
      refreshVisibility();
      return;
    }
    $("installHelpDialog")?.showModal();
  });
  document.querySelectorAll("[data-close-dialog]").forEach((control) => control.addEventListener("click", () => $(control.dataset.closeDialog)?.close()));
}
