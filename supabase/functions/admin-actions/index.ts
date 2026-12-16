import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const FUNCTION_VERSION = 'swb-admin-actions-2026-12-16-r2'
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type JsonRecord = Record<string, unknown>

function json(body: JsonRecord, status = 200) {
  return new Response(JSON.stringify({ ...body, function_version: FUNCTION_VERSION }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function readSecretKey(): string {
  // New Supabase projects expose named secret keys as a JSON map.
  const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (secretKeysRaw) {
    try {
      const keys = JSON.parse(secretKeysRaw) as Record<string, unknown>
      const defaultKey = keys.default
      if (typeof defaultKey === 'string' && defaultKey.trim()) return defaultKey.trim()
    } catch (error) {
      console.error('[admin-actions] SUPABASE_SECRET_KEYS could not be parsed:', error)
    }
  }

  // Legacy Supabase projects expose the service role key as a plain variable.
  return (
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    Deno.env.get('SUPABASE_SECRET_KEY') ||
    ''
  ).trim()
}

async function findAuthUserByEmail(admin: ReturnType<typeof createClient>, email: string) {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) throw new Error('PORTAL_USER_EMAIL is not configured in Edge Function Secrets.')

  // The portal normally has only a few Auth users. Pagination avoids assuming
  // that the shared account is always the first user returned by Supabase.
  const pageSize = 100
  const maxPages = 20
  for (let page = 1; page <= maxPages; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: pageSize })
    if (error) throw new Error(`Could not list Auth users: ${error.message}`)

    const match = data.users.find((user) => (user.email || '').toLowerCase() === normalizedEmail)
    if (match) return match
    if (data.users.length < pageSize) return null
  }

  throw new Error('Auth user lookup reached its page limit. Reduce unused Auth accounts or contact the administrator.')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const authorization = req.headers.get('Authorization') || ''
  const token = authorization.replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'A signed-in administrator session is required.' }, 401)

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim()
  const secretKey = readSecretKey()
  if (!supabaseUrl || !secretKey) {
    console.error('[admin-actions] Missing injected SUPABASE_URL or server-side secret API key.', {
      hasUrl: Boolean(supabaseUrl),
      hasSecretKey: Boolean(secretKey),
      hasSecretKeysMap: Boolean(Deno.env.get('SUPABASE_SECRET_KEYS')),
      hasLegacyServiceRole: Boolean(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')),
    })
    return json({ error: 'Server configuration is incomplete. Supabase secret API key is unavailable to this Edge Function.' }, 500)
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })

  // Validate the caller's JWT and enforce the immutable server-side app_metadata role.
  const { data: callerData, error: callerError } = await admin.auth.getUser(token)
  const caller = callerData.user
  if (callerError || !caller || caller.app_metadata?.role !== 'admin') {
    console.error('[admin-actions] Caller failed admin verification:', callerError?.message || 'Missing admin role.')
    return json({ error: 'Admin permission is required for this action.' }, 403)
  }

  let body: JsonRecord
  try {
    const parsed: unknown = await req.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'Request body must be a JSON object.' }, 400)
    }
    body = parsed as JsonRecord
  } catch {
    return json({ error: 'Invalid JSON request.' }, 400)
  }

  const action = String(body.action || '')

  try {
    if (action === 'set-user-password') {
      const password = String(body.password || '')
      if (!/^\d{6}$/.test(password)) {
        return json({ error: 'User password must contain exactly six digits.' }, 400)
      }

      // Do not depend on app_settings.portal_user_id for the password flow.
      // The target account is fixed server-side through PORTAL_USER_EMAIL.
      const portalEmail = (Deno.env.get('PORTAL_USER_EMAIL') || '').trim().toLowerCase()
      if (!portalEmail) {
        return json({ error: 'PORTAL_USER_EMAIL is missing. Add it under Supabase → Edge Functions → Secrets, then retry.' }, 500)
      }

      const targetUser = await findAuthUserByEmail(admin, portalEmail)
      if (!targetUser) {
        return json({ error: `No Supabase Auth user exists for the configured portal email (${portalEmail}). Create that Auth user first.` }, 404)
      }
      if (targetUser.app_metadata?.role !== 'user') {
        return json({ error: `The configured portal account (${portalEmail}) must have app_metadata.role = user. Run the role setup SQL and sign in again.` }, 400)
      }

      const { error: updateError } = await admin.auth.admin.updateUserById(targetUser.id, { password })
      if (updateError) {
        console.error('[admin-actions] Password update failed:', updateError.message)
        return json({ error: `Supabase Auth rejected the password update: ${updateError.message}` }, 400)
      }

      // Keep the legacy app_settings link synchronized when the table exists.
      // Password updates do not fail if this optional compatibility write fails.
      const { error: linkError } = await admin
        .from('app_settings')
        .upsert({ id: 1, portal_user_id: targetUser.id, updated_at: new Date().toISOString() }, { onConflict: 'id' })
      if (linkError) console.warn('[admin-actions] Password changed, but legacy app_settings link sync failed:', linkError.message)

      console.info('[admin-actions] Shared portal password updated.', {
        portalEmail,
        targetUserId: targetUser.id,
        callerUserId: caller.id,
        functionVersion: FUNCTION_VERSION,
      })
      return json({ success: true, message: 'Shared user password updated.', portal_email: portalEmail })
    }

    if (action === 'get-portal-status') {
      const portalEmail = (Deno.env.get('PORTAL_USER_EMAIL') || '').trim().toLowerCase()
      if (!portalEmail) return json({ error: 'PORTAL_USER_EMAIL is not configured.' }, 500)
      const targetUser = await findAuthUserByEmail(admin, portalEmail)
      return json({
        success: true,
        portal_email: portalEmail,
        user_found: Boolean(targetUser),
        user_role: targetUser?.app_metadata?.role ?? null,
      })
    }

    if (action === 'set-hidden') {
      const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String).filter(Boolean))] : []
      const isHidden = body.is_hidden === true
      if (!ids.length || ids.length > 250) return json({ error: 'Select between 1 and 250 files.' }, 400)

      const { data, error } = await admin.from('files')
        .update({ is_hidden: isHidden })
        .in('id', ids)
        .select('id')
      if (error) return json({ error: `Could not update file visibility: ${error.message}` }, 400)
      return json({ success: true, updated: data?.length || 0 })
    }

    if (action === 'update-file') {
      const id = String(body.id || '').trim()
      const originalName = String(body.original_name || '').trim()
      const uploaderName = String(body.uploader_name || '').trim()
      const description = String(body.description || '').trim()
      if (!id || !originalName || !uploaderName) {
        return json({ error: 'File ID, file name and uploader name are required.' }, 400)
      }
      if (originalName.length > 240 || uploaderName.length > 100 || description.length > 600) {
        return json({ error: 'One or more file details exceed the allowed length.' }, 400)
      }
      const { data, error } = await admin.from('files')
        .update({ original_name: originalName, uploader_name: uploaderName, description })
        .eq('id', id)
        .select('id')
      if (error) return json({ error: `Could not update file details: ${error.message}` }, 400)
      if (!data?.length) return json({ error: 'The requested file record was not found.' }, 404)
      return json({ success: true, updated: true })
    }

    if (action === 'delete-files') {
      const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String).filter(Boolean))] : []
      if (!ids.length || ids.length > 250) return json({ error: 'Select between 1 and 250 files.' }, 400)

      const { data: rows, error: readError } = await admin.from('files')
        .select('id,storage_path')
        .in('id', ids)
      if (readError) return json({ error: `Could not read file records: ${readError.message}` }, 400)
      if (!rows?.length) return json({ success: true, deleted: 0 })

      const { error: storageError } = await admin.storage.from('shared-files').remove(rows.map((row) => row.storage_path))
      if (storageError) return json({ error: `Storage deletion failed: ${storageError.message}` }, 400)

      const { data: deletedRows, error: deleteError } = await admin.from('files')
        .delete()
        .in('id', rows.map((row) => row.id))
        .select('id')
      if (deleteError) {
        console.error('[admin-actions] Storage object removed but metadata deletion failed:', deleteError.message)
        return json({ error: `Storage objects were removed, but database cleanup failed: ${deleteError.message}` }, 500)
      }
      return json({ success: true, deleted: deletedRows?.length || 0 })
    }

    return json({ error: 'Unknown admin action.' }, 400)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error.'
    console.error('[admin-actions] Unhandled action error:', message)
    return json({ error: message }, 500)
  }
})
