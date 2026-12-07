-- Tối ưu tốc độ truy vấn Dashboard & PaymentFollowupReminder
-- Chạy file này trong Supabase SQL Editor.

-- 1. Composite index cho Dashboard (lọc theo user_id + status + sắp xếp thời gian)
create index if not exists tasks_user_status_created_idx
  on public.tasks (user_id, status, created_at desc);

create index if not exists tasks_user_status_completed_idx
  on public.tasks (user_id, status, completed_at desc nulls last, created_at desc);

-- 2. Bổ sung tham số p_summary_only cho bhxh_followup_portal để widget nhắc nhở không phải kéo toàn bộ bản ghi
create or replace function public.bhxh_followup_portal(p_staff_id uuid, p_summary_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  totals jsonb;
begin
  if not exists(select 1 from app_users where id = p_staff_id and is_active) then
    raise exception 'Không xác định được nhân viên đang hoạt động.';
  end if;

  select jsonb_build_object(
    'unpaid', count(*),
    'overdue', count(*) filter (where due_on < today),
    'attention', count(*) filter (where due_on <= today + 3 or next_reminder_on <= today or promised_on < today)
  ) into totals
  from payment_followups r
  where r.kind = 'bhxh'
    and bhxh_client_access(p_staff_id, r.client_id)
    and r.status not in ('paid', 'cancelled');

  if p_summary_only then
    return jsonb_build_object('today', today, 'summary', totals);
  end if;

  return jsonb_build_object(
    'today', today,
    'summary', totals,
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'tax_code', c.tax_code,
        'ins_code', to_jsonb(c)->>'ins_code',
        'units', bhxh_units_json(c.id),
        'contact_name', c.contact_name, 'contact_phone', c.contact_phone,
        'archived', c.archived_at is not null
      ) order by c.name)
      from clients c where bhxh_client_access(p_staff_id, c.id)
    ), '[]'::jsonb),
    'records', coalesce((
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'client_name', c.name, 'tax_code', c.tax_code,
        'client_archived', c.archived_at is not null,
        'unit_kind', u.kind, 'unit_code', coalesce(u.code, '')
      ) order by r.due_on, r.created_at)
      from payment_followups r
      join clients c on c.id = r.client_id
      left join bhxh_client_units u on u.id = r.unit_id
      where r.kind = 'bhxh' and bhxh_client_access(p_staff_id, r.client_id)
    ), '[]'::jsonb)
  );
end $$;
