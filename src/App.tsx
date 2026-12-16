import { FunctionsHttpError } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent, ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import * as tus from 'tus-js-client'
import {
  Activity, Archive, ArrowDownToLine, ArrowLeft, ArrowUpFromLine, BadgeCheck, BarChart3,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown,
  CircleHelp, Cloud, CloudUpload, Copy, Database, Download, Eye, EyeOff, File, FileArchive,
  FileAudio, FileCheck2, FileImage, FileSpreadsheet, FileText, FileVideo, Filter, Folder,
  FolderOpen, HardDrive, KeyRound, LayoutDashboard, LoaderCircle, LockKeyhole, LogOut,
  Menu, MoreHorizontal, Pencil, RefreshCw, Search, Shield, ShieldCheck, SlidersHorizontal,
  Trash2, Upload, User, UserRound, Users, X, Zap,
} from 'lucide-react'
import {
  BUCKET, configReady, formatBytes, getProjectRef, MAX_FILE_BYTES, PORTAL_EMAIL,
  safeStorageName, supabase,
} from './lib/supabase'
import type { FileRecord } from './lib/supabase'

const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

type AppRole = 'admin' | 'user'
type LoginMode = 'user' | 'admin'
type ToastItem = { id: number; title: string; message?: string; kind: 'success' | 'error' | 'info' }
type QueueItem = { key: string; name: string; size: number; progress: number; state: 'queued' | 'uploading' | 'complete' | 'error'; message?: string }
type PreviewState = { file: FileRecord; url: string } | null

function cx(...parts: Array<string | false | undefined | null>) { return parts.filter(Boolean).join(' ') }

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={cx('brand', compact && 'brand-compact')}>
    <div className="brand-mark"><Cloud className="brand-cloud" size={24} strokeWidth={2.6} /><span className="brand-spark">✦</span></div>
    {!compact && <div className="brand-copy"><strong>Celebrity-<span>Cloud</span></strong><small>FILE TRANSFER PORTAL</small></div>}
  </div>
}

function Toasts({ items, dismiss }: { items: ToastItem[]; dismiss: (id: number) => void }) {
  return <div className="toast-stack" aria-live="polite">
    <AnimatePresence>
      {items.map((toast) => <motion.div key={toast.id} className={cx('toast', `toast-${toast.kind}`)} initial={{ opacity: 0, y: 16, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 25 }}>
        <div className="toast-icon">{toast.kind === 'success' ? <CheckCircle2 size={19} /> : toast.kind === 'error' ? <CircleHelp size={19} /> : <Activity size={19} />}</div>
        <div><strong>{toast.title}</strong>{toast.message && <p>{toast.message}</p>}</div>
        <button className="icon-button toast-close" onClick={() => dismiss(toast.id)} aria-label="Dismiss"><X size={15} /></button>
      </motion.div>)}
    </AnimatePresence>
  </div>
}

function ConfigScreen() {
  return <div className="config-screen"><div className="config-card"><Brand /><div className="eyebrow">ONE-TIME SETUP</div><h1>Connect your cloud workspace</h1><p>Add your Supabase project URL, publishable key, and internal portal login email to the local <code>.env</code> file. Then run the app again.</p><div className="code-panel"><span>VITE_SUPABASE_URL=...</span><span>VITE_SUPABASE_PUBLISHABLE_KEY=...</span><span>VITE_PORTAL_LOGIN_EMAIL=file@celebrity.com</span></div><p className="muted">Never add the Supabase service-role key or an Admin password to this frontend project.</p></div></div>
}

function LoginScreen({ mode, setMode, onLogin, busy, error }: {
  mode: LoginMode; setMode: (mode: LoginMode) => void; onLogin: (email: string, password: string, mode: LoginMode) => void; busy: boolean; error: string
}) {
  const [password, setPassword] = useState('')
  const [email, setEmail] = useState('sudip@celebrity.com')
  const formRef = useRef<HTMLFormElement>(null)
  const submit = (event: FormEvent) => { event.preventDefault(); onLogin(mode === 'admin' ? email.trim() : PORTAL_EMAIL, password, mode) }
  useEffect(() => { setPassword('') }, [mode])

  return <div className="login-screen">
    <div className="login-orb orb-one" /><div className="login-orb orb-two" />
    <div className="login-top"><Brand /><span className="secure-label"><ShieldCheck size={15} /> SECURE CLOUD SPACE</span></div>
    <div className="login-layout">
      <motion.div className="login-story" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
        <div className="eyebrow"><span className="eyebrow-dot" /> YOUR FILES. ONE PLACE.</div>
        <h1>Share files.<br /><span>Move ideas.</span></h1>
        <p>A simple, secure space for your team to upload, find and transfer files from anywhere.</p>
        <div className="login-feature-list"><div><span><Zap size={17} /></span><div><b>Fast transfers</b><small>Resumable upload for large files</small></div></div><div><span><Shield size={17} /></span><div><b>Admin controlled</b><small>Private access and file management</small></div></div><div><span><Cloud size={17} /></span><div><b>Cloud access</b><small>Available on mobile and desktop</small></div></div></div>
        <div className="login-decor"><div className="decor-ring ring-a" /><div className="decor-ring ring-b" /><div className="decor-cloud"><Cloud size={54} /><span>↗</span></div><div className="decor-file decor-file-one"><FileText size={18} /></div><div className="decor-file decor-file-two"><FileImage size={18} /></div><div className="decor-file decor-file-three"><FileSpreadsheet size={18} /></div></div>
      </motion.div>
      <motion.div className="login-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .08 }}>
        <div className="login-card-heading"><div className="login-lock"><LockKeyhole size={22} /></div><div><div className="eyebrow">WELCOME BACK</div><h2>{mode === 'user' ? 'Enter your portal' : 'Admin sign in'}</h2><p>{mode === 'user' ? 'Enter the 6-digit access password.' : 'Sign in with your administrator account.'}</p></div></div>
        <div className="login-tabs"><button className={cx(mode === 'user' && 'active')} onClick={() => setMode('user')}><Users size={16} /> User Portal</button><button className={cx(mode === 'admin' && 'active')} onClick={() => setMode('admin')}><ShieldCheck size={16} /> Admin Panel</button></div>
        <form ref={formRef} onSubmit={submit} className="login-form">
          {mode === 'admin' && <label className="field-label">Admin email<div className="input-wrap"><UserRound size={17} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></div></label>}
          <label className="field-label">{mode === 'user' ? '6-digit access password' : 'Admin password'}<div className="input-wrap"><KeyRound size={17} /><input type="password" inputMode={mode === 'user' ? 'numeric' : 'text'} maxLength={mode === 'user' ? 6 : 128} minLength={mode === 'user' ? 6 : 1} value={password} onChange={(e) => setPassword(mode === 'user' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)} placeholder={mode === 'user' ? '••••••' : 'Enter admin password'} autoComplete={mode === 'user' ? 'current-password' : 'current-password'} required /></div></label>
          {mode === 'user' && <div className="pin-hint"><span>● ● ● ● ● ●</span><small>6 numbers · Provided by your administrator</small></div>}
          {error && <div className="inline-error"><CircleHelp size={15} />{error}</div>}
          <button className="primary-button login-submit" disabled={busy || (mode === 'user' && password.length !== 6)}>{busy ? <><LoaderCircle className="spin" size={18} /> Verifying access…</> : <>Continue <ChevronRight size={18} /></>}</button>
        </form>
        <div className="login-footnote"><ShieldCheck size={15} /> Protected access · No public registration</div>
      </motion.div>
    </div>
    <footer className="login-footer">© {new Date().getFullYear()} Celebrity Cloud <span>•</span> Made By Sudip Biswas (TS person)</footer>
  </div>
}

function StatCard({ icon, label, value, caption, tone }: { icon: ReactNode; label: string; value: string; caption: string; tone: string }) {
  return <motion.div className="stat-card" whileHover={{ y: -3 }} transition={{ duration: .18 }}><div className={cx('stat-icon', tone)}>{icon}</div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-caption">{caption}</div></motion.div>
}

function fileIcon(mime: string, name: string) {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  if (mime.startsWith('image/')) return <FileImage />
  if (mime.startsWith('video/')) return <FileVideo />
  if (mime.startsWith('audio/')) return <FileAudio />
  if (['xls','xlsx','csv','ods'].includes(ext)) return <FileSpreadsheet />
  if (['zip','rar','7z','tar','gz'].includes(ext)) return <FileArchive />
  if (['pdf','doc','docx','txt','ppt','pptx'].includes(ext) || mime.includes('pdf') || mime.startsWith('text/')) return <FileText />
  return <File />
}

function FileRow({ file, isAdmin, selected, onToggle, onPreview, onDownload, onEdit, onHide, onDelete }: {
  file: FileRecord; isAdmin: boolean; selected: boolean; onToggle: () => void; onPreview: () => void; onDownload: () => void; onEdit?: () => void; onHide?: () => void; onDelete?: () => void
}) {
  const typeLabel = file.original_name.split('.').pop()?.toUpperCase() || 'FILE'
  return <div className={cx('file-row', selected && 'file-row-selected', file.is_hidden && 'file-row-hidden')}>
    <label className="check-cell"><input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Select ${file.original_name}`} /><span /></label>
    <button className="file-main" onClick={onPreview} title={file.status === 'complete' ? 'Preview file' : 'Upload is not complete yet'} disabled={file.status !== 'complete'}>
      <span className={cx('file-type-icon', file.mime_type.startsWith('image/') ? 'ft-image' : file.mime_type.startsWith('video/') ? 'ft-video' : typeLabel === 'PDF' ? 'ft-pdf' : 'ft-default')}>{fileIcon(file.mime_type, file.original_name)}</span>
      <span className="file-name-block"><strong>{file.original_name}</strong><small>{file.file_code} {file.folder_path ? ` · ${file.folder_path}` : ''}</small></span>
    </button>
    <div className="file-uploader"><span className="avatar-mini">{(file.uploader_name || '?').slice(0, 1).toUpperCase()}</span><span>{file.uploader_name}</span></div>
    <div className="file-date"><strong>{new Date(file.uploaded_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</strong><small>{new Date(file.uploaded_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</small></div>
    <div className="file-size"><strong>{formatBytes(Number(file.size_bytes))}</strong><small>{typeLabel}</small></div>
    {isAdmin && <div className="file-state">{file.status !== 'complete' ? <span className="status-pill status-pending"><LoaderCircle size={12} /> Pending</span> : file.is_hidden ? <span className="status-pill status-hidden"><EyeOff size={12} /> Hidden</span> : <span className="status-pill status-visible"><Eye size={12} /> Visible</span>}</div>}
    <div className="file-actions">
      <button className="small-action" onClick={onDownload} title="Download" disabled={file.status !== 'complete'}><Download size={16} /></button>
      {isAdmin && <><button className="small-action" onClick={onEdit} title="Edit details"><Pencil size={15} /></button><button className="small-action" onClick={onHide} title={file.is_hidden ? 'Unhide file' : 'Hide file'}>{file.is_hidden ? <Eye size={15} /> : <EyeOff size={15} />}</button><button className="small-action danger-action" onClick={onDelete} title="Delete file"><Trash2 size={15} /></button></>}
    </div>
  </div>
}

function PreviewModal({ preview, close, download }: { preview: PreviewState; close: () => void; download: () => void }) {
  if (!preview) return null
  const { file, url } = preview
  const mime = file.mime_type || ''
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
    <motion.div className="preview-modal" initial={{ opacity: 0, y: 20, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 15, scale: .98 }}>
      <div className="modal-header"><div className="modal-file-title"><span className="file-type-icon ft-default">{fileIcon(mime, file.original_name)}</span><div><strong>{file.original_name}</strong><small>{file.file_code} · {formatBytes(Number(file.size_bytes))}</small></div></div><div className="modal-tools"><button className="outline-button compact-button" onClick={download}><Download size={15} /> Download</button><button className="icon-button" onClick={close}><X size={19} /></button></div></div>
      <div className="preview-canvas">
        {mime.startsWith('image/') ? <img src={url} alt={file.original_name} /> : mime === 'application/pdf' || file.original_name.toLowerCase().endsWith('.pdf') ? <iframe src={url} title={file.original_name} /> : mime.startsWith('video/') ? <video src={url} controls /> : mime.startsWith('audio/') ? <audio src={url} controls /> : <div className="preview-unavailable"><div className="large-file-icon">{fileIcon(mime, file.original_name)}</div><h3>Preview is not available</h3><p>This file type can be downloaded and opened on your device.</p><button className="primary-button" onClick={download}><Download size={16} /> Download file</button></div>}
      </div>
    </motion.div>
  </div>
}

function EditFileModal({ file, close, save, busy }: { file: FileRecord | null; close: () => void; save: (name: string, uploader: string, description: string) => void; busy: boolean }) {
  const [name, setName] = useState(file?.original_name || '')
  const [uploader, setUploader] = useState(file?.uploader_name || '')
  const [description, setDescription] = useState(file?.description || '')
  useEffect(() => { setName(file?.original_name || ''); setUploader(file?.uploader_name || ''); setDescription(file?.description || '') }, [file])
  if (!file) return null
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}><motion.div className="edit-modal" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
    <div className="modal-header"><div><div className="eyebrow">ADMIN CONTROL</div><h3>Edit file details</h3></div><button className="icon-button" onClick={close}><X size={18} /></button></div>
    <form onSubmit={(e) => { e.preventDefault(); save(name.trim(), uploader.trim(), description.trim()) }} className="edit-form">
      <label className="field-label">File display name<input className="text-input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={240} /></label>
      <label className="field-label">Uploaded by<input className="text-input" value={uploader} onChange={(e) => setUploader(e.target.value)} required maxLength={100} /></label>
      <label className="field-label">Transfer description<textarea className="text-input text-area" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={600} /></label>
      <div className="modal-footer"><button type="button" className="outline-button" onClick={close}>Cancel</button><button className="primary-button" disabled={busy || !name.trim() || !uploader.trim()}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Save changes</button></div>
    </form>
  </motion.div></div>
}

function EmptyState({ search }: { search: boolean }) {
  return <div className="empty-state"><div className="empty-icon"><FolderOpen size={30} /></div><h3>{search ? 'No files match your filters' : 'Your cloud space is ready'}</h3><p>{search ? 'Try a different name, file number or date range.' : 'Upload a file or folder and it will appear here for everyone.'}</p></div>
}

function UploadPanel({ uploader, setUploader, description, setDescription, selectedFiles, setSelectedFiles, onUpload, busy, queue, removeSelected }: {
  uploader: string; setUploader: (v: string) => void; description: string; setDescription: (v: string) => void; selectedFiles: File[]; setSelectedFiles: (files: File[]) => void; onUpload: () => void; busy: boolean; queue: QueueItem[]; removeSelected: () => void
}) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const addFiles = (incoming: File[]) => setSelectedFiles([...selectedFiles, ...incoming].filter((f, i, arr) => arr.findIndex((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified) === i))
  const onDrop = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragging(false); addFiles(Array.from(e.dataTransfer.files)) }
  const invalidFiles = selectedFiles.filter((f) => f.size > MAX_FILE_BYTES)
  return <div className="upload-layout">
    <div className="upload-card panel-card">
      <div className="section-heading"><div><div className="eyebrow">SEND TO THE CLOUD</div><h2>Upload your files</h2><p>Share files and folders with everyone in your workspace.</p></div><div className="upload-chip"><CloudUpload size={16} /> Up to 1 GB / file</div></div>
      <div className="upload-form-grid">
        <label className="field-label">Your name <span className="required-star">*</span><input className="text-input" value={uploader} onChange={(e) => setUploader(e.target.value)} placeholder="Enter your full name" maxLength={100} /></label>
        <label className="field-label">Why are you transferring this? <span className="required-star">*</span><input className="text-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add a short description" maxLength={600} /></label>
      </div>
      <div className={cx('drop-zone', dragging && 'drop-zone-active')} onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={onDrop} onClick={() => inputRef.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click() }}>
        <div className="drop-icon"><CloudUpload size={30} /></div><h3>Drop files here to upload</h3><p>or <span>browse from your device</span></p><small>All common formats · Multiple files · Folder upload · 1 GB maximum per file</small>
        <input ref={inputRef} type="file" multiple hidden onChange={(e: ChangeEvent<HTMLInputElement>) => { addFiles(Array.from(e.target.files || [])); e.target.value = '' }} />
      </div>
      <div className="upload-options"><button className="outline-button" type="button" onClick={() => inputRef.current?.click()}><File size={16} /> Choose files</button><button className="outline-button" type="button" onClick={() => folderRef.current?.click()}><Folder size={16} /> Choose folder</button><input ref={folderRef} type="file" multiple hidden {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} onChange={(e: ChangeEvent<HTMLInputElement>) => { addFiles(Array.from(e.target.files || [])); e.target.value = '' }} /><span className="upload-limit-note"><ShieldCheck size={14} /> Private transfer</span></div>
      {selectedFiles.length > 0 && <div className="selected-files"><div className="selected-head"><strong>{selectedFiles.length} file{selectedFiles.length > 1 ? 's' : ''} selected</strong><button className="text-button" onClick={() => setSelectedFiles([])}>Clear all</button></div>{selectedFiles.map((f, i) => <div className="selected-file" key={`${f.name}-${f.size}-${i}`}><span className="selected-file-icon">{fileIcon(f.type, f.name)}</span><span className="selected-file-name">{(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name}</span><span className="selected-file-size">{formatBytes(f.size)}</span><button className="icon-button tiny" onClick={() => setSelectedFiles(selectedFiles.filter((_, index) => index !== i))}><X size={14} /></button></div>)}{invalidFiles.length > 0 && <div className="inline-error"><CircleHelp size={14} /> {invalidFiles.length} file(s) exceed the 1 GB limit.</div>}</div>}
      <button className="primary-button upload-submit" disabled={busy || selectedFiles.length === 0 || invalidFiles.length > 0 || !uploader.trim() || !description.trim()} onClick={onUpload}>{busy ? <><LoaderCircle className="spin" size={17} /> Uploading files…</> : <><Upload size={17} /> Upload {selectedFiles.length || ''} {selectedFiles.length === 1 ? 'file' : 'files'} <ArrowUpFromLine size={16} /></>}</button>
      <p className="form-note">Your file will be visible to other signed-in users after the upload completes successfully.</p>
    </div>
    <div className="upload-side">
      <div className="side-info-card gradient-info"><div className="side-glow" /><div className="side-info-icon"><ShieldCheck size={21} /></div><h3>Shared, not exposed.</h3><p>Only signed-in workspace members can access shared files. Admins control hiding and deletion.</p><div className="side-info-footer"><span><span className="live-dot" /> Protected storage</span><span>RLS enabled</span></div></div>
      <div className="side-info-card transfer-info"><div className="eyebrow">UPLOAD GUIDE</div><div className="guide-line"><span>01</span><p><b>Identify yourself</b><small>Enter your name and transfer reason.</small></p></div><div className="guide-line"><span>02</span><p><b>Select files or folders</b><small>Pick one or many files at once.</small></p></div><div className="guide-line"><span>03</span><p><b>Wait for 100%</b><small>Success appears only after storage confirms completion.</small></p></div></div>
    </div>
    {queue.length > 0 && <div className="queue-card panel-card"><div className="queue-head"><div><div className="eyebrow">TRANSFER ACTIVITY</div><h3>Upload progress</h3></div><button className="icon-button" onClick={removeSelected} title="Clear completed"><X size={17} /></button></div>{queue.map((item) => <div className="queue-item" key={item.key}><span className={cx('queue-icon', item.state)}>{item.state === 'complete' ? <Check size={16} /> : item.state === 'error' ? <X size={16} /> : <File size={16} />}</span><div className="queue-main"><div className="queue-name-line"><strong>{item.name}</strong><span>{item.state === 'complete' ? 'Complete' : item.state === 'error' ? 'Failed' : `${Math.min(item.progress, 99)}%`}</span></div><div className="progress-track"><div className={cx('progress-fill', item.state)} style={{ width: `${item.state === 'complete' ? 100 : Math.min(item.progress, 99)}%` }} /></div><small>{item.message || formatBytes(item.size)}</small></div></div>)}</div>}
  </div>
}

export default function App() {
  const [session, setSession] = useState<any>(null)
  const [role, setRole] = useState<AppRole | null>(null)
  const isAdmin = role === 'admin'
  const [loginMode, setLoginMode] = useState<LoginMode>('user')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [toastItems, setToastItems] = useState<ToastItem[]>([])
  const [page, setPage] = useState('home')
  const [files, setFiles] = useState<FileRecord[]>([])
  const [filesLoading, setFilesLoading] = useState(false)
  const [loadedCount, setLoadedCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [uploaderFilter, setUploaderFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [uploader, setUploader] = useState('')
  const [description, setDescription] = useState('')
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [uploadBusy, setUploadBusy] = useState(false)
  const [preview, setPreview] = useState<PreviewState>(null)
  const [editingFile, setEditingFile] = useState<FileRecord | null>(null)
  const [editBusy, setEditBusy] = useState(false)
  const [newUserPassword, setNewUserPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [adminBusy, setAdminBusy] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(new Date())
  const [refreshing, setRefreshing] = useState(false)
  const queueCounter = useRef(0)

  const toast = useCallback((title: string, message = '', kind: ToastItem['kind'] = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 10000)
    setToastItems((prev) => [...prev, { id, title, message, kind }])
    window.setTimeout(() => setToastItems((prev) => prev.filter((item) => item.id !== id)), 5200)
  }, [])

  useEffect(() => {
    if (!supabase) return
    let mounted = true
    supabase.auth.getSession().then(({ data: { session: current } }) => {
      if (!mounted) return
      setSession(current)
      const currentRole = current?.user?.app_metadata?.role
      setRole(currentRole === 'admin' ? 'admin' : currentRole === 'user' ? 'user' : null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, current) => {
      setSession(current)
      const currentRole = current?.user?.app_metadata?.role
      setRole(currentRole === 'admin' ? 'admin' : currentRole === 'user' ? 'user' : null)
      if (!current) { setFiles([]); setLoadedCount(0); setHasMore(false); setPage('home') }
    })
    return () => { mounted = false; subscription.unsubscribe() }
  }, [])

  const loadFiles = useCallback(async (limit = 200, showSpinner = false) => {
    if (!supabase || !session?.user) return
    if (showSpinner) setFilesLoading(true)
    const { data, error } = await supabase.from('files').select('*').order('uploaded_at', { ascending: false }).range(0, limit - 1)
    if (error) toast('Could not load files', error.message, 'error')
    else {
      setFiles((data || []) as FileRecord[])
      setLoadedCount((data || []).length)
      setHasMore((data || []).length === 200)
      setLastUpdated(new Date())
    }
    if (showSpinner) setFilesLoading(false)
  }, [session?.user?.id, toast])

  useEffect(() => {
    if (!supabase || !session?.user) return
    loadFiles(200, true)
    const channel = supabase.channel('live-file-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'files' }, () => loadFiles(200, false))
      .subscribe()
    return () => { supabase?.removeChannel(channel) }
  }, [session?.user?.id, loadFiles])

  const handleLogin = async (email: string, password: string, mode: LoginMode) => {
    if (!supabase) return
    setLoginBusy(true); setLoginError('')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setLoginError(mode === 'user' ? 'Incorrect access password. Ask your administrator for the current code.' : 'Admin email or password is incorrect.')
      setLoginBusy(false)
      return
    }
    const actualRole = data.user?.app_metadata?.role
    if ((mode === 'admin' && actualRole !== 'admin') || (mode === 'user' && actualRole !== 'user')) {
      await supabase.auth.signOut()
      setLoginError('This account does not have permission for this portal.')
      setLoginBusy(false)
      return
    }
    setLoginBusy(false)
    setLoginError('')
    setPage('home')
    toast(mode === 'admin' ? 'Admin access granted' : 'Welcome to Celebrity Cloud', 'You are now securely signed in.', 'success')
  }

  const logout = async () => {
    await supabase?.auth.signOut()
    setRole(null); setSession(null); setLoginMode('user'); setLoginError(''); setSelectedIds([])
    toast('Signed out', 'Your portal session has ended.', 'info')
  }

  const filteredFiles = useMemo(() => files.filter((file) => {
    if (!isAdmin && (file.status !== 'complete' || file.is_hidden)) return false
    const q = search.trim().toLowerCase()
    const matchesSearch = !q || [file.original_name, file.file_code, file.uploader_name, file.description, file.folder_path || ''].some((value) => value.toLowerCase().includes(q))
    const date = new Date(file.uploaded_at)
    const fromOk = !dateFrom || date >= new Date(`${dateFrom}T00:00:00`)
    const toOk = !dateTo || date <= new Date(`${dateTo}T23:59:59`)
    const personOk = !uploaderFilter || file.uploader_name.toLowerCase().includes(uploaderFilter.toLowerCase())
    return matchesSearch && fromOk && toOk && personOk
  }), [files, search, dateFrom, dateTo, uploaderFilter, isAdmin])

  const totalStorage = useMemo(() => files.reduce((sum, file) => sum + Number(file.size_bytes || 0), 0), [files])
  const completedCount = files.filter((file) => file.status === 'complete').length
  const hiddenCount = files.filter((file) => file.is_hidden).length

  const refreshFiles = async () => { setRefreshing(true); await loadFiles(200, false); setRefreshing(false); toast('File list refreshed', 'Live data is up to date.', 'info') }
  const loadMore = async () => {
    if (!supabase || !session?.user) return
    setFilesLoading(true)
    const start = files.length
    const { data, error } = await supabase.from('files').select('*').order('uploaded_at', { ascending: false }).range(start, start + 199)
    if (error) toast('Could not load more files', error.message, 'error')
    else { setFiles((prev) => [...prev, ...((data || []) as FileRecord[])]); setLoadedCount(start + (data || []).length); setHasMore((data || []).length === 200) }
    setFilesLoading(false)
  }

  const uploadOne = (file: File, key: string, userName: string, reason: string): Promise<void> => new Promise(async (resolve, reject) => {
    if (!supabase || !session?.user || !publishableKey) { reject(new Error('Supabase is not configured.')); return }
    const fileId = crypto.randomUUID()
    const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    const folderPath = relativePath.includes('/') ? relativePath.split('/').slice(0, -1).join('/') : ''
    const safeRelativePath = relativePath.split('/').map((part) => { const safe = safeStorageName(part); return safe === '.' || safe === '..' ? 'folder' : safe }).join('/')
    const storagePath = `${session.user.id}/${fileId}/${safeRelativePath}`
    const { data: record, error: insertError } = await supabase.from('files').insert({
      id: fileId,
      storage_path: storagePath,
      original_name: file.name,
      folder_path: folderPath || null,
      uploader_name: userName,
      description: reason,
      size_bytes: file.size,
      mime_type: file.type || 'application/octet-stream',
      uploaded_by: session.user.id,
      status: 'uploading',
      is_hidden: false,
    }).select('id,file_code').single()
    if (insertError || !record) { reject(new Error(insertError?.message || 'Could not create file record.')); return }
    const projectRef = getProjectRef()
    const upload = new tus.Upload(file, {
      endpoint: `https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${session.access_token}`, apikey: publishableKey },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      metadata: {
        bucketName: BUCKET,
        objectName: storagePath,
        contentType: file.type || 'application/octet-stream',
        cacheControl: '3600',
      },
      onError: (error) => reject(error),
      onProgress: (bytesUploaded, bytesTotal) => {
        const realPercent = bytesTotal > 0 ? (bytesUploaded / bytesTotal) * 100 : 0
        setQueue((prev) => prev.map((item) => item.key === key ? { ...item, state: 'uploading', progress: Math.min(99, Math.floor(realPercent)), message: `${formatBytes(bytesUploaded)} of ${formatBytes(bytesTotal)} uploaded` } : item))
      },
      onSuccess: async () => {
        const { error: finalizeError } = await supabase!.rpc('complete_file_upload', { p_file_id: fileId })
        if (finalizeError) { reject(new Error(`Upload finished but file confirmation failed: ${finalizeError.message}`)); return }
        setQueue((prev) => prev.map((item) => item.key === key ? { ...item, state: 'complete', progress: 100, message: `Transfer successful · ${record.file_code}` } : item))
        resolve()
      },
    })
    upload.start()
  })

  const startUpload = async () => {
    if (!supabase || selectedFiles.length === 0) return
    setUploadBusy(true)
    const currentFiles = [...selectedFiles]
    const keys = currentFiles.map((file) => `${file.name}-${file.size}-${file.lastModified}-${queueCounter.current++}`)
    setQueue((prev) => [...currentFiles.map((file, index) => ({ key: keys[index], name: file.name, size: file.size, progress: 0, state: 'queued' as const })), ...prev])
    setSelectedFiles([])
    let cursor = 0
    let successful = 0
    const worker = async () => {
      while (cursor < currentFiles.length) {
        const index = cursor++
        const file = currentFiles[index]
        setQueue((prev) => prev.map((item) => item.key === keys[index] ? { ...item, state: 'uploading' } : item))
        try {
          await uploadOne(file, keys[index], uploader.trim(), description.trim())
          successful++
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown upload error'
          setQueue((prev) => prev.map((item) => item.key === keys[index] ? { ...item, state: 'error', message } : item))
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, currentFiles.length) }, () => worker()))
    setUploadBusy(false)
    await loadFiles(200, false)
    setPage('files')
    if (successful > 0) toast('File transfer successful', `${successful} file(s) uploaded and confirmed.`, 'success')
    if (successful < currentFiles.length) toast('Some files could not be uploaded', `${currentFiles.length - successful} transfer(s) failed. Check the progress list.`, 'error')
    setUploader(''); setDescription('')
  }

  const getSignedUrl = async (file: FileRecord, download = false) => {
    if (!supabase) return null
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.storage_path, 5 * 60, download ? { download: file.original_name } : {})
    if (error) { toast('Could not open file', error.message, 'error'); return null }
    return data.signedUrl
  }

  const downloadFile = async (file: FileRecord) => {
    const url = await getSignedUrl(file, true)
    if (!url) return
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    anchor.download = file.original_name
    document.body.appendChild(anchor); anchor.click(); anchor.remove()
  }

  const downloadSelected = async () => {
    const chosen = files.filter((file) => selectedIds.includes(file.id))
    if (!chosen.length) return
    for (const file of chosen) {
      await downloadFile(file)
      await new Promise((resolve) => window.setTimeout(resolve, 350))
    }
    toast('Download started', `${chosen.length} file(s) added to your downloads. Your browser may ask permission for multiple downloads.`, 'info')
  }

  const openPreview = async (file: FileRecord) => {
    const url = await getSignedUrl(file, false)
    if (url) setPreview({ file, url })
  }

  
const adminAction = async (body: Record<string, unknown>) => {
  if (!supabase) {
    throw new Error('Supabase is not configured.')
  }

  const { data, error } = await supabase.functions.invoke(
    'admin-actions',
    { body }
  )

  if (error instanceof FunctionsHttpError) {
    let details = ''
    let functionVersion = ''

    try {
      const response = await error.context.clone().json()
      details = response?.error || response?.message || ''
      functionVersion = response?.function_version || ''
    } catch {
      details = ''
    }

    const suffix = functionVersion ? ` (Function: ${functionVersion})` : ''
    throw new Error(
      `${details || `Admin Function failed. HTTP ${error.context.status}`}${suffix}`
    )
  }

  if (error) {
    throw new Error(error.message)
  }

  if (data?.error) {
    throw new Error(data.error)
  }

  return data
}

  const setHidden = async (ids: string[], hidden: boolean) => {
    if (!ids.length) return
    setAdminBusy(true)
    try {
      await adminAction({ action: 'set-hidden', ids, is_hidden: hidden })
      toast(hidden ? 'Files hidden from users' : 'Files are visible again', `${ids.length} file(s) updated.`)
      setSelectedIds([])
      await loadFiles(200, false)
    } catch (error) { toast('Could not update visibility', error instanceof Error ? error.message : 'Unknown error', 'error') }
    setAdminBusy(false)
  }

  const deleteFiles = async (ids: string[]) => {
    if (!ids.length || !window.confirm(`Permanently delete ${ids.length} selected file(s)? This cannot be undone.`)) return
    setAdminBusy(true)
    try {
      await adminAction({ action: 'delete-files', ids })
      toast('Files permanently deleted', `${ids.length} file(s) removed from storage.`)
      setSelectedIds([])
      await loadFiles(200, false)
    } catch (error) { toast('Delete failed', error instanceof Error ? error.message : 'Unknown error', 'error') }
    setAdminBusy(false)
  }

  const saveFileEdit = async (name: string, person: string, reason: string) => {
    if (!editingFile) return
    setEditBusy(true)
    try {
      await adminAction({ action: 'update-file', id: editingFile.id, original_name: name, uploader_name: person, description: reason })
      toast('File details updated', 'The changes are now live.')
      setEditingFile(null)
      await loadFiles(200, false)
    } catch (error) { toast('Could not save details', error instanceof Error ? error.message : 'Unknown error', 'error') }
    setEditBusy(false)
  }

  const changeUserPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (!/^\d{6}$/.test(newUserPassword)) { toast('Enter a valid password', 'The shared user password must be exactly six digits.', 'error'); return }
    setPasswordBusy(true)
    try {
      await adminAction({ action: 'set-user-password', password: newUserPassword })
      toast('User password updated', 'The new 6-digit password is active. Existing sessions may remain valid until they expire or sign out.')
      setNewUserPassword('')
    } catch (error) { toast('Password update failed', error instanceof Error ? error.message : 'Unknown error', 'error') }
    setPasswordBusy(false)
  }

  const toggleSelected = (id: string) => setSelectedIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])
  const allVisibleSelected = filteredFiles.length > 0 && filteredFiles.every((file) => selectedIds.includes(file.id))
  const toggleAll = () => setSelectedIds(allVisibleSelected ? selectedIds.filter((id) => !filteredFiles.some((file) => file.id === id)) : [...new Set([...selectedIds, ...filteredFiles.map((file) => file.id)])])
  const clearFilters = () => { setSearch(''); setDateFrom(''); setDateTo(''); setUploaderFilter('') }
  const clearQueue = () => setQueue((prev) => prev.filter((item) => item.state !== 'complete'))

  if (!configReady || !supabase) return <ConfigScreen />
  if (!session || !role) return <><LoginScreen mode={loginMode} setMode={(mode) => { setLoginMode(mode); setLoginError('') }} onLogin={handleLogin} busy={loginBusy} error={loginError} /><Toasts items={toastItems} dismiss={(id) => setToastItems((prev) => prev.filter((item) => item.id !== id))} /></>

  const currentTitle = page === 'password' ? 'Set User Password' : page === 'files' ? 'All Files' : page === 'upload' ? 'Upload files' : 'Overview'

  return <div className="app-shell">
    <aside className={cx('sidebar', sidebarOpen && 'sidebar-open')}>
      <div className="sidebar-brand"><Brand /><button className="icon-button sidebar-close" onClick={() => setSidebarOpen(false)}><X size={18} /></button></div>
      <div className="workspace-switch"><div className="workspace-avatar"><Cloud size={17} /></div><div><strong>Shared workspace</strong><small>{isAdmin ? 'Administrator' : 'Member access'}</small></div><ChevronsUpDown size={15} /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="side-nav">
        {isAdmin ? <>
          <button className={cx('nav-item', page === 'home' && 'active')} onClick={() => { setPage('home'); setSidebarOpen(false) }}><LayoutDashboard size={18} /> Overview</button>
          <button className={cx('nav-item', page === 'files' && 'active')} onClick={() => { setPage('files'); setSidebarOpen(false) }}><FilesIcon /> All files <span className="nav-count">{files.length}</span></button>
          <button className={cx('nav-item', page === 'password' && 'active')} onClick={() => { setPage('password'); setSidebarOpen(false) }}><KeyRound size={18} /> Set User Password</button>
        </> : <>
          <button className={cx('nav-item', page === 'home' && 'active')} onClick={() => { setPage('home'); setSidebarOpen(false) }}><LayoutDashboard size={18} /> Overview</button>
          <button className={cx('nav-item', page === 'upload' && 'active')} onClick={() => { setPage('upload'); setSidebarOpen(false) }}><Upload size={18} /> Upload files</button>
          <button className={cx('nav-item', page === 'files' && 'active')} onClick={() => { setPage('files'); setSidebarOpen(false) }}><FilesIcon /> All files <span className="nav-count">{files.filter((file) => !file.is_hidden && file.status === 'complete').length}</span></button>
        </>}
      </nav>
      <div className="sidebar-spacer" />
      <div className="storage-mini"><div className="storage-mini-head"><span><HardDrive size={15} /> Storage overview</span><span>{formatBytes(totalStorage)}</span></div><div className="storage-track"><div style={{ width: `${Math.min(100, totalStorage / (5 * 1024 ** 3) * 100)}%` }} /></div><small>Visible data in current file list</small></div>
      <div className="sidebar-user"><div className="user-avatar">{isAdmin ? 'A' : (session.user.email?.slice(0, 1).toUpperCase() || 'U')}</div><div className="sidebar-user-info"><strong>{isAdmin ? 'Administrator' : 'Workspace member'}</strong><small>{isAdmin ? 'Full control access' : 'Shared account'}</small></div><button className="icon-button logout-mini" onClick={logout} title="Sign out"><LogOut size={17} /></button></div>
      <div className="sidebar-footer">Made By Sudip Biswas (TS person)</div>
    </aside>
    {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{currentTitle}</strong></div></div><div className="topbar-right"><span className="connection-status"><span className="live-dot" /> Live sync</span><button className={cx('icon-button refresh-btn', refreshing && 'spin')} onClick={refreshFiles} title="Refresh file data"><RefreshCw size={17} /></button><div className="topbar-user"><div className="topbar-avatar">{isAdmin ? 'A' : 'U'}</div><div><strong>{isAdmin ? 'Admin' : 'User Portal'}</strong><small>{isAdmin ? 'Administrator' : 'Member'}</small></div><button className="icon-button" onClick={logout} title="Sign out"><LogOut size={16} /></button></div></div></header>
      <div className="page-content">
        <div className="page-title-row"><div><div className="eyebrow">{isAdmin ? 'ADMIN CONTROL CENTER' : 'YOUR CLOUD WORKSPACE'}</div><h1>{currentTitle}</h1><p>{page === 'home' ? (isAdmin ? 'Monitor activity and manage every shared file.' : 'Your files, transfers and shared workspace at a glance.') : page === 'files' ? 'Browse, search and manage the files in your workspace.' : page === 'password' ? 'Change the shared 6-digit password for all portal users.' : 'Send files and folders securely to your shared cloud.'}</p></div><div className="page-title-actions">{isAdmin && page === 'files' && <span className="admin-badge"><ShieldCheck size={14} /> ADMIN MODE</span>}{!isAdmin && page !== 'upload' && <button className="primary-button small-primary" onClick={() => setPage('upload')}><Upload size={16} /> Upload files</button>}</div></div>

        {page === 'home' && <>
          <div className="welcome-banner"><div className="welcome-content"><div className="welcome-tag"><span className="live-dot" /> {isAdmin ? 'SYSTEM OVERVIEW' : 'CLOUD SPACE ACTIVE'}</div><h2>{isAdmin ? 'Everything in your hands.' : 'Ready to move something?'}</h2><p>{isAdmin ? 'Manage files, control access and keep your shared workspace organised.' : 'Upload a document, share a folder or find a file uploaded by your team.'}</p><button className="banner-button" onClick={() => setPage(isAdmin ? 'files' : 'upload')}>{isAdmin ? 'Manage all files' : 'Start uploading'} <ArrowUpFromLine size={16} /></button></div><div className="banner-art"><div className="banner-circle circle-large" /><div className="banner-circle circle-small" /><div className="banner-cloud"><Cloud size={68} /><span>↗</span></div><div className="banner-card banner-card-a"><FileCheck2 size={20} /><span><b>Secure transfer</b><small>Ready to share</small></span></div><div className="banner-card banner-card-b"><span className="banner-check"><Check size={14} /></span><span><b>Cloud synced</b><small>Live workspace</small></span></div></div></div>
          <div className="stats-grid"><StatCard icon={<FilesIcon />} label="TOTAL FILES" value={String(completedCount)} caption="Completed transfers" tone="blue" /><StatCard icon={<HardDrive size={21} />} label="STORAGE USED" value={formatBytes(totalStorage)} caption="Loaded file records" tone="violet" /><StatCard icon={<Users size={21} />} label="HIDDEN FILES" value={String(isAdmin ? hiddenCount : '—')} caption={isAdmin ? 'Hidden from user view' : 'Managed by admin'} tone="cyan" /><StatCard icon={<Activity size={21} />} label="LIVE STATUS" value="Connected" caption={`Updated ${lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`} tone="green" /></div>
          <div className="dashboard-lower"><div className="panel-card recent-panel"><div className="panel-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h3>Latest files</h3></div><button className="text-button" onClick={() => setPage('files')}>View all <ArrowRightSmall /></button></div>{files.filter((file) => isAdmin || (!file.is_hidden && file.status === 'complete')).slice(0, 5).map((file) => <div className="recent-file" key={file.id}><span className="recent-icon">{fileIcon(file.mime_type, file.original_name)}</span><div className="recent-main"><strong>{file.original_name}</strong><small>{file.uploader_name} · {file.file_code}</small></div><span className="recent-size">{formatBytes(Number(file.size_bytes))}</span><button className="small-action" onClick={() => openPreview(file)}><Eye size={16} /></button></div>)}{files.length === 0 && <EmptyState search={false} />}</div><div className="panel-card quick-panel"><div className="eyebrow">QUICK ACCESS</div><h3>{isAdmin ? 'Workspace controls' : 'Make a move'}</h3><p>{isAdmin ? 'The most used file controls are one click away.' : 'Everything you need to send and retrieve your files.'}</p>{isAdmin ? <><button className="quick-action" onClick={() => setPage('files')}><span className="quick-icon"><FilesIcon /></span><span><b>Manage files</b><small>Hide, edit, download or delete</small></span><ChevronRight size={17} /></button><button className="quick-action" onClick={() => setPage('password')}><span className="quick-icon quick-purple"><KeyRound /></span><span><b>Set user password</b><small>Change 6-digit access code</small></span><ChevronRight size={17} /></button></> : <><button className="quick-action" onClick={() => setPage('upload')}><span className="quick-icon"><Upload /></span><span><b>Upload new files</b><small>Send files or a complete folder</small></span><ChevronRight size={17} /></button><button className="quick-action" onClick={() => setPage('files')}><span className="quick-icon quick-purple"><Search /></span><span><b>Find a file</b><small>Search by name or file number</small></span><ChevronRight size={17} /></button></>}</div></div>
        </>}

        {page === 'upload' && !isAdmin && <UploadPanel uploader={uploader} setUploader={setUploader} description={description} setDescription={setDescription} selectedFiles={selectedFiles} setSelectedFiles={setSelectedFiles} onUpload={startUpload} busy={uploadBusy} queue={queue} removeSelected={clearQueue} />}

        {page === 'files' && <div className={cx('panel-card files-panel', isAdmin && 'admin-files')}><div className="files-toolbar"><div className="search-box"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, file number, uploader…" /><kbd>⌕</kbd></div><div className="toolbar-right"><div className="date-filter"><CalendarDays size={15} /><input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" /><span>to</span><input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" /></div>{isAdmin && <div className="search-box uploader-search"><UserRound size={16} /><input value={uploaderFilter} onChange={(e) => setUploaderFilter(e.target.value)} placeholder="Uploader" /></div>}<button className="outline-button filter-clear" onClick={clearFilters}><SlidersHorizontal size={15} /> Reset</button></div></div>
          <div className="files-subtoolbar"><div className="files-count"><strong>{filteredFiles.length}</strong> files shown <span>·</span> {files.length} loaded</div><div className="files-tools">{selectedIds.length > 0 && <><span className="selected-count">{selectedIds.length} selected</span>{isAdmin && <><button className="outline-button compact-button" disabled={adminBusy} onClick={() => setHidden(selectedIds, true)}><EyeOff size={15} /> Hide</button><button className="outline-button compact-button" disabled={adminBusy} onClick={() => setHidden(selectedIds, false)}><Eye size={15} /> Unhide</button><button className="outline-button compact-button danger-outline" disabled={adminBusy} onClick={() => deleteFiles(selectedIds)}><Trash2 size={15} /> Delete</button></>}<button className="outline-button compact-button" onClick={downloadSelected}><Download size={15} /> Download</button></>}</div></div>
          <div className="file-table-head"><label className="check-cell"><input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} /><span /></label><div>FILE NAME / NUMBER</div><div>UPLOADED BY</div><div>DATE & TIME</div><div>SIZE</div>{isAdmin && <div>VISIBILITY</div>}<div>ACTIONS</div></div>
          {filesLoading && files.length === 0 ? <div className="loading-state"><LoaderCircle className="spin" size={24} /> Loading file records…</div> : filteredFiles.length === 0 ? <EmptyState search={Boolean(search || dateFrom || dateTo || uploaderFilter)} /> : <div className="file-list">{filteredFiles.map((file) => <FileRow key={file.id} file={file} isAdmin={isAdmin} selected={selectedIds.includes(file.id)} onToggle={() => toggleSelected(file.id)} onPreview={() => openPreview(file)} onDownload={() => downloadFile(file)} onEdit={() => setEditingFile(file)} onHide={() => setHidden([file.id], !file.is_hidden)} onDelete={() => deleteFiles([file.id])} />)}</div>}
          {hasMore && <div className="load-more-wrap"><button className="outline-button" onClick={loadMore} disabled={filesLoading}>{filesLoading ? <LoaderCircle className="spin" size={15} /> : <ChevronDown size={16} />} Load more files</button></div>}
          <div className="files-footer"><span><span className="live-dot" /> Live updates enabled</span><span>Last refresh {lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></div>
        </div>}

        {page === 'password' && isAdmin && <div className="password-page"><div className="password-info panel-card"><div className="password-art"><div className="password-art-ring" /><div className="password-art-lock"><KeyRound size={36} /></div><span className="password-art-star star-one">✦</span><span className="password-art-star star-two">✧</span></div><div className="eyebrow">ACCESS MANAGEMENT</div><h2>One code. Shared access.</h2><p>Set the 6-digit password used by every member to enter the User Portal. Only an administrator can update this password.</p><div className="password-rules"><div><CheckCircle2 size={16} /> Exactly 6 digits</div><div><CheckCircle2 size={16} /> Numeric password only</div><div><CheckCircle2 size={16} /> No public registration</div></div></div><div className="password-form-card panel-card"><div className="password-form-icon"><KeyRound size={21} /></div><div className="eyebrow">SET USER PASSWORD</div><h2>Update access code</h2><p>Changes take effect for the shared user login immediately. Users must enter the new code the next time they sign in.</p><form onSubmit={changeUserPassword}><label className="field-label">New 6-digit password<div className="input-wrap password-input"><KeyRound size={17} /><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter 6 digits" required /></div></label><div className="pin-dots">{Array.from({ length: 6 }).map((_, i) => <span key={i} className={i < newUserPassword.length ? 'filled' : ''} />)}</div><button className="primary-button full-button" disabled={passwordBusy || newUserPassword.length !== 6}>{passwordBusy ? <><LoaderCircle className="spin" size={17} /> Updating…</> : <><ShieldCheck size={17} /> Save new password</>}</button></form><div className="password-warning"><Shield size={15} /><span>Keep the new code private. Share it only with authorised users.</span></div></div></div>}

        <footer className="main-footer"><span>© {new Date().getFullYear()} Celebrity Cloud · Shared File Transfer</span><span>Made By <b>Sudip Biswas (TS person)</b></span></footer>
      </div>
    </main>
    <AnimatePresence><PreviewModal preview={preview} close={() => setPreview(null)} download={() => preview && downloadFile(preview.file)} /></AnimatePresence>
    <AnimatePresence><EditFileModal file={editingFile} close={() => setEditingFile(null)} save={saveFileEdit} busy={editBusy} /></AnimatePresence>
    <Toasts items={toastItems} dismiss={(id) => setToastItems((prev) => prev.filter((item) => item.id !== id))} />
  </div>
}

function FilesIcon() { return <FolderOpen size={18} /> }
function ArrowRightSmall() { return <ChevronRight size={14} /> }
