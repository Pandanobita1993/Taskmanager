-- TaskFlow Internal Company Announcements Migration
-- Run once in Supabase SQL Editor before deploying the announcements panel.

begin;

create table if not exists public.company_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 160),
  content text not null check (char_length(trim(content)) between 1 and 4000),
  priority text not null default 'normal' check (priority in ('normal', 'important', 'urgent')),
  target_office text,
  is_pinned boolean not null default false,
  is_active boolean not null default true,
  expires_at timestamptz,
  created_by uuid references public.app_users(id) on delete set null,
  created_by_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists company_announcements_feed_idx
  on public.company_announcements(is_active, is_pinned desc, created_at desc);

create or replace function public.set_company_announcements_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_company_announcements_updated_at on public.company_announcements;
create trigger trg_company_announcements_updated_at
  before update on public.company_announcements
  for each row execute function public.set_company_announcements_updated_at();

-- Permission check: HR/SysAdmin, delegated 'announcements' / 'manager' role, or active management_accounts staff
create or replace function public.can_manage_announcements()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user record;
  v_is_mgmt boolean := false;
begin
  select id, system_role, roles
  into v_user
  from public.app_users
  where auth_user_id = auth.uid()
    and is_active = true
    and employment_status in ('probation', 'official', 'handover')
  limit 1;

  if not found then
    return false;
  end if;

  if v_user.system_role in ('hr_admin', 'sys_admin')
     or 'announcements' = any(coalesce(v_user.roles, '{}'))
     or 'manager' = any(coalesce(v_user.roles, '{}')) then
    return true;
  end if;

  if to_regclass('public.management_accounts') is not null then
    execute 'select exists(select 1 from public.management_accounts where staff_id = $1 and is_active = true)'
      into v_is_mgmt
      using v_user.id;
    if v_is_mgmt then
      return true;
    end if;
  end if;

  return false;
end;
$$;

revoke all on function public.can_manage_announcements() from public;
grant execute on function public.can_manage_announcements() to authenticated;

drop function if exists public.get_my_staff_profile();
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
  is_active boolean,
  can_manage_announcements boolean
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
    u.is_active,
    public.can_manage_announcements() as can_manage_announcements
  from public.app_users u
  where u.auth_user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.get_my_staff_profile() from public;
grant execute on function public.get_my_staff_profile() to authenticated;

-- Hardened RLS: authenticated active staff only (zero anon access)
alter table public.company_announcements enable row level security;

drop policy if exists "Active staff can read active announcements" on public.company_announcements;
create policy "Active staff can read active announcements"
  on public.company_announcements for select to authenticated
  using (
    public.current_app_user_id() is not null
    and (is_active = true or public.can_manage_announcements())
  );

drop policy if exists "Authorized managers can insert announcements" on public.company_announcements;
create policy "Authorized managers can insert announcements"
  on public.company_announcements for insert to authenticated
  with check (public.can_manage_announcements());

drop policy if exists "Authorized managers can update announcements" on public.company_announcements;
create policy "Authorized managers can update announcements"
  on public.company_announcements for update to authenticated
  using (public.can_manage_announcements())
  with check (public.can_manage_announcements());

drop policy if exists "Authorized managers can delete announcements" on public.company_announcements;
create policy "Authorized managers can delete announcements"
  on public.company_announcements for delete to authenticated
  using (public.can_manage_announcements());

commit;
