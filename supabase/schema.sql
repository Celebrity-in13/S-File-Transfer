-- S File Project database and storage foundation
-- Run this script in the SQL editor of the project's database.
begin;

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'portal' check (role in ('portal','admin')),
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 60),
  field_type text not null default 'text' check (field_type in ('text','textarea','date')),
  required boolean not null default false,
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.files (
  id uuid primary key,
  batch_id uuid not null,
  deleted boolean not null default false,
  storage_path text not null unique,
  original_name text not null check (length(original_name) between 1 and 255),
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes > 0),
  sender_name text not null check (length(btrim(sender_name)) between 1 and 80),
  description text not null check (length(btrim(description)) between 1 and 240),
  extra_fields jsonb not null default '{}'::jsonb,
  uploader_id uuid not null references auth.users(id),
  device jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  file_ids uuid[] not null default '{}',
  ip_address text,
  user_agent text,
  device jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Upgrade the first public build in place while preserving existing file metadata.
alter table public.profiles add column if not exists display_name text;
alter table public.files add column if not exists batch_id uuid;
alter table public.files add column if not exists deleted boolean not null default false;
alter table public.files add column if not exists extra_fields jsonb not null default '{}'::jsonb;
alter table public.files add column if not exists device jsonb not null default '{}'::jsonb;
update public.files set batch_id = gen_random_uuid() where batch_id is null;
alter table public.files alter column batch_id set default gen_random_uuid();
alter table public.files alter column batch_id set not null;
alter table public.activity_logs add column if not exists ip_address text;
alter table public.activity_logs add column if not exists user_agent text;
alter table public.activity_logs add column if not exists device jsonb not null default '{}'::jsonb;
alter table public.activity_logs add column if not exists file_ids uuid[] not null default '{}';

create index if not exists files_created_at_idx on public.files (created_at desc);
create index if not exists files_sender_name_idx on public.files (lower(sender_name));
create index if not exists files_batch_id_idx on public.files (batch_id);
create index if not exists activity_logs_created_at_idx on public.activity_logs (created_at desc);

-- New auth users start as shared portal users. Promote only the chosen admin account below.
create or replace function public.s_file_handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, display_name)
  values (new.id, 'portal', coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email,''),'@',1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_s_file_auth_user_created on auth.users;
create trigger on_s_file_auth_user_created
  after insert on auth.users
  for each row execute function public.s_file_handle_new_user();

insert into public.profiles (id, role, display_name)
select id, 'portal', coalesce(raw_user_meta_data->>'display_name', split_part(coalesce(email,''),'@',1))
from auth.users
on conflict (id) do nothing;

-- Role lookup is security-definer so policies do not recurse through profiles RLS.
create or replace function public.s_file_role()
returns text language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.s_file_extension_allowed(file_name text)
returns boolean language plpgsql stable security definer set search_path = public
as $$
declare
  configured text;
  extension text;
begin
  select coalesce(value #>> '{}', '*') into configured
  from public.app_settings where key = 'allowed_extensions';
  configured := lower(replace(coalesce(configured, '*'), ' ', ''));
  if configured = '*' then return true; end if;
  extension := lower(regexp_replace(file_name, '^.*\.', ''));
  return extension = any(regexp_split_to_array(configured, ','));
end;
$$;

-- Storage object inserts and file rows both enforce the administrator's current limits.
create or replace function public.s_file_validate_insert()
returns trigger language plpgsql security definer set search_path = public, storage
as $$
declare
  max_mb numeric;
  max_count integer;
  max_total_mb numeric;
  current_count integer;
  current_size bigint;
begin
  if new.uploader_id <> auth.uid() or public.s_file_role() not in ('portal','admin') then
    raise exception 'This account cannot add files.';
  end if;

  if length(btrim(new.sender_name)) = 0 or length(btrim(new.description)) = 0 then
    raise exception 'Name and description are required.';
  end if;

  select coalesce((value #>> '{}')::numeric, 50) into max_mb
    from public.app_settings where key = 'max_file_mb';
  select coalesce((value #>> '{}')::integer, 10) into max_count
    from public.app_settings where key = 'max_files_per_upload';
  select coalesce((value #>> '{}')::numeric, 200) into max_total_mb
    from public.app_settings where key = 'max_total_mb';

  if new.size_bytes > coalesce(max_mb, 50) * 1048576 then
    raise exception 'This file is above the current per-file size limit.';
  end if;
  if not public.s_file_extension_allowed(new.original_name) then
    raise exception 'This file type is not allowed.';
  end if;

  select count(*), coalesce(sum(size_bytes), 0) into current_count, current_size
  from public.files
  where batch_id = new.batch_id and uploader_id = new.uploader_id;

  if current_count >= coalesce(max_count, 10) then
    raise exception 'This upload contains more files than the current limit.';
  end if;
  if current_size + new.size_bytes > coalesce(max_total_mb, 200) * 1048576 then
    raise exception 'This upload is above the current total size limit.';
  end if;

  if not exists (
    select 1 from storage.objects
    where bucket_id = 'shared-files' and name = new.storage_path
  ) then
    raise exception 'The uploaded file could not be found in storage.';
  end if;

  if exists (
    select 1 from public.custom_fields field
    where field.enabled and field.required
      and coalesce(new.extra_fields->>field.id::text, '') = ''
  ) then
    raise exception 'Complete all required additional information fields.';
  end if;
  return new;
end;
$$;

drop trigger if exists s_file_validate_insert on public.files;
create trigger s_file_validate_insert before insert on public.files
for each row execute function public.s_file_validate_insert();

-- Default portal settings. Values are JSON so booleans and numbers remain typed.
insert into public.app_settings(key, value) values
  ('max_file_mb', '50'::jsonb),
  ('max_files_per_upload', '10'::jsonb),
  ('max_total_mb', '200'::jsonb),
  ('storage_capacity_mb', '5120'::jsonb),
  ('allowed_extensions', '"*"'::jsonb),
  ('portal_enabled', 'true'::jsonb),
  ('logo_url', '"./assets/logo.svg"'::jsonb)
on conflict (key) do nothing;

alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.custom_fields enable row level security;
alter table public.files enable row level security;
alter table public.activity_logs enable row level security;

-- Reset app-owned policies so older permissive rules cannot override this access gate.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
    where (schemaname = 'public' and tablename in ('profiles','app_settings','custom_fields','files','activity_logs'))
       or (schemaname = 'storage' and tablename = 'objects')
  loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end;
$$;

drop policy if exists "profiles self or admin read" on public.profiles;
create policy "profiles self or admin read" on public.profiles
  for select to authenticated using (id = auth.uid() or public.s_file_role() = 'admin');
drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles
  for update to authenticated using (public.s_file_role() = 'admin') with check (public.s_file_role() = 'admin');

drop policy if exists "settings portal read" on public.app_settings;
create policy "settings portal read" on public.app_settings
  for select to authenticated using (public.s_file_role() in ('portal','admin'));
drop policy if exists "settings admin insert" on public.app_settings;
create policy "settings admin insert" on public.app_settings
  for insert to authenticated with check (public.s_file_role() = 'admin');
drop policy if exists "settings admin update" on public.app_settings;
create policy "settings admin update" on public.app_settings
  for update to authenticated using (public.s_file_role() = 'admin') with check (public.s_file_role() = 'admin');
drop policy if exists "settings admin delete" on public.app_settings;
create policy "settings admin delete" on public.app_settings
  for delete to authenticated using (public.s_file_role() = 'admin');

drop policy if exists "custom fields portal read" on public.custom_fields;
create policy "custom fields portal read" on public.custom_fields
  for select to authenticated using (public.s_file_role() in ('portal','admin'));
drop policy if exists "custom fields admin insert" on public.custom_fields;
create policy "custom fields admin insert" on public.custom_fields
  for insert to authenticated with check (public.s_file_role() = 'admin');
drop policy if exists "custom fields admin update" on public.custom_fields;
create policy "custom fields admin update" on public.custom_fields
  for update to authenticated using (public.s_file_role() = 'admin') with check (public.s_file_role() = 'admin');
drop policy if exists "custom fields admin delete" on public.custom_fields;
create policy "custom fields admin delete" on public.custom_fields
  for delete to authenticated using (public.s_file_role() = 'admin');

drop policy if exists "files portal read" on public.files;
create policy "files portal read" on public.files
  for select to authenticated using (public.s_file_role() in ('portal','admin'));
drop policy if exists "files portal insert" on public.files;
create policy "files portal insert" on public.files
  for insert to authenticated with check (
    public.s_file_role() in ('portal','admin') and uploader_id = auth.uid()
  );
drop policy if exists "files admin delete" on public.files;
create policy "files admin delete" on public.files
  for delete to authenticated using (public.s_file_role() = 'admin');

drop policy if exists "activity admin read" on public.activity_logs;
create policy "activity admin read" on public.activity_logs
  for select to authenticated using (public.s_file_role() = 'admin');

-- The transfer bucket stays private. Only signed-in portal/admin sessions can read files.
insert into storage.buckets(id, name, public, file_size_limit)
values ('shared-files', 'shared-files', false, 2147483648)
on conflict (id) do update set public = false, file_size_limit = 2147483648;

-- Uploaded logos use a separate public read bucket; only admins can add or remove logos.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('portal-assets', 'portal-assets', true, 5242880, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/png','image/jpeg','image/webp','image/svg+xml'];

drop policy if exists "shared file signed-in read" on storage.objects;
create policy "shared file signed-in read" on storage.objects
  for select to authenticated using (
    bucket_id = 'shared-files' and public.s_file_role() in ('portal','admin')
  );
drop policy if exists "shared file limited insert" on storage.objects;
create policy "shared file limited insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'shared-files'
    and public.s_file_role() in ('portal','admin')
    and coalesce((metadata->>'size')::bigint, 0) > 0
    and coalesce((metadata->>'size')::bigint, 0) <= (
      select coalesce((value #>> '{}')::numeric, 50) * 1048576
      from public.app_settings where key = 'max_file_mb'
    )
    and public.s_file_extension_allowed(name)
  );
drop policy if exists "shared file admin update" on storage.objects;
create policy "shared file admin update" on storage.objects
  for update to authenticated using (
    bucket_id = 'shared-files' and public.s_file_role() = 'admin'
  ) with check (bucket_id = 'shared-files' and public.s_file_role() = 'admin');
drop policy if exists "shared file admin delete" on storage.objects;
create policy "shared file admin delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'shared-files' and public.s_file_role() = 'admin'
  );

drop policy if exists "portal logo public read" on storage.objects;
create policy "portal logo public read" on storage.objects
  for select to public using (bucket_id = 'portal-assets');
drop policy if exists "portal logo admin insert" on storage.objects;
create policy "portal logo admin insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'portal-assets' and public.s_file_role() = 'admin');
drop policy if exists "portal logo admin delete" on storage.objects;
create policy "portal logo admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'portal-assets' and public.s_file_role() = 'admin');

-- Realtime publishes only the tables required by the two portal screens.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'files') then
    alter publication supabase_realtime add table public.files;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings') then
    alter publication supabase_realtime add table public.app_settings;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'custom_fields') then
    alter publication supabase_realtime add table public.custom_fields;
  end if;
end;
$$;

commit;

-- After creating the two Auth users in the dashboard, assign their roles:
-- update public.profiles set role = 'admin', display_name = 'Sudip Biswas'
-- where id = (select id from auth.users where email = 'sudip13@sfileproject.com');
--
-- update public.profiles set role = 'portal', display_name = 'Shared Portal'
-- where id = (select id from auth.users where email = 'sudip@celebrity.com');
