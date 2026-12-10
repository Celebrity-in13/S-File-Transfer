// Record an upload with the network address supplied by the request gateway.
import { jsonResponse, serviceClient, corsHeaders, isOptions } from "../_shared/auth.ts";

Deno.serve(async (request) => {
  if (isOptions(request)) return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  try {
    const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return jsonResponse({ error: "Sign in to record the transfer." }, 401);
    const client = serviceClient();
    const auth = await client.auth.getUser(token);
    if (auth.error || !auth.data.user) return jsonResponse({ error: "Your sign-in has expired." }, 401);
    const profile = await client.from("profiles").select("role").eq("id", auth.data.user.id).single();
    if (profile.error || !["portal", "admin"].includes(profile.data?.role)) return jsonResponse({ error: "Portal access is required." }, 403);

    const body = await request.json();
    if (body.event_type !== "upload" || !Array.isArray(body.file_ids) || body.file_ids.length < 1 || body.file_ids.length > 100) {
      return jsonResponse({ error: "Invalid transfer record." }, 400);
    }
    const fileIds = [...new Set(body.file_ids.filter((id: unknown) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))];
    if (!fileIds.length) return jsonResponse({ error: "No valid file records were supplied." }, 400);
    const existing = await client.from("files").select("id").in("id", fileIds);
    if (existing.error) throw existing.error;
    const acceptedIds = (existing.data || []).map((row: { id: string }) => row.id);
    if (!acceptedIds.length) return jsonResponse({ error: "The files were not found." }, 404);

    const forwarded = request.headers.get("x-forwarded-for") || "";
    const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") || forwarded.split(",")[0].trim() || null;
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 1000);
    const device = body.device && typeof body.device === "object" ? body.device : {};
    const inserted = await client.from("activity_logs").insert({
      event_type: "upload", file_ids: acceptedIds, ip_address: ip, user_agent: userAgent, device
    }).select("id").single();
    if (inserted.error) throw inserted.error;
    return jsonResponse({ ok: true, id: inserted.data.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not record the transfer.";
    return jsonResponse({ error: message }, /access|sign|portal/i.test(message) ? 403 : 500);
  }
});
