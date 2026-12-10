// Measure every storage bucket through the storage API and return only counts and byte totals.
import { jsonResponse, requireAdmin, corsHeaders, isOptions } from "../_shared/auth.ts";

async function measureBucket(client: any, bucket: string) {
  const folders = [""], seen = new Set<string>();
  let bytes = 0, objects = 0;
  while (folders.length) {
    const prefix = folders.shift()!;
    if (seen.has(prefix)) continue;
    seen.add(prefix);
    let offset = 0;
    while (true) {
      const listed = await client.storage.from(bucket).list(prefix, { limit: 1000, offset });
      if (listed.error) throw listed.error;
      const items = listed.data || [];
      for (const item of items) {
        if (item.id === null || item.id === undefined) {
          folders.push(prefix ? prefix + "/" + item.name : item.name);
        } else {
          objects += 1;
          bytes += Number(item.metadata?.size || item.metadata?.contentLength || 0);
        }
      }
      if (items.length < 1000) break;
      offset += 1000;
    }
  }
  return { name: bucket, object_count: objects, bytes };
}
Deno.serve(async (request) => {
  if (isOptions(request)) return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  try {
    const { client } = await requireAdmin(request);
    const listed = await client.storage.listBuckets();
    if (listed.error) throw listed.error;
    const buckets = [];
    for (const bucket of listed.data || []) {
      const usage = await measureBucket(client, bucket.name);
      buckets.push({ ...usage, public: Boolean(bucket.public), file_size_limit: bucket.file_size_limit });
    }
    return jsonResponse({
      buckets,
      total_bytes: buckets.reduce((sum, bucket) => sum + bucket.bytes, 0),
      object_count: buckets.reduce((sum, bucket) => sum + bucket.object_count, 0),
      measured_at: new Date().toISOString()
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not measure storage.";
    return jsonResponse({ error: message }, /administrator|sign in|expired/i.test(message) ? 403 : 500);
  }
});
