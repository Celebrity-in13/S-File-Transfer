/* =========================================================
   S FILE PROJECT — Admin console
   Admin account is a Supabase Auth user with profiles.role=admin.
   ========================================================= */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
const supabase=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
const $=id=>document.getElementById(id);let allFiles=[],allSettings={},fields=[];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const size=b=>b<1048576?`${(b/1024).toFixed(0)} KB`:`${(b/1048576).toFixed(2)} MB`;
function toast(s){const el=$("toast");el.textContent=s;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2800);}
function message(s,type="success"){$("settingsMessage").textContent=s;$("settingsMessage").className=`message ${type}`;}
async function requireAdmin(){
 const {data:{user}}=await supabase.auth.getUser();if(!user)return false;
 const {data,error}=await supabase.from("profiles").select("role").eq("id",user.id).single();
 if(error||data?.role!=="admin"){await supabase.auth.signOut();return false;}return true;
}
async function loadAll(){
 const [f,s,c]=await Promise.all([
  supabase.from("files").select("*").eq("deleted",false).order("created_at",{ascending:false}).limit(3000),
  supabase.from("app_settings").select("key,value"),
  supabase.from("custom_fields").select("*").order("sort_order")
 ]);
 if(f.error)throw f.error;if(s.error)throw s.error;if(c.error)throw c.error;
 allFiles=f.data||[];allSettings=Object.fromEntries((s.data||[]).map(x=>[x.key,x.value]));fields=c.data||[];
 renderOverview();renderHistory();renderSettings();renderFields();await renderActivity();
}
function fileRows(list){return `<table class="data-table"><thead><tr><th>File</th><th>Sender</th><th>Description</th><th>Size</th><th>Date & time</th><th>Action</th></tr></thead><tbody>${list.map(f=>`<tr><td><strong>${esc(f.original_name)}</strong><br><small>${esc(f.mime_type)}</small></td><td>${esc(f.sender_name)}</td><td>${esc(f.description)}</td><td>${size(f.size_bytes)}</td><td>${new Date(f.created_at).toLocaleString()}</td><td><div class="table-actions"><button data-delete="${esc(f.id)}">Delete</button></div></td></tr>`).join("")||'<tr><td colspan="6">No files available.</td></tr>'}</tbody></table>`;}
function renderOverview(){
 $("aTotalFiles").textContent=allFiles.length;$("aStorageUsed").textContent=`${(allFiles.reduce((n,f)=>n+f.size_bytes,0)/1048576).toFixed(2)} MB`;
 const today=new Date().toDateString();$("aToday").textContent=allFiles.filter(f=>new Date(f.created_at).toDateString()===today).length;
 $("recentUploads").innerHTML=fileRows(allFiles.slice(0,6));
}
function renderHistory(){$("historyTable").innerHTML=fileRows(allFiles);}
function renderSettings(){
 $("maxFileMb").value=allSettings.max_file_mb??50;$("maxFiles").value=allSettings.max_files_per_upload??10;$("maxTotalMb").value=allSettings.max_total_mb??200;
 $("allowedTypes").value=allSettings.allowed_extensions??"*";$("portalEnabled").value=String(allSettings.portal_enabled!==false);$("logoUrl").value=allSettings.logo_url||"";
}
function renderFields(){
 $("customFieldList").innerHTML=fields.map(f=>`<div class="custom-field-row"><div><strong>${esc(f.label)}</strong><br><small>${esc(f.field_type)} • ${f.required?"Required":"Optional"} • ${f.enabled?"Enabled":"Disabled"}</small></div><div class="table-actions"><button data-toggle-field="${esc(f.id)}">${f.enabled?"Disable":"Enable"}</button><button data-remove-field="${esc(f.id)}">Delete</button></div></div>`).join("")||'<p class="muted small">No custom fields added.</p>';
}
async function renderActivity(){
 const {data,error}=await supabase.from("activity_logs").select("*").order("created_at",{ascending:false}).limit(500);
 if(error){$("activityTable").innerHTML=`<p class="muted">Activity logs are not available yet. Deploy the log-event Edge Function and create the activity_logs table.</p>`;return;}
 $("activityTable").innerHTML=`<table class="data-table"><thead><tr><th>Event</th><th>IP Address</th><th>Device / Browser</th><th>File IDs</th><th>Date & time</th></tr></thead><tbody>${(data||[]).map(x=>`<tr><td>${esc(x.event_type)}</td><td>${esc(x.ip_address||"Not available")}</td><td>${esc(x.user_agent||x.device?.user_agent||"Unknown")}<br><small>${esc(x.device?.platform||"")}</small></td><td>${esc((x.file_ids||[]).join(", "))}</td><td>${new Date(x.created_at).toLocaleString()}</td></tr>`).join("")||'<tr><td colspan="5">No activity recorded.</td></tr>'}</tbody></table>`;
}
function switchTab(tab){
 document.querySelectorAll(".admin-tab").forEach(x=>x.classList.add("hidden"));$(`tab-${tab}`).classList.remove("hidden");
 document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.tab===tab));
 $("adminPageTitle").textContent=({overview:"Overview",history:"File History",settings:"Portal Settings",fields:"Upload Form",activity:"Device & IP Logs"})[tab]||"Admin";
}
$("adminLoginForm").addEventListener("submit",async e=>{
 e.preventDefault();$("adminLoginError").textContent="";
 const identity=$("adminEmail").value.trim(),password=$("adminPassword").value;
 // Supabase Auth signs in with email. Use the configured admin email alias from SETUP.md.
 const email=identity.toLowerCase()==="sudip13"?"sudip13@sfileproject.com":identity;
 const {error}=await supabase.auth.signInWithPassword({email,password});
 if(error){$("adminLoginError").textContent=error.message;return;}
 if(!await requireAdmin()){$("adminLoginError").textContent="This account does not have administrator permission.";return;}
 $("adminLogin").classList.add("hidden");$("adminApp").classList.remove("hidden");
 try{await loadAll();}catch(err){toast(err.message);}
});
$("adminLogout").onclick=async()=>{await supabase.auth.signOut();location.reload();};
$("adminRefresh").onclick=()=>loadAll().then(()=>toast("Dashboard refreshed.")).catch(e=>toast(e.message));
document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>switchTab(b.dataset.goto));
$("settingsForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const values={
  max_file_mb:Number($("maxFileMb").value),max_files_per_upload:Number($("maxFiles").value),max_total_mb:Number($("maxTotalMb").value),
  allowed_extensions:$("allowedTypes").value.trim()||"*",portal_enabled:$("portalEnabled").value==="true",logo_url:$("logoUrl").value.trim()
 };
 try{
  for(const [key,value] of Object.entries(values)){const {error}=await supabase.from("app_settings").upsert({key,value},{onConflict:"key"});if(error)throw error;}
  const newPassword=$("portalPassword").value;
  if(newPassword){
    const {data:{user}}=await supabase.auth.getUser();
    const {data:portalProfile,error:profileError}=await supabase.from("profiles").select("id").eq("role","portal").single();
    if(profileError)throw new Error("Portal account profile not found. Complete setup SQL first.");
    const {error}=await supabase.functions.invoke("admin-update-portal-password",{body:{password:newPassword,portal_user_id:portalProfile.id}});
    if(error)throw error;$("portalPassword").value="";
  }
  const logo=$("logoFile").files[0];
  if(logo){
    const path=`brand/logo-${Date.now()}.${logo.name.split(".").pop()}`;
    const {error:upErr}=await supabase.storage.from("shared-files").upload(path,logo,{upsert:true,contentType:logo.type});if(upErr)throw upErr;
    const {data}=supabase.storage.from("shared-files").getPublicUrl(path);
    const {error}=await supabase.from("app_settings").upsert({key:"logo_url",value:data.publicUrl},{onConflict:"key"});if(error)throw error;
  }
  message("Settings saved successfully.");await loadAll();
 }catch(err){message(err.message,"error");}
});
$("fieldForm").addEventListener("submit",async e=>{
 e.preventDefault();const label=$("newFieldLabel").value.trim();if(!label)return;
 const {error}=await supabase.from("custom_fields").insert({label,field_type:$("newFieldType").value,required:$("newFieldRequired").checked,enabled:true,sort_order:fields.length});
 if(error){toast(error.message);return;}e.target.reset();await loadAll();toast("Custom field added.");
});
document.body.addEventListener("click",async e=>{
 const del=e.target.closest("[data-delete]");if(del){
  if(!confirm("Delete this file permanently? This removes the stored file and its history record."))return;
  const f=allFiles.find(x=>x.id===del.dataset.delete);if(!f)return;
  const {error:storageErr}=await supabase.storage.from("shared-files").remove([f.storage_path]);if(storageErr){toast(storageErr.message);return;}
  const {error}=await supabase.from("files").delete().eq("id",f.id);if(error){toast(error.message);return;}await loadAll();toast("File deleted.");
 }
 const tog=e.target.closest("[data-toggle-field]");if(tog){const f=fields.find(x=>x.id===tog.dataset.toggleField);const {error}=await supabase.from("custom_fields").update({enabled:!f.enabled}).eq("id",f.id);if(error)toast(error.message);else await loadAll();}
 const rem=e.target.closest("[data-remove-field]");if(rem){if(!confirm("Delete this custom field?"))return;const {error}=await supabase.from("custom_fields").delete().eq("id",rem.dataset.removeField);if(error)toast(error.message);else await loadAll();}
});
$("clearFilesBtn").onclick=async()=>{
 if(!confirm("This permanently deletes ALL shared files. Export a backup first. Continue?"))return;
 for(const f of allFiles){const {error}=await supabase.storage.from("shared-files").remove([f.storage_path]);if(error){toast(error.message);return;}}
 const {error}=await supabase.from("files").delete().neq("id","00000000-0000-0000-0000-000000000000");
 if(error)toast(error.message);else{await loadAll();toast("All files cleared.");}
};
$("backupBtn").onclick=()=>{
 const payload={exported_at:new Date().toISOString(),files:allFiles,settings:allSettings,custom_fields:fields};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=`s-file-project-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);
};
(async()=>{if(await requireAdmin()){$("adminLogin").classList.add("hidden");$("adminApp").classList.remove("hidden");try{await loadAll();}catch(e){toast(e.message);}}})();
