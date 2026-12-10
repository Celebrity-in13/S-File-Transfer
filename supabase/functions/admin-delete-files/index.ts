// Permanently remove file bytes first, then history records. Failed removals remain retryable.
import { jsonResponse, requireAdmin, corsHeaders, isOptions } from "../_shared/auth.ts";

async function listObjectPaths(client: any, bucket: string) {
  const folders = [""], seenFolders = new Set<string>(), paths: string[] = [];
  while (folders.length) {
    const prefix = folders.shift()!;
    if (seenFolders.has(prefix)) continue;
    seenFolders.add(prefix);
    let offset = 0;
    while (true) {
      const listed = await client.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (listed.error) throw listed.error;
      const items = listed.data || [];
      for (const item of items) {
        const path = prefix ? prefix + "/" + item.name : item.name;
        if (item.id === null || item.id === undefined) folders.push(path);
        else paths.push(path);
      }
      if (items.length < 1000) break;
      offset += 1000;
    }
  }
  return paths;
}
async function removeInBatches(client: any, bucket: string, paths: string[]) {
  for (let start = 0; start < paths.length; start += 100) {
    const result = await client.storage.from(bucket).remove(paths.slice(start, start + 100));
    if (result.error) throw result.error;
  }
}
Deno.serve(async (request) => {
  if (isOptions(request)) return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  try {
    const { client } = await requireAdmin(request);
    const body = await request.json();
    const clearAll = body.clear_all === true;
    const ids = Array.isArray(body.file_ids) ? [...new Set(body.file_ids.filter((id: unknown) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))] : [];
    if (!clearAll && !ids.length) return jsonResponse({ error: "Choose at least one file to delete." }, 400);
    if (ids.length > 1000) return jsonResponse({ error: "Delete files in batches of 1,000 or fewer." }, 400);

    let files: { id: string; storage_path: string }[] = [];
    if (clearAll) {
      const result = await client.from("files").select("id,storage_path").order("created_at").limit(10000);
      if (result.error) throw result.error;
      files = result.data || [];
    } else {
      const result = await client.from("files").select("id,storage_path").in("id", ids);
      if (result.error) throw result.error;
      files = result.data || [];
    }
    const paths = clearAll ? await listObjectPaths(client, "shared-files") : files.map((file) => file.storage_path);
    await removeInBatches(client, "shared-files", paths);

    if (clearAll) {
      const deleted = await client.from("files").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (deleted.error) throw deleted.error;
      const logs = await client.from("activity_logs").delete().eq("event_type", "upload");
      if (logs.error) throw logs.error;
    } else if (files.length) {
      const deleted = await client.from("files").delete().in("id", files.map((file) => file.id));
      if (deleted.error) throw deleted.error;
      const logs = await client.from("activity_logs").delete().overlaps("file_ids", files.map((file) => file.id));
      if (logs.error) throw logs.error;
    }
    return jsonResponse({ ok: true, removed_files: files.length, removed_objects: paths.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not remove the selected files.";
    return jsonResponse({ error: message }, /administrator|sign in|expired/i.test(message) ? 403 : 500);
  }
});
