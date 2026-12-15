-- =====================================================================
-- TaskFlow - Hệ thống Sao lưu & Quản lý Máy Sao lưu cho Quản trị viên
-- Chạy file này trong Supabase SQL Editor (an toàn chạy lại nhiều lần - idempotent)
-- =====================================================================

begin;

-- 1. Cấu hình máy sao lưu cố định do Quản trị viên chỉ định (1 dòng duy nhất)
create table if not exists public.admin_backup_config (
  id integer primary key default 1 check (id = 1),
  designated_machine_id text,
  designated_machine_label text,
  designated_folder_name text,
  interval_days integer not null default 90 check (interval_days between 1 and 365),
  auto_backup_enabled boolean not null default true,
  last_backup_at timestamptz,
  last_backup_by uuid references public.app_users(id) on delete set null,
  last_backup_summary jsonb,
  updated_at timestamptz not null default now()
);

insert into public.admin_backup_config (id, interval_days, auto_backup_enabled)
values (1, 90, true)
on conflict (id) do nothing;

-- 2. Nhật ký các lần sao lưu toàn hệ thống
create table if not exists public.admin_backup_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.app_users(id) on delete set null,
  actor_name text,
  machine_id text,
  machine_label text,
  trigger_mode text not null default 'manual' check (trigger_mode in ('manual', 'scheduled_auto', 'cli')),
  table_count integer not null default 0,
  total_rows bigint not null default 0,
  storage_files integer not null default 0,
  folder_name text,
  created_at timestamptz not null default now()
);

create index if not exists admin_backup_logs_created_idx on public.admin_backup_logs(created_at desc);

alter table public.admin_backup_config enable row level security;
alter table public.admin_backup_logs enable row level security;

drop policy if exists "Admins can read backup config" on public.admin_backup_config;
drop policy if exists "Admins can update backup config" on public.admin_backup_config;
drop policy if exists "Admins can insert backup config" on public.admin_backup_config;
drop policy if exists "Admins can read backup logs" on public.admin_backup_logs;
drop policy if exists "Admins can insert backup logs" on public.admin_backup_logs;

create policy "Admins can read backup config"
  on public.admin_backup_config for select to authenticated
  using (public.is_hr_or_sys_admin());

create policy "Admins can insert backup config"
  on public.admin_backup_config for insert to authenticated
  with check (public.is_hr_or_sys_admin());

create policy "Admins can update backup config"
  on public.admin_backup_config for update to authenticated
  using (public.is_hr_or_sys_admin())
  with check (public.is_hr_or_sys_admin());

create policy "Admins can read backup logs"
  on public.admin_backup_logs for select to authenticated
  using (public.is_hr_or_sys_admin());

create policy "Admins can insert backup logs"
  on public.admin_backup_logs for insert to authenticated
  with check (public.is_hr_or_sys_admin());

-- 3. RPC lấy danh mục toàn bộ bảng, cấu trúc cột/khóa trung lập, số dòng và file Storage
create or replace function public.admin_backup_catalog()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_count bigint;
  v_cols jsonb;
  v_pk jsonb;
  v_fks jsonb;
  v_tables jsonb := '[]'::jsonb;
  v_storage jsonb := '[]'::jsonb;
  v_config jsonb;
  v_logs jsonb;
begin
  if not public.is_hr_or_sys_admin() then
    raise exception 'Chỉ tài khoản Quản trị mới có quyền truy xuất sao lưu hệ thống.';
  end if;

  for r in
    select c.oid, c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname not in ('app_secrets', 'management_sessions', 'management_login_attempts')
    order by c.relname
  loop
    execute format('select count(*) from public.%I', r.table_name) into v_count;

    select coalesce(jsonb_agg(jsonb_build_object(
      'name', a.attname,
      'type', format_type(a.atttypid, a.atttypmod),
      'nullable', not a.attnotnull,
      'default', pg_get_expr(d.adbin, d.adrelid)
    ) order by a.attnum), '[]'::jsonb)
    into v_cols
    from pg_attribute a
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped;

    select coalesce(jsonb_agg(a.attname order by k.ord), '[]'::jsonb)
    into v_pk
    from pg_constraint con
    cross join lateral unnest(con.conkey) with ordinality as k(attnum, ord)
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
    where con.conrelid = r.oid and con.contype = 'p';

    select coalesce(jsonb_agg(jsonb_build_object(
      'constraint', con.conname,
      'ref_table', ref_cls.relname,
      'definition', pg_get_constraintdef(con.oid)
    )), '[]'::jsonb)
    into v_fks
    from pg_constraint con
    join pg_class ref_cls on ref_cls.oid = con.confrelid
    join pg_namespace ref_ns on ref_ns.oid = ref_cls.relnamespace
    where con.conrelid = r.oid
      and con.contype = 'f'
      and ref_ns.nspname = 'public';

    v_tables := v_tables || jsonb_build_array(jsonb_build_object(
      'name', r.table_name,
      'rows', v_count,
      'columns', v_cols,
      'primary_key', v_pk,
      'foreign_keys', v_fks
    ));
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'bucket_id', s.bucket_id,
    'name', s.name,
    'created_at', s.created_at
  ) order by s.bucket_id, s.name), '[]'::jsonb)
  into v_storage
  from storage.objects s
  where s.name not like '%/.emptyFolderPlaceholder';

  select row_to_json(cfg)::jsonb into v_config
  from public.admin_backup_config cfg
  where cfg.id = 1;

  select coalesce(jsonb_agg(row_to_json(l) order by l.created_at desc), '[]'::jsonb)
  into v_logs
  from (select * from public.admin_backup_logs order by created_at desc limit 10) l;

  return jsonb_build_object(
    'server_version', current_setting('server_version'),
    'config', v_config,
    'recent_logs', v_logs,
    'tables', v_tables,
    'storage_objects', v_storage
  );
end;
$$;

-- 4. RPC đọc dữ liệu từng trang của bất kỳ bảng nào (vượt qua RLS chỉ cho Quản trị viên)
create or replace function public.admin_backup_table_rows(
  p_table text,
  p_offset integer default 0,
  p_limit integer default 1000
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_oid oid;
  v_order_cols text;
  v_rows jsonb;
begin
  if not public.is_hr_or_sys_admin() then
    raise exception 'Chỉ tài khoản Quản trị mới có quyền đọc dữ liệu sao lưu.';
  end if;

  if p_table in ('app_secrets', 'management_sessions', 'management_login_attempts') then
    raise exception 'Bảng này không nằm trong danh mục xuất sao lưu Web.';
  end if;

  select c.oid into v_oid
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname = p_table;

  if v_oid is null then
    raise exception 'Không tìm thấy bảng: %', p_table;
  end if;

  select string_agg(format('%I', a.attname), ', ' order by k.ord)
  into v_order_cols
  from pg_constraint con
  cross join lateral unnest(con.conkey) with ordinality as k(attnum, ord)
  join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
  where con.conrelid = v_oid and con.contype = 'p';

  if v_order_cols is null or v_order_cols = '' then
    v_order_cols := 'ctid';
  end if;

  execute format(
    'select coalesce(jsonb_agg(row_to_json(t)), ''[]''::jsonb) from (select * from public.%I order by %s limit %s offset %s) t',
    p_table,
    v_order_cols,
    greatest(1, least(p_limit, 2500)),
    greatest(0, p_offset)
  ) into v_rows;

  return coalesce(v_rows, '[]'::jsonb);
end;
$$;

-- 5. RPC xuất định nghĩa hàm RPC, index và RLS policy hiện hành (định dạng đóng SQL)
create or replace function public.admin_backup_ddl()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sql text := E'-- TaskFlow Functions & Indexes Snapshot\n\n';
  r record;
begin
  if not public.is_hr_or_sys_admin() then
    raise exception 'Chỉ tài khoản Quản trị mới có quyền xuất cấu trúc SQL.';
  end if;

  for r in
    select pg_get_functiondef(p.oid) as fn_def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
    order by p.proname
  loop
    v_sql := v_sql || r.fn_def || E';\n\n';
  end loop;

  for r in
    select pg_get_indexdef(i.indexrelid) as idx_def
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and not i.indisprimary
    order by c.relname
  loop
    v_sql := v_sql || r.idx_def || E';\n';
  end loop;

  return v_sql;
end;
$$;

-- 6. RPC ghi nhận kết quả sao lưu & cập nhật thời điểm sao lưu gần nhất
create or replace function public.admin_record_backup_run(
  p_machine_id text,
  p_machine_label text,
  p_trigger_mode text,
  p_table_count integer,
  p_total_rows bigint,
  p_storage_files integer,
  p_folder_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := public.current_app_user_id();
  v_actor_name text := public.current_app_user_name();
  v_summary jsonb;
begin
  if not public.is_hr_or_sys_admin() then
    raise exception 'Chỉ tài khoản Quản trị mới có quyền ghi nhật ký sao lưu.';
  end if;

  v_summary := jsonb_build_object(
    'folder_name', p_folder_name,
    'machine_label', p_machine_label,
    'trigger_mode', p_trigger_mode,
    'table_count', p_table_count,
    'total_rows', p_total_rows,
    'storage_files', p_storage_files,
    'actor_name', v_actor_name
  );

  insert into public.admin_backup_logs (
    actor_user_id, actor_name, machine_id, machine_label,
    trigger_mode, table_count, total_rows, storage_files, folder_name
  ) values (
    v_actor_id, v_actor_name, p_machine_id, p_machine_label,
    case when p_trigger_mode in ('manual', 'scheduled_auto', 'cli') then p_trigger_mode else 'manual' end,
    coalesce(p_table_count, 0),
    coalesce(p_total_rows, 0),
    coalesce(p_storage_files, 0),
    p_folder_name
  );

  update public.admin_backup_config
  set last_backup_at = now(),
      last_backup_by = v_actor_id,
      last_backup_summary = v_summary,
      updated_at = now()
  where id = 1;

  return v_summary;
end;
$$;

grant execute on function public.admin_backup_catalog() to authenticated;
grant execute on function public.admin_backup_table_rows(text, integer, integer) to authenticated;
grant execute on function public.admin_backup_ddl() to authenticated;
grant execute on function public.admin_record_backup_run(text, text, text, integer, bigint, integer, text) to authenticated;

commit;
