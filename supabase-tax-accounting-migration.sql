-- Phân hệ Kế toán Thuế: Sổ nghĩa vụ thuế (XML), Bàn giao chứng từ, Đóng sổ & Quyết toán năm, Công văn & Thông báo Thuế
-- Chạy file này trong Supabase SQL Editor để đồng bộ dữ liệu toàn công ty.

create table if not exists public.tax_declarations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  tax_code text not null default '',
  form_code text not null,
  form_name text not null default '',
  tax_kind text not null default 'thue_gtgt',
  declaration_type text not null default 'official',
  supplement_number integer not null default 0,
  period_key text not null,
  period_label text not null default '',
  revenue numeric,
  input_tax numeric,
  output_tax numeric,
  carried_forward_in numeric,
  carried_forward_out numeric,
  payable_amount numeric,
  nsnn_sub_item text not null default '',
  status text not null default 'submitted',
  source_filename text not null default '',
  notes text not null default '',
  parsed_json jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists tax_declarations_client_period_idx
  on public.tax_declarations (client_id, period_key desc);
create index if not exists tax_declarations_tax_code_period_idx
  on public.tax_declarations (tax_code, period_key desc);

create table if not exists public.tax_document_checklists (
  id text primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  client_name text not null,
  tax_code text not null default '',
  period_key text not null,
  items jsonb not null default '{}'::jsonb,
  notes text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists tax_document_checklists_period_idx
  on public.tax_document_checklists (period_key, client_id);

create table if not exists public.tax_closing_checklists (
  id text primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  client_name text not null,
  tax_code text not null default '',
  fiscal_year integer not null,
  items jsonb not null default '{}'::jsonb,
  tndn_estimated_year numeric,
  tndn_prepaid_q1_q4 numeric,
  notes text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists tax_closing_checklists_year_idx
  on public.tax_closing_checklists (fiscal_year, client_id);

create table if not exists public.tax_authority_notices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  client_name text not null,
  tax_code text not null default '',
  notice_number text not null default '',
  authority_name text not null default '',
  category text not null default 'giai_trinh_hoa_don',
  received_on date,
  deadline_on date,
  status text not null default 'new',
  summary text not null,
  resolution_note text not null default '',
  created_by text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists tax_authority_notices_deadline_idx
  on public.tax_authority_notices (status, deadline_on asc);

-- Bật RLS tương thích chế độ nội bộ không đăng nhập (giống supabase-no-login-migration.sql)
alter table public.tax_declarations enable row level security;
alter table public.tax_document_checklists enable row level security;
alter table public.tax_closing_checklists enable row level security;
alter table public.tax_authority_notices enable row level security;

drop policy if exists "internal_all_tax_declarations" on public.tax_declarations;
create policy "internal_all_tax_declarations" on public.tax_declarations for all using (true) with check (true);

drop policy if exists "internal_all_tax_document_checklists" on public.tax_document_checklists;
create policy "internal_all_tax_document_checklists" on public.tax_document_checklists for all using (true) with check (true);

drop policy if exists "internal_all_tax_closing_checklists" on public.tax_closing_checklists;
create policy "internal_all_tax_closing_checklists" on public.tax_closing_checklists for all using (true) with check (true);

drop policy if exists "internal_all_tax_authority_notices" on public.tax_authority_notices;
create policy "internal_all_tax_authority_notices" on public.tax_authority_notices for all using (true) with check (true);
