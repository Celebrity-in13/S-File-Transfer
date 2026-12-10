// Shared Edge Function authentication. Privileged keys are read only from server secrets.
import { createClient } from "npm:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
export function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const newerKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  const newerSecret = newerKeys ? JSON.parse(newerKeys).default : undefined;
  const secret = newerSecret || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !secret) throw new Error("Server secret configuration is missing.");
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function requireAdmin(request: Request) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("Sign in with an administrator account.");
  const client = serviceClient();
  const userResult = await client.auth.getUser(token);
  if (userResult.error || !userResult.data.user) throw new Error("Your sign-in has expired.");
  const profile = await client.from("profiles").select("role").eq("id", userResult.data.user.id).single();
  if (profile.error || profile.data?.role !== "admin") throw new Error("Administrator access is required.");
  return { client, user: userResult.data.user };
}
export function isOptions(request: Request) {
  return request.method === "OPTIONS";
}
