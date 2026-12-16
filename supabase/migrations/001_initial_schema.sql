-- SWB Cloud File Transfer Portal
-- Run this whole file in Supabase Dashboard > SQL Editor.

create extension if not exists pgcrypto;

create sequence if not exists public.file_code_seq start with 100001 increment by 1;


create or replace function public.make_file_code()
returns text
language sql
volatile
set search_path = public
as $$
  select 'SWB-' || to_char(now(), 'YYMMDD') || '-' || lpad(nextval('public.file_code_seq')::text, 6, '0');
$$;

grant usage, select on sequence public.file_code_seq to authenticated;

create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  file_code text not null unique default public.make_file_code(),
  storage_path text not null unique,
  original_name text not null,
  folder_path text,
  uploader_name text not null,
  description text not null default '',
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 1073741824),
  mime_type text not null default 'application/octet-stream',
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_hidden boolean not null default false,
  status text not null default 'uploading' check (status in ('uploading', 'complete', 'failed')),
  constraint files_storage_path_owner check (storage_path like uploaded_by::text || '/%'),
  constraint files_original_name_length check (char_length(original_name) between 1 and 240),
  constraint files_uploader_name_length check (char_length(uploader_name) between 1 and 100),
  constraint files_description_length check (char_length(description) <= 600)
);

create index if not exists files_uploaded_at_idx on public.files (uploaded_at desc);
create index if not exists files_file_code_idx on public.files (file_code);
create index if not exists files_uploader_name_idx on public.files (lower(uploader_name));
create index if not exists files_original_name_idx on public.files (lower(original_name));
create index if not exists files_status_hidden_idx on public.files (status, is_hidden);

create table if not exists public.app_settings (
  id integer primary key check (id = 1),
  portal_user_id uuid references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id, portal_user_id)
values (1, null)
on conflict (id) do nothing;

revoke all on public.app_settings from anon, authenticated;

create or replace function public.has_app_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = required_role, false);
$$;
revoke all on function public.has_app_role(text) from public;
grant execute on function public.has_app_role(text) to authenticated;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists files_touch_updated_at on public.files;
create trigger files_touch_updated_at
before update on public.files
for each row execute function public.touch_updated_at();

-- Called only after the TUS storage upload has returned success.
-- The function verifies that the signed-in user owns this pending row and that
-- the corresponding object exists in the private Storage bucket.
create or replace function public.complete_file_upload(p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = public, storage, pg_temp
as $$
declare
  owner_id uuid;
  object_path text;
begin
  select uploaded_by, storage_path
    into owner_id, object_path
  from public.files
  where id = p_file_id and status = 'uploading';

  if owner_id is null or owner_id <> auth.uid() then
    raise exception 'File upload record not found or access denied';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'shared-files' and o.name = object_path
  ) then
    raise exception 'Storage has not confirmed this file yet';
  end if;

  update public.files
    set status = 'complete', uploaded_at = now(), updated_at = now()
  where id = p_file_id and uploaded_by = auth.uid() and status = 'uploading';
end;
$$;
revoke all on function public.complete_file_upload(uuid) from public;
grant execute on function public.complete_file_upload(uuid) to authenticated;

alter table public.files enable row level security;

-- Signed-in admins see all rows, including hidden and pending uploads.
drop policy if exists "files_admin_select_all" on public.files;
create policy "files_admin_select_all"
on public.files for select to authenticated
using (public.has_app_role('admin'));

-- Members see completed, non-hidden files. They may also read their own pending
-- upload row so the client can retrieve its database-generated file number.
drop policy if exists "files_members_select_shared" on public.files;
create policy "files_members_select_shared"
on public.files for select to authenticated
using (
  public.has_app_role('user')
  and is_hidden = false
  and (
    status = 'complete'
    or (status = 'uploading' and uploaded_by = auth.uid())
  )
);

drop policy if exists "files_members_insert_pending" on public.files;
create policy "files_members_insert_pending"
on public.files for insert to authenticated
with check (
  (public.has_app_role('user') or public.has_app_role('admin'))
  and uploaded_by = auth.uid()
  and status = 'uploading'
  and is_hidden = false
  and storage_path like auth.uid()::text || '/%'
);

-- No direct UPDATE or DELETE policies for authenticated users.
-- Metadata edits and deletion are performed by the admin-only Edge Function.
grant select, insert on public.files to authenticated;
revoke update, delete, truncate, references, trigger on public.files from anon, authenticated;

-- Private bucket, with a database-level 1 GB per-object cap.
-- Supabase plan/global storage limits still apply; see README before using 1 GB uploads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shared-files', 'shared-files', false, 1073741824, null)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = null;

-- Uploads are limited to the currently signed-in account's own first-level folder.
drop policy if exists "shared_files_member_insert_own_folder" on storage.objects;
create policy "shared_files_member_insert_own_folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'shared-files'
  and (storage.foldername(name))[1] = auth.uid()::text
  and (public.has_app_role('user') or public.has_app_role('admin'))
);

-- Files can be downloaded/previewed only when the metadata row is visible to the caller.
drop policy if exists "shared_files_select_visible_files" on storage.objects;
create policy "shared_files_select_visible_files"
on storage.objects for select to authenticated
using (
  bucket_id = 'shared-files'
  and (
    public.has_app_role('admin')
    or exists (
      select 1 from public.files f
      where f.storage_path = storage.objects.name
        and f.status = 'complete'
        and f.is_hidden = false
    )
  )
);

-- Admins alone can directly delete Storage objects; regular users have no DELETE policy.
drop policy if exists "shared_files_admin_delete_only" on storage.objects;
create policy "shared_files_admin_delete_only"
on storage.objects for delete to authenticated
using (bucket_id = 'shared-files' and public.has_app_role('admin'));

-- Enable live updates for the file list. Safe to run more than once.
alter table public.files replica identity full;
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'files'
  ) then
    alter publication supabase_realtime add table public.files;
  end if;
end $$;

-- Confirm the tables are not available to unauthenticated visitors.
revoke all on public.files from anon;
