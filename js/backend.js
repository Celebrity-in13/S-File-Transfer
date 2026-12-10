
/* Shared client setup. The public key is safe to use in a browser; never put a service key here. */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_URL.includes("YOUR_")) {
  throw new Error("Add the project URL and public key to config.js before opening the portal.");
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 10 } }
});
export const projectUrl = SUPABASE_URL;
export const publicKey = SUPABASE_ANON_KEY;
// Shared sign-in email and administrator alias used by the setup guide.
export const portalAccountEmail = "sudip@celebrity.com";
export const adminAccountEmail = "sudip13@sfileproject.com";
export const adminLoginId = "Sudip13";
