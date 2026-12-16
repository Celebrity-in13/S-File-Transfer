import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const configReady = Boolean(url && publishableKey)
export const supabase = configReady
  ? createClient(url!, publishableKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: { params: { eventsPerSecond: 10 } },
    })
  : null

export const BUCKET = 'shared-files'
export const PORTAL_EMAIL = (import.meta.env.VITE_PORTAL_LOGIN_EMAIL as string | undefined) || 'file@celebrity.com'
export const MAX_FILE_BYTES = 1024 * 1024 * 1024

export type FileRecord = {
  id: string
  file_code: string
  storage_path: string
  original_name: string
  folder_path: string | null
  uploader_name: string
  description: string
  size_bytes: number
  mime_type: string
  uploaded_by: string
  uploaded_at: string
  updated_at: string
  is_hidden: boolean
  status: 'uploading' | 'complete' | 'failed'
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`
}

export function safeStorageName(name: string) {
  return name
    .normalize('NFKD')
    .replace(/[^\w.()\- ,@!$+;=?&']/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 180) || 'uploaded-file'
}

export function getProjectRef() {
  if (!url) return ''
  try {
    return new URL(url).hostname.split('.')[0]
  } catch {
    return ''
  }
}
