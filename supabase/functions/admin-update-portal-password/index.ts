// Update the one shared portal password after verifying the caller's admin role.
import { jsonResponse, requireAdmin, corsHeaders, isOptions } from "../_shared/auth.ts";

const DEFAULT_PORTAL_EMAIL = "sudip@celebrity.com";
Deno.serve(async (request) => {
  if (isOptions(request)) return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  try {
    const { client } = await requireAdmin(request);
    const body = await request.json();
    const password = String(body.password || "");
    if (password.length < 10 || password.length > 128) return jsonResponse({ error: "Use an access key between 10 and 128 characters." }, 400);

    const email = (Deno.env.get("PORTAL_ACCOUNT_EMAIL") || DEFAULT_PORTAL_EMAIL).toLowerCase();
    let target = null;
    for (let page = 1; page <= 20; page++) {
      const result = await client.auth.admin.listUsers({ page, perPage: 1000 });
      if (result.error) throw result.error;
      target = result.data.users.find((user) => user.email?.toLowerCase() === email) || null;
      if (target || result.data.users.length < 1000) break;
    }
    if (!target) return jsonResponse({ error: "The shared portal account was not found. Check the setup guide." }, 404);
    const profile = await client.from("profiles").select("role").eq("id", target.id).single();
    if (profile.error || profile.data?.role !== "portal") return jsonResponse({ error: "The configured shared account does not have the portal role." }, 409);
    const updated = await client.auth.admin.updateUserById(target.id, { password });
    if (updated.error) throw updated.error;
    return jsonResponse({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the access key.";
    return jsonResponse({ error: message }, /administrator|sign in|expired/i.test(message) ? 403 : 500);
  }
});
