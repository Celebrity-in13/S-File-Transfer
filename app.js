/* =========================================================
   S FILE PROJECT — User portal
   Supabase Auth is used for the shared portal account.
   Configure SUPABASE_URL and SUPABASE_ANON_KEY in config.js.
   ========================================================= */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 10 } }
});
const $ = (id) => document.getElementById(id);
let files = [], settings = {}, customFields = [], currentPreview = null, deferredInstall = null;
const fmtSize = (bytes) => bytes < 1024*1024 ? `${(bytes/1024).toFixed(0)} KB` : `${(bytes/1024/1024).toFixed(2)} MB`;
const dateFmt = (v) => new Date(v).toLocaleString();
const safe = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600);}
function setMessage(el,msg,type=""){el.textContent=msg;el.className=`message ${type}`;}
function fileCategory(name,mime=""){const ext=name.split(".").pop().toLowerCase();if(mime.startsWith("image/"))return "image";if(ext==="pdf")return "pdf";if(["xls","xlsx","csv","ods"].includes(ext))return "spreadsheet";if(["doc","docx","txt","rtf","ppt","pptx"].includes(ext))return "document";return "other";}
function fileIcon(cat){return ({image:"IMG",pdf:"PDF",spreadsheet:"XLS",document:"DOC",other:"FILE"})[cat]||"FILE";}
function deviceInfo(){return {user_agent:navigator.userAgent,platform:navigator.platform||"Unknown",language:navigator.language||"Unknown"};}
async function getProfile(){
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return null;
  const {data,error}=await supabase.from("profiles").select("role,display_name").eq("id",user.id).single();
  if(error) throw error;
  return {user,...data};
}
async function showPortal(){
  $("gate").classList.add("hidden");$("portal").classList.remove("hidden");
  await loadSettings(); await loadFiles(); await loadCustomFields(); subscribeLive();
}
async function loadSettings(){
  const {data,error}=await supabase.from("app_settings").select("key,value");
  if(error) throw error;
  settings=Object.fromEntries((data||[]).map(x=>[x.key,x.value]));
  $("storageLimit").textContent=`${settings.max_file_mb||50} MB`;
  $("brandLogo").src=settings.logo_url||"./assets/logo.svg";
  $("gateLogo").src=settings.logo_url||"./assets/logo.svg";
  if(settings.portal_enabled===false){$("portal").classList.add("hidden");$("gate").classList.remove("hidden");$("gateError").textContent="The portal is temporarily disabled by the administrator.";}
}
async function loadCustomFields(){
  const {data,error}=await supabase.from("custom_fields").select("*").eq("enabled",true).order("sort_order");
  if(error) throw error;customFields=data||[];
  $("customFields").innerHTML=customFields.map(f=>`<div class="field"><label for="cf_${safe(f.id)}">${safe(f.label)} ${f.required?"<b>*</b>":""}</label>${f.field_type==="textarea"?`<textarea id="cf_${safe(f.id)}" data-custom-id="${safe(f.id)}" ${f.required?"required":""}></textarea>`:`<input id="cf_${safe(f.id)}" data-custom-id="${safe(f.id)}" type="${f.field_type==="date"?"date":"text"}" ${f.required?"required":""}>`}</div>`).join("");
}
async function loadFiles(){
  const {data,error}=await supabase.from("files").select("*").eq("deleted",false).order("created_at",{ascending:false}).limit(1000);
  if(error) throw error;files=data||[];$("fileCount").textContent=files.length;renderFiles();
}
function renderFiles(){
  const q=$("searchInput").value.trim().toLowerCase(),type=$("typeFilter").value,sort=$("sortFilter").value;
  let list=files.filter(f=>{
    const hay=[f.original_name,f.sender_name,f.description].join(" ").toLowerCase();
    return (!q||hay.includes(q))&&(!type||fileCategory(f.original_name,f.mime_type)===type);
  });
  if(sort==="oldest")list.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  if(sort==="name")list.sort((a,b)=>a.original_name.localeCompare(b.original_name));
  $("fileGrid").innerHTML=list.map(f=>{
    const cat=fileCategory(f.original_name,f.mime_type);
    const thumb=cat==="image"&&f.thumbnail_url?`<img src="${safe(f.thumbnail_url)}" alt="">`:`<span>${fileIcon(cat)}</span>`;
    return `<article class="file-card">
      <div class="file-top"><div class="file-thumb">${thumb}</div><div style="min-width:0"><div class="file-title" title="${safe(f.original_name)}">${safe(f.original_name)}</div><div class="file-sub">${fmtSize(f.size_bytes)} • ${safe(cat.toUpperCase())}</div></div></div>
      <p class="file-desc">${safe(f.description||"No description provided.")}</p>
      <div class="file-meta"><span>By ${safe(f.sender_name)}</span><span>${dateFmt(f.created_at)}</span></div>
      <div class="file-actions"><button class="btn outline" data-preview="${safe(f.id)}">Preview</button><button class="btn primary" data-download="${safe(f.id)}">Download</button></div>
    </article>`;
  }).join("");
  $("emptyState").classList.toggle("hidden",list.length>0);
}
function subscribeLive(){
  supabase.channel("public-files-live").on("postgres_changes",{event:"*",schema:"public",table:"files"},()=>loadFiles().catch(e=>toast(e.message))).subscribe();
  supabase.channel("public-settings-live").on("postgres_changes",{event:"*",schema:"public",table:"app_settings"},()=>loadSettings().catch(e=>console.error(e))).subscribe();
}
async function signedUrl(file){
  const {data,error}=await supabase.storage.from("shared-files").createSignedUrl(file.storage_path,60*5);
  if(error)throw error;return data.signedUrl;
}
async function downloadFile(id){
  const f=files.find(x=>x.id===id);if(!f)return;
  try{const url=await signedUrl(f);const a=document.createElement("a");a.href=url;a.download=f.original_name;a.target="_blank";document.body.appendChild(a);a.click();a.remove();}catch(e){toast(`Download failed: ${e.message}`);}
}
async function previewFile(id){
  const f=files.find(x=>x.id===id);if(!f)return;currentPreview=f;
  $("previewTitle").textContent=f.original_name;$("previewMeta").textContent=`${fmtSize(f.size_bytes)} • Shared by ${f.sender_name} • ${dateFmt(f.created_at)}`;
  const url=await signedUrl(f),cat=fileCategory(f.original_name,f.mime_type);
  $("previewBody").innerHTML=cat==="image"?`<img src="${url}" alt="${safe(f.original_name)}">`:cat==="pdf"?`<iframe src="${url}" title="PDF preview"></iframe>`:`<div class="empty-state"><div class="empty-icon">${fileIcon(cat)}</div><h3>Preview is not available</h3><p class="muted">Download this file to open it in a compatible application.</p></div>`;
  $("previewDownload").onclick=()=>downloadFile(id);$("previewDialog").showModal();
}
async function logUpload(fileIds){
  // Best-effort server-side IP/device audit. The browser never reads MAC/IMEI.
  try{await fetch(`${SUPABASE_URL}/functions/v1/log-event`,{method:"POST",headers:{Authorization:`Bearer ${(await supabase.auth.getSession()).data.session.access_token}`,"Content-Type":"application/json",apikey:SUPABASE_ANON_KEY},body:JSON.stringify({event_type:"upload",file_ids:fileIds,device:deviceInfo()})});}catch(e){console.warn("Audit logging unavailable",e);}
}
$("gateForm").addEventListener("submit",async e=>{
  e.preventDefault();$("gateError").textContent="";
  const password=$("gatePassword").value;
  try{
    // The shared portal account is created once in Supabase Auth.
    const {error}=await supabase.auth.signInWithPassword({email:"sudip@celebrity.com",password});
    if(error)throw error;
    const profile=await getProfile();if(profile?.role!=="portal"&&profile?.role!=="admin"){await supabase.auth.signOut();throw new Error("This account is not enabled for the user portal.");}
    await showPortal();
  }

   catch(err){
  console.error("PORTAL LOGIN ERROR:", err);
  $("gateError").textContent =
    `${err.code || err.name}: ${err.message}`;
}
   
});
$("logoutBtn").onclick=async()=>{await supabase.auth.signOut();location.reload();};
$("refreshBtn").onclick=async()=>{try{await loadFiles();await loadSettings();toast("File list refreshed.");}catch(e){toast(e.message);}};
$("searchInput").addEventListener("input",renderFiles);$("typeFilter").addEventListener("change",renderFiles);$("sortFilter").addEventListener("change",renderFiles);
$("fileInput").addEventListener("change",()=>{$("selectedFiles").textContent=[...$("fileInput").files].map(f=>f.name).join(", ")||"No files selected";});
$("dropzone").addEventListener("dragover",e=>{e.preventDefault();$("dropzone").classList.add("dragover");});
$("dropzone").addEventListener("dragleave",()=> $("dropzone").classList.remove("dragover"));
$("dropzone").addEventListener("drop",e=>{e.preventDefault();$("dropzone").classList.remove("dragover");$("fileInput").files=e.dataTransfer.files;$("selectedFiles").textContent=[...e.dataTransfer.files].map(f=>f.name).join(", ");});
$("uploadForm").addEventListener("submit",async e=>{
  e.preventDefault();const selected=[...$("fileInput").files];if(!selected.length){setMessage($("uploadMessage"),"Please choose at least one file.","error");return;}
  const maxFile=Number(settings.max_file_mb||50)*1024*1024,maxFiles=Number(settings.max_files_per_upload||10),maxTotal=Number(settings.max_total_mb||200)*1024*1024;
  const allowed=String(settings.allowed_extensions||"*").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(selected.length>maxFiles){setMessage($("uploadMessage"),`Maximum ${maxFiles} files are allowed per upload.`,"error");return;}
  if(selected.some(f=>f.size>maxFile)){setMessage($("uploadMessage"),`Each file must be ${settings.max_file_mb||50} MB or smaller.`,"error");return;}
  if(selected.reduce((n,f)=>n+f.size,0)>maxTotal){setMessage($("uploadMessage"),`Total upload size must not exceed ${settings.max_total_mb||200} MB.`,"error");return;}
  if(allowed[0]!=="*"&&selected.some(f=>!allowed.includes(f.name.split(".").pop().toLowerCase()))){setMessage($("uploadMessage"),"One or more file types are not allowed.","error");return;}
  const sender=$("senderName").value.trim(),desc=$("description").value.trim();if(!sender||!desc)return;
  const extra={};for(const field of customFields){const el=$(`cf_${field.id}`);extra[field.id]=el?.value||"";}
  $("uploadBtn").disabled=true;$("progressWrap").classList.remove("hidden");setMessage($("uploadMessage"),"");
  const uploaded=[];
  try{
    for(let i=0;i<selected.length;i++){
      const f=selected[i],id=crypto.randomUUID(),ext=f.name.includes(".")?f.name.split(".").pop().toLowerCase():"bin",path=`${new Date().getFullYear()}/${id}.${ext}`;
      $("progressText").textContent=`Uploading ${i+1} of ${selected.length}: ${f.name}`;
      const {error:upErr}=await supabase.storage.from("shared-files").upload(path,f,{contentType:f.type||"application/octet-stream",upsert:false});
      if(upErr)throw upErr;
      const {data:{user}}=await supabase.auth.getUser();
      const {data,error}=await supabase.from("files").insert({id,storage_path:path,original_name:f.name,mime_type:f.type||"application/octet-stream",size_bytes:f.size,sender_name:sender,description:desc,extra_fields:extra,uploader_id:user.id,deleted:false}).select().single();
      if(error){await supabase.storage.from("shared-files").remove([path]);throw error;}
      uploaded.push(data);
      const pct=Math.round(((i+1)/selected.length)*100);$("progressBar").style.width=`${pct}%`;$("progressPercent").textContent=`${pct}%`;
    }
    await logUpload(uploaded.map(f=>f.id));await loadFiles();$("uploadForm").reset();$("selectedFiles").textContent="No files selected";setMessage($("uploadMessage"),`${uploaded.length} file(s) uploaded successfully.`,"success");toast("Upload complete.");
  }catch(err){setMessage($("uploadMessage"),err.message||"Upload failed.","error");}
  finally{$("uploadBtn").disabled=false;setTimeout(()=>{$("progressWrap").classList.add("hidden");$("progressBar").style.width="0%";$("progressPercent").textContent="0%";},1500);}
});
$("fileGrid").addEventListener("click",e=>{const p=e.target.closest("[data-preview]"),d=e.target.closest("[data-download]");if(p)previewFile(p.dataset.preview).catch(err=>toast(err.message));if(d)downloadFile(d.dataset.download);});
$("closePreview").onclick=()=>$("previewDialog").close();
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("installBtn").classList.remove("hidden");});
$("installBtn").onclick=async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("installBtn").classList.add("hidden");};
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));
// Restore an existing session after reload.
(async()=>{try{const profile=await getProfile();if(profile&&(profile.role==="portal"||profile.role==="admin"))await showPortal();}catch(e){console.warn(e);}})();
