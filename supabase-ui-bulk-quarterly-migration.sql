-- AN AN TaskFlow: Upgrade Migration for Bulk Task Completion & Multi-Task/Quarterly Recurring Schedules
-- Safe & Idempotent: Run this entire file once in Supabase SQL Editor.
begin;

-- =====================================================================
-- 1. UPGRADE RECURRING TASK TEMPLATES: QUARTERLY (ĐẦU / GIỮA / CUỐI QUÝ)
-- =====================================================================
alter table public.recurring_task_templates
  add column if not exists quarter_month integer;

-- Drop legacy anonymous/named frequency & schedule check constraints safely
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.recurring_task_templates'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%frequency%'
        or conname in (
          'recurring_task_templates_frequency_check',
          'recurring_task_templates_schedule_check',
          'recurring_task_templates_quarter_month_check'
        )
      )
  loop
    execute format('alter table public.recurring_task_templates drop constraint if exists %I', c.conname);
  end loop;
end $$;

alter table public.recurring_task_templates
  add constraint recurring_task_templates_quarter_month_check
    check (quarter_month is null or quarter_month between 1 and 3),
  add constraint recurring_task_templates_frequency_check
    check (frequency in ('quarterly', 'monthly', 'weekly', 'daily')),
  add constraint recurring_task_templates_schedule_check
    check (
      (frequency = 'quarterly' and month_day is not null and coalesce(quarter_month, 1) between 1 and 3)
      or (frequency = 'monthly' and month_day is not null)
      or (frequency = 'weekly' and week_day is not null)
      or frequency = 'daily'
    );

-- Drop old 4-arg recurring_next_date if needed and replace with 5-arg (with default p_quarter_month = 1)
drop function if exists public.recurring_next_date(text, integer, integer, date);

create or replace function public.recurring_next_date(
  p_frequency text,
  p_month_day integer,
  p_week_day integer,
  p_from date,
  p_quarter_month integer default 1
)
returns date
language plpgsql
immutable
set search_path = public
as $$
declare
  first_day date;
  candidate date;
  last_day integer;
  q_index integer;
  q_month integer;
  target_month integer;
begin
  if p_from is null then
    raise exception 'Thiếu ngày bắt đầu.';
  end if;

  if p_frequency = 'daily' then
    return p_from;
  elsif p_frequency = 'weekly' and p_week_day between 1 and 7 then
    return p_from + ((p_week_day - extract(isodow from p_from)::integer + 7) % 7);
  elsif p_frequency = 'monthly' and p_month_day between 1 and 31 then
    first_day := date_trunc('month', p_from)::date;
    last_day := extract(day from first_day + interval '1 month - 1 day')::integer;
    candidate := first_day + least(p_month_day, last_day) - 1;
    if candidate < p_from then
      first_day := (first_day + interval '1 month')::date;
      last_day := extract(day from first_day + interval '1 month - 1 day')::integer;
      candidate := first_day + least(p_month_day, last_day) - 1;
    end if;
    return candidate;
  elsif p_frequency = 'quarterly' and p_month_day between 1 and 31 and coalesce(p_quarter_month, 1) between 1 and 3 then
    q_month := coalesce(p_quarter_month, 1);
    q_index := ((extract(month from p_from)::integer - 1) / 3);
    target_month := q_index * 3 + q_month;
    first_day := make_date(extract(year from p_from)::integer, target_month, 1);
    last_day := extract(day from first_day + interval '1 month - 1 day')::integer;
    candidate := first_day + least(p_month_day, last_day) - 1;
    if candidate < p_from then
      first_day := (first_day + interval '3 months')::date;
      last_day := extract(day from first_day + interval '1 month - 1 day')::integer;
      candidate := first_day + least(p_month_day, last_day) - 1;
    end if;
    return candidate;
  end if;

  raise exception 'Lịch lặp không hợp lệ.';
end $$;

-- Render placeholders: {{thang}}, {{nam}}, {{ngay}}, {{quy}}, {{quy_truoc}}, {{nam_quy_truoc}}
create or replace function public.render_recurring_content_sql(p_content text, p_due_on date)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  cur_q integer := extract(quarter from p_due_on)::integer;
  prev_q integer := case when cur_q = 1 then 4 else cur_q - 1 end;
  prev_q_year integer := case when cur_q = 1 then extract(year from p_due_on)::integer - 1 else extract(year from p_due_on)::integer end;
  res text := p_content;
begin
  res := replace(res, '{{thang}}', to_char(p_due_on, 'MM'));
  res := replace(res, '{{nam}}', to_char(p_due_on, 'YYYY'));
  res := replace(res, '{{ngay}}', to_char(p_due_on, 'DD/MM/YYYY'));
  res := replace(res, '{{quy}}', cur_q::text);
  res := replace(res, '{{quy_truoc}}', prev_q::text);
  res := replace(res, '{{nam_quy_truoc}}', prev_q_year::text);
  return res;
end $$;

create or replace function public.generate_recurring_tasks(p_as_of date, p_staff_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r recurring_task_templates%rowtype;
  due_on date;
  task_uuid uuid;
  inserted integer;
  made integer := 0;
  per_rule integer;
  failures integer := 0;
  loops integer;
  contact text;
  rendered text;
begin
  if p_as_of is null then
    raise exception 'Thiếu ngày chạy.';
  end if;

  for r in
    select rt.*
    from recurring_task_templates rt
    join app_users u on u.id = rt.staff_id and u.is_active
    join clients c on c.id = rt.client_id and c.archived_at is null
    where rt.is_active
      and rt.next_run_on <= p_as_of
      and (p_staff_id is null or rt.staff_id = p_staff_id)
      and (rt.end_on is null or rt.next_run_on <= rt.end_on)
    order by rt.next_run_on, rt.id
    for update of rt skip locked
  loop
    begin
      due_on := r.next_run_on;
      per_rule := 0;
      loops := 0;
      select coalesce(nullif(trim(contact_name), ''), nullif(trim(contact_phone), ''), 'Người liên hệ cty')
        into contact
      from clients
      where id = r.client_id;

      while due_on <= p_as_of and (r.end_on is null or due_on <= r.end_on) and loops < 100 loop
        loops := loops + 1;
        insert into recurring_task_occurrences(template_id, scheduled_for)
        values (r.id, due_on)
        on conflict do nothing;
        get diagnostics inserted = row_count;

        if inserted = 1 then
          rendered := render_recurring_content_sql(r.content, due_on);
          insert into tasks(
            type, client_id, user_id, contact_person, content, notes,
            is_urgent, status, task_category, action_type,
            intake_date, recurring_template_id, recurring_for
          )
          values (
            'normal', r.client_id, r.staff_id::text, contact, rendered, r.notes,
            false, 'received', 'main', r.action_type,
            due_on, r.id, due_on
          )
          returning id into task_uuid;

          update recurring_task_occurrences
          set task_id = task_uuid
          where template_id = r.id and scheduled_for = due_on;
          per_rule := per_rule + 1;
        end if;

        update recurring_task_templates set last_generated_on = due_on where id = r.id;
        due_on := recurring_next_date(r.frequency, r.month_day, r.week_day, due_on + 1, coalesce(r.quarter_month, 1));
      end loop;

      update recurring_task_templates
      set next_run_on = due_on, last_error = null, updated_at = now()
      where id = r.id;
      made := made + per_rule;
    exception when others then
      update recurring_task_templates
      set last_error = 'Chưa tạo được việc: ' || sqlerrm, updated_at = now()
      where id = r.id;
      failures := failures + 1;
    end;
  end loop;

  return jsonb_build_object('created_count', made, 'failed_count', failures);
end $$;

-- Update single-template save_recurring_tasks to support quarterly + quarter_month
create or replace function public.save_recurring_tasks(p_staff_id uuid, p_template jsonb, p_client_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  tid uuid := nullif(p_template->>'id', '')::uuid;
  req uuid := (p_template->>'request_id')::uuid;
  freq text := p_template->>'frequency';
  md integer := nullif(p_template->>'month_day', '')::integer;
  wd integer := nullif(p_template->>'week_day', '')::integer;
  qm integer := case when p_template->>'frequency' = 'quarterly' then coalesce(nullif(p_template->>'quarter_month', '')::integer, 1) else null end;
  start_day date := (p_template->>'start_on')::date;
  end_day date := nullif(p_template->>'end_on', '')::date;
  next_day date;
  cid uuid;
  old_rule recurring_task_templates%rowtype;
  results jsonb := '[]'::jsonb;
  saved_id uuid;
begin
  if not exists(select 1 from app_users where id = p_staff_id and is_active) then
    raise exception 'Không xác định được nhân viên.';
  end if;
  if jsonb_typeof(p_template) is distinct from 'object' or req is null then
    raise exception 'Thiếu thông tin lịch.';
  end if;
  if coalesce(length(trim(p_template->>'content')), 0) not between 1 and 2000 or coalesce(length(p_template->>'notes'), 0) > 5000 then
    raise exception 'Nội dung cần có từ 1 đến 2.000 ký tự, ghi chú tối đa 5.000 ký tự.';
  end if;
  if coalesce(p_template->>'action_type', '') not in ('ke_toan', 'bhxh', 'nop_ho_so', 'ra_soat', 'dau_tu', 'khac') then
    raise exception 'Nghiệp vụ không hợp lệ.';
  end if;
  if start_day is null or (end_day is not null and end_day < start_day) then
    raise exception 'Ngày bắt đầu / kết thúc không hợp lệ.';
  end if;

  next_day := recurring_next_date(freq, md, wd, greatest(today, start_day), coalesce(qm, 1));

  if tid is not null then
    select * into old_rule from recurring_task_templates where id = tid and staff_id = p_staff_id for update;
    if not found then
      raise exception 'Không tìm thấy lịch của nhân viên này.';
    end if;
    if start_day < today and start_day <> old_rule.start_on then
      raise exception 'Ngày bắt đầu mới không được ở quá khứ.';
    end if;
    if not recurring_client_access(p_staff_id, old_rule.client_id) then
      raise exception 'Khách hàng đã lưu trữ hoặc không còn trong phạm vi phụ trách.';
    end if;
    if (freq, md, wd, qm, start_day) is not distinct from (old_rule.frequency, old_rule.month_day, old_rule.week_day, old_rule.quarter_month, old_rule.start_on) then
      next_day := old_rule.next_run_on;
    end if;
    update recurring_task_templates
    set content = trim(p_template->>'content'),
        notes = coalesce(p_template->>'notes', ''),
        action_type = p_template->>'action_type',
        frequency = freq,
        month_day = md,
        week_day = wd,
        quarter_month = qm,
        start_on = start_day,
        end_on = end_day,
        next_run_on = next_day,
        last_error = null,
        updated_at = now()
    where id = tid;
    results := jsonb_build_array(tid);
  else
    if start_day < today then
      raise exception 'Ngày bắt đầu không được ở quá khứ.';
    end if;
    if end_day is not null and next_day > end_day then
      raise exception 'Không có ngày tạo việc trong khoảng thời gian đã chọn.';
    end if;
    if coalesce(array_length(p_client_ids, 1), 0) not between 1 and 200 then
      raise exception 'Chọn từ 1 đến 200 khách hàng.';
    end if;
    for cid in select distinct unnest(p_client_ids) loop
      if not recurring_client_access(p_staff_id, cid) then
        raise exception 'Có khách hàng không thuộc phạm vi phụ trách hoặc đã lưu trữ.';
      end if;
      insert into recurring_task_templates(
        staff_id, client_id, request_id, content, notes, action_type,
        frequency, month_day, week_day, quarter_month, start_on, end_on, next_run_on
      )
      values (
        p_staff_id, cid, req, trim(p_template->>'content'), coalesce(p_template->>'notes', ''), p_template->>'action_type',
        freq, md, wd, qm, start_day, end_day, next_day
      )
      on conflict (staff_id, request_id, client_id) do nothing
      returning id into saved_id;
      if saved_id is null then
        select id into saved_id from recurring_task_templates
        where staff_id = p_staff_id and request_id = req and client_id = cid;
      end if;
      results := results || jsonb_build_array(saved_id);
    end loop;
  end if;

  return jsonb_build_object('ids', results, 'generation', sync_my_recurring_tasks(p_staff_id));
end $$;

-- Multi-task x Multi-client atomic batch setup
create or replace function public.save_recurring_tasks_batch(
  p_staff_id uuid,
  p_templates jsonb,
  p_client_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  item jsonb;
  idx integer := 0;
  req uuid;
  freq text;
  md integer;
  wd integer;
  qm integer;
  start_day date;
  end_day date;
  next_day date;
  cid uuid;
  results jsonb := '[]'::jsonb;
  saved_id uuid;
begin
  if not exists(select 1 from app_users where id = p_staff_id and is_active) then
    raise exception 'Không xác định được nhân viên.';
  end if;
  if jsonb_typeof(p_templates) is distinct from 'array' or jsonb_array_length(p_templates) not between 1 and 50 then
    raise exception 'Cần ít nhất 1 và tối đa 50 đầu việc định kỳ trong một lượt.';
  end if;
  if coalesce(array_length(p_client_ids, 1), 0) not between 1 and 200 then
    raise exception 'Chọn từ 1 đến 200 khách hàng.';
  end if;

  for cid in select distinct unnest(p_client_ids) loop
    if not recurring_client_access(p_staff_id, cid) then
      raise exception 'Có khách hàng không thuộc phạm vi phụ trách hoặc đã lưu trữ.';
    end if;
  end loop;

  for item in select value from jsonb_array_elements(p_templates) loop
    idx := idx + 1;
    if jsonb_typeof(item) is distinct from 'object' then
      raise exception 'Đầu việc thứ % không hợp lệ.', idx;
    end if;
    req := nullif(item->>'request_id', '')::uuid;
    if req is null then
      raise exception 'Thiếu mã yêu cầu tại đầu việc thứ %.', idx;
    end if;
    if coalesce(length(trim(item->>'content')), 0) not between 1 and 2000 or coalesce(length(item->>'notes'), 0) > 5000 then
      raise exception 'Đầu việc thứ %: Nội dung cần từ 1–2.000 ký tự, ghi chú tối đa 5.000 ký tự.', idx;
    end if;
    if coalesce(item->>'action_type', '') not in ('ke_toan', 'bhxh', 'nop_ho_so', 'ra_soat', 'dau_tu', 'khac') then
      raise exception 'Đầu việc thứ %: Nghiệp vụ không hợp lệ.', idx;
    end if;

    freq := item->>'frequency';
    md := nullif(item->>'month_day', '')::integer;
    wd := nullif(item->>'week_day', '')::integer;
    qm := case when freq = 'quarterly' then coalesce(nullif(item->>'quarter_month', '')::integer, 1) else null end;
    start_day := nullif(item->>'start_on', '')::date;
    end_day := nullif(item->>'end_on', '')::date;

    if start_day is null or start_day < today or (end_day is not null and end_day < start_day) then
      raise exception 'Đầu việc thứ %: Ngày bắt đầu / kết thúc không hợp lệ.', idx;
    end if;

    next_day := recurring_next_date(freq, md, wd, greatest(today, start_day), coalesce(qm, 1));
    if end_day is not null and next_day > end_day then
      raise exception 'Đầu việc thứ %: Không có ngày tạo việc trong khoảng thời gian đã chọn.', idx;
    end if;

    for cid in select distinct unnest(p_client_ids) loop
      insert into recurring_task_templates(
        staff_id, client_id, request_id, content, notes, action_type,
        frequency, month_day, week_day, quarter_month, start_on, end_on, next_run_on
      )
      values (
        p_staff_id, cid, req, trim(item->>'content'), coalesce(item->>'notes', ''), item->>'action_type',
        freq, md, wd, qm, start_day, end_day, next_day
      )
      on conflict (staff_id, request_id, client_id) do nothing
      returning id into saved_id;

      if saved_id is null then
        select id into saved_id
        from recurring_task_templates
        where staff_id = p_staff_id and request_id = req and client_id = cid;
      end if;
      results := results || jsonb_build_array(saved_id);
    end loop;
  end loop;

  return jsonb_build_object(
    'ids', results,
    'template_count', jsonb_array_length(p_templates),
    'generation', sync_my_recurring_tasks(p_staff_id)
  );
end $$;

create or replace function public.set_recurring_task_active(p_staff_id uuid, p_template_id uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r recurring_task_templates%rowtype;
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if p_active is null or not exists(select 1 from app_users where id = p_staff_id and is_active) then
    raise exception 'Không xác định được nhân viên.';
  end if;
  select * into r from recurring_task_templates where id = p_template_id and staff_id = p_staff_id for update;
  if not found then
    raise exception 'Không tìm thấy lịch của nhân viên này.';
  end if;
  if p_active and not recurring_client_access(p_staff_id, r.client_id) then
    raise exception 'Khách hàng đã lưu trữ hoặc không còn trong phạm vi phụ trách.';
  end if;
  if p_active and r.end_on < today then
    raise exception 'Lịch đã kết thúc. Hãy sửa ngày kết thúc trước khi bật lại.';
  end if;

  update recurring_task_templates
  set is_active = p_active,
      updated_at = now(),
      last_error = null,
      next_run_on = case
        when p_active and not r.is_active then recurring_next_date(r.frequency, r.month_day, r.week_day, greatest(today, r.start_on), coalesce(r.quarter_month, 1))
        else r.next_run_on
      end
  where id = r.id;

  return sync_my_recurring_tasks(p_staff_id);
end $$;

-- =====================================================================
-- 2. BULK TASK COMPLETION RPC (WITH BHXH DOSSIER PROOF GUARD)
-- =====================================================================
create or replace function public.batch_complete_tasks(
  p_task_ids uuid[],
  p_changed_by_id text,
  p_changed_by_name text,
  p_resolution_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  completed_ids uuid[];
  skipped_bhxh_ids uuid[];
begin
  if coalesce(array_length(p_task_ids, 1), 0) = 0 then
    return jsonb_build_object('completed_count', 0, 'skipped_bhxh_count', 0, 'completed_ids', '[]'::jsonb);
  end if;

  -- Identify BHXH dossiers (action_type='bhxh' with dossier_code) missing proof screenshot
  select coalesce(array_agg(t.id), '{}')
    into skipped_bhxh_ids
  from public.tasks t
  where t.id = any(p_task_ids)
    and t.status in ('received', 'in_progress')
    and t.action_type = 'bhxh'
    and coalesce(trim(t.dossier_code), '') <> ''
    and coalesce(trim(t.proof_file), '') = ''
    and coalesce(trim(t.proof_image), '') = '';

  perform set_config('taskflow.changed_by_id', coalesce(p_changed_by_id, ''), true);
  perform set_config('taskflow.changed_by_name', coalesce(nullif(trim(p_changed_by_name), ''), 'Hệ thống'), true);
  perform set_config('taskflow.action', 'Hoàn thành đồng loạt', true);

  with updated as (
    update public.tasks t
    set status = 'completed',
        completed_at = now(),
        resolution_note = case
          when coalesce(trim(p_resolution_note), '') <> '' then trim(p_resolution_note)
          else t.resolution_note
        end,
        updated_at = now()
    where t.id = any(p_task_ids)
      and t.status in ('received', 'in_progress')
      and not (t.id = any(skipped_bhxh_ids))
    returning t.id
  )
  select coalesce(array_agg(id), '{}') into completed_ids from updated;

  return jsonb_build_object(
    'completed_count', coalesce(array_length(completed_ids, 1), 0),
    'skipped_bhxh_count', coalesce(array_length(skipped_bhxh_ids, 1), 0),
    'completed_ids', to_jsonb(completed_ids),
    'skipped_bhxh_ids', to_jsonb(skipped_bhxh_ids)
  );
end $$;

revoke all on function
  public.recurring_next_date(text, integer, integer, date, integer),
  public.render_recurring_content_sql(text, date),
  public.save_recurring_tasks_batch(uuid, jsonb, uuid[]),
  public.batch_complete_tasks(uuid[], text, text, text)
from public, anon, authenticated;

grant execute on function
  public.sync_my_recurring_tasks(uuid),
  public.recurring_tasks_portal(uuid),
  public.save_recurring_tasks(uuid, jsonb, uuid[]),
  public.save_recurring_tasks_batch(uuid, jsonb, uuid[]),
  public.set_recurring_task_active(uuid, uuid, boolean),
  public.batch_complete_tasks(uuid[], text, text, text)
to anon, authenticated;

notify pgrst, 'reload schema';
commit;
