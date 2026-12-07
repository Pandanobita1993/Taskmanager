-- TaskFlow Staff Authentication, HR Statuses & Security Hardening Migration
-- Run in Supabase SQL Editor BEFORE deploying the login-enabled frontend.

begin;

-- 1. Extend public.app_users with login identity, HR status, and system role
alter table public.app_users
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null,
  add column if not exists username text,
  add column if not exists email text,
  add column if not exists birth_date date,
  add column if not exists employment_status text not null default 'official',
  add column if not exists system_role text not null default 'staff',
  add column if not exists must_change_password boolean not null default false,
  add column if not exists is_active boolean not null default true,
  add column if not exists status_updated_at timestamptz,
  add column if not exists status_updated_by uuid references public.app_users(id) on delete set null,
  add column if not exists status_note text;

alter table public.app_users drop constraint if exists app_users_employment_status_check;
alter table public.app_users
  add constraint app_users_employment_status_check
  check (employment_status in ('probation', 'official', 'handover', 'resigned'));

alter table public.app_users drop constraint if exists app_users_system_role_check;
alter table public.app_users
  add constraint app_users_system_role_check
  check (system_role in ('staff', 'hr_admin', 'sys_admin'));

create unique index if not exists app_users_username_unique_idx
  on public.app_users(lower(username)) where username is not null;

create unique index if not exists app_users_email_unique_idx
  on public.app_users(lower(email)) where email is not null;

-- Keep legacy is_admin flag in sync if it exists
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_users' and column_name = 'is_admin'
  ) then
    update public.app_users
    set system_role = 'sys_admin'
    where is_admin = true and system_role = 'staff';
  end if;
end $$;

-- 2. Immutable HR & System Audit Log
create table if not exists public.staff_audit_logs (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references public.app_users(id) on delete cascade,
  actor_user_id uuid references public.app_users(id) on delete set null,
  action text not null check (action in ('create_staff', 'status_change', 'role_change', 'reset_password', 'profile_update', 'provision_auth')),
  old_status text,
  new_status text,
  old_role text,
  new_role text,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists staff_audit_logs_target_idx on public.staff_audit_logs(target_user_id, created_at desc);
create index if not exists staff_audit_logs_created_idx on public.staff_audit_logs(created_at desc);

alter table public.staff_audit_logs enable row level security;

-- 3. Security helper functions (SECURITY DEFINER, strictly scoped to auth.uid())
create or replace function public.current_app_user_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.app_users
  where auth_user_id = auth.uid()
    and is_active = true
    and employment_status in ('probation', 'official', 'handover')
  limit 1;
$$;

create or replace function public.current_app_user_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select name from public.app_users
  where auth_user_id = auth.uid()
    and is_active = true
    and employment_status in ('probation', 'official', 'handover')
  limit 1;
$$;

create or replace function public.current_system_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select system_role from public.app_users
  where auth_user_id = auth.uid()
    and is_active = true
    and employment_status in ('probation', 'official', 'handover')
  limit 1;
$$;

create or replace function public.current_employment_status()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select employment_status from public.app_users
  where auth_user_id = auth.uid()
    and is_active = true
  limit 1;
$$;

create or replace function public.is_hr_or_sys_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_system_role() in ('hr_admin', 'sys_admin'), false);
$$;

create or replace function public.is_sys_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_system_role() = 'sys_admin', false);
$$;

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_hr_or_sys_admin();
$$;

-- Fetch authenticated user's own profile (never trust localStorage for identity/roles)
create or replace function public.get_my_staff_profile()
returns table (
  id uuid,
  name text,
  username text,
  department text,
  office text,
  roles text[],
  birth_date date,
  employment_status text,
  system_role text,
  must_change_password boolean,
  is_active boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    u.id,
    u.name,
    u.username,
    u.department,
    u.office,
    u.roles,
    u.birth_date,
    u.employment_status,
    u.system_role,
    u.must_change_password,
    u.is_active
  from public.app_users u
  where u.auth_user_id = auth.uid()
  limit 1;
$$;

-- Clear must_change_password ONLY for the currently authenticated user
create or replace function public.complete_first_password_change()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Chưa đăng nhập';
  end if;

  update public.app_users
  set must_change_password = false
  where auth_user_id = auth.uid();
end;
$$;

revoke all on function public.current_app_user_id() from public;
revoke all on function public.current_app_user_name() from public;
revoke all on function public.current_system_role() from public;
revoke all on function public.current_employment_status() from public;
revoke all on function public.is_hr_or_sys_admin() from public;
revoke all on function public.is_sys_admin() from public;
revoke all on function public.is_app_admin() from public;
revoke all on function public.get_my_staff_profile() from public;
revoke all on function public.complete_first_password_change() from public;

grant execute on function public.current_app_user_id() to authenticated;
grant execute on function public.current_app_user_name() to authenticated;
grant execute on function public.current_system_role() to authenticated;
grant execute on function public.current_employment_status() to authenticated;
grant execute on function public.is_hr_or_sys_admin() to authenticated;
grant execute on function public.is_sys_admin() to authenticated;
grant execute on function public.is_app_admin() to authenticated;
grant execute on function public.get_my_staff_profile() to authenticated;
grant execute on function public.complete_first_password_change() to authenticated;

-- 4. Lock down RLS: revoke anon access, enforce TO authenticated + active employment status

-- app_users
drop policy if exists "Device profiles can manage staff" on public.app_users;
drop policy if exists "Authenticated users can read staff" on public.app_users;
drop policy if exists "Users can update own profile" on public.app_users;
drop policy if exists "Admins can add staff" on public.app_users;
drop policy if exists "Admins can delete staff" on public.app_users;

create policy "Active staff can read active colleagues or admins read all"
  on public.app_users for select to authenticated
  using (
    (public.current_app_user_id() is not null and is_active = true and employment_status <> 'resigned')
    or public.is_hr_or_sys_admin()
  );

create policy "HR or SysAdmin can insert staff"
  on public.app_users for insert to authenticated
  with check (public.is_hr_or_sys_admin());

create policy "HR or SysAdmin can update staff"
  on public.app_users for update to authenticated
  using (public.is_hr_or_sys_admin())
  with check (public.is_hr_or_sys_admin());

-- staff_audit_logs (read-only for HR/SysAdmin; writes happen via service_role Edge Function)
drop policy if exists "HR or SysAdmin can read staff audit logs" on public.staff_audit_logs;
create policy "HR or SysAdmin can read staff audit logs"
  on public.staff_audit_logs for select to authenticated
  using (public.is_hr_or_sys_admin());

-- clients
drop policy if exists "Device profiles can manage clients" on public.clients;
drop policy if exists "Active staff can read clients" on public.clients;
drop policy if exists "Active staff can insert clients" on public.clients;
drop policy if exists "Active staff can update clients" on public.clients;
drop policy if exists "Admins can delete clients" on public.clients;

create policy "Active staff can read clients"
  on public.clients for select to authenticated
  using (public.current_app_user_id() is not null);

create policy "Active staff can insert clients"
  on public.clients for insert to authenticated
  with check (public.current_app_user_id() is not null);

create policy "Active staff can update clients"
  on public.clients for update to authenticated
  using (public.current_app_user_id() is not null and public.current_employment_status() <> 'handover')
  with check (public.current_app_user_id() is not null and public.current_employment_status() <> 'handover');

create policy "Admins can delete clients"
  on public.clients for delete to authenticated
  using (public.is_hr_or_sys_admin());

-- tasks
drop policy if exists "Device profiles can manage tasks" on public.tasks;
drop policy if exists "Active staff can read tasks" on public.tasks;
drop policy if exists "Active staff can insert tasks" on public.tasks;
drop policy if exists "Active staff can update tasks" on public.tasks;
drop policy if exists "Admins can delete tasks" on public.tasks;

create policy "Active staff can read tasks"
  on public.tasks for select to authenticated
  using (public.current_app_user_id() is not null);

create policy "Active staff can insert tasks"
  on public.tasks for insert to authenticated
  with check (public.current_app_user_id() is not null);

create policy "Active staff can update tasks"
  on public.tasks for update to authenticated
  using (public.current_app_user_id() is not null)
  with check (public.current_app_user_id() is not null);

create policy "Admins can delete tasks"
  on public.tasks for delete to authenticated
  using (public.is_hr_or_sys_admin());

-- report_settings
drop policy if exists "Device profiles can manage report settings" on public.report_settings;
drop policy if exists "Active staff can read report settings" on public.report_settings;
drop policy if exists "SysAdmins can manage report settings" on public.report_settings;

create policy "Active staff can read report settings"
  on public.report_settings for select to authenticated
  using (public.current_app_user_id() is not null);

create policy "SysAdmins can manage report settings"
  on public.report_settings for all to authenticated
  using (public.is_hr_or_sys_admin())
  with check (public.is_hr_or_sys_admin());

-- storage.objects (task-proofs bucket)
drop policy if exists "Device profiles can read proofs" on storage.objects;
drop policy if exists "Device profiles can upload proofs" on storage.objects;
drop policy if exists "Active staff can read proofs" on storage.objects;
drop policy if exists "Active staff can upload proofs" on storage.objects;

create policy "Active staff can read proofs"
  on storage.objects for select to authenticated
  using (bucket_id = 'task-proofs' and public.current_app_user_id() is not null);

create policy "Active staff can upload proofs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'task-proofs'
    and public.current_app_user_id() is not null
    and (storage.foldername(name))[1] = 'public'
  );

commit;
