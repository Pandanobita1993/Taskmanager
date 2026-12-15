-- Run the ENTIRE file after supabase-bhxh-units-migration.sql and supabase-bhxh-staff-permissions-migration.sql. Safe to rerun.
-- Adds atomic transfer of BHXH ledger data (C12 periods, payments, payment followups, default agency/account receiver)
-- from an old unit code to a new unit code of the same kind (e.g. employees -> employees) or from an unclassified legacy unit.
begin;

create or replace function public.transfer_bhxh_unit_data(
  p_staff_id uuid,
  p_request_id uuid,
  p_source_unit_id uuid,
  p_target_unit_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor text;
  src bhxh_client_units%rowtype;
  dst bhxh_client_units%rowtype;
  evt bhxh_unit_events%rowtype;
  src_rec bhxh_client_receivers%rowtype;
  dst_rec bhxh_client_receivers%rowtype;
  moved_periods integer := 0;
  moved_payments integer := 0;
  moved_followups integer := 0;
  copied_receiver boolean := false;
  transfer_note text;
  src_note text;
  snap jsonb;
begin
  select name into actor from app_users where id = p_staff_id and is_active;
  if actor is null then
    raise exception 'Không xác định được nhân viên đang hoạt động.';
  end if;

  if p_request_id is null or p_source_unit_id is null or p_target_unit_id is null then
    raise exception 'Thiếu thông tin mã đơn vị để tiếp chuyển.';
  end if;

  if p_source_unit_id = p_target_unit_id then
    raise exception 'Mã nguồn và mã đích phải khác nhau.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('bhxh-unit-request:' || p_request_id::text, 0));
  select * into evt from bhxh_unit_events where request_id = p_request_id;
  if found then
    if evt.actor_id <> p_staff_id or evt.unit_id <> p_target_unit_id then
      raise exception 'Mã yêu cầu đã dùng cho thao tác khác.';
    end if;
    return evt.snapshot;
  end if;

  select * into src from bhxh_client_units where id = p_source_unit_id;
  if not found then
    raise exception 'Không tìm thấy mã đơn vị cũ.';
  end if;

  select * into dst from bhxh_client_units where id = p_target_unit_id;
  if not found then
    raise exception 'Không tìm thấy mã đơn vị mới.';
  end if;

  if src.client_id <> dst.client_id then
    raise exception 'Chỉ được tiếp chuyển dữ liệu trong cùng một khách hàng.';
  end if;

  if not exists (select 1 from clients where id = dst.client_id and bhxh_client_access(p_staff_id, id)) then
    raise exception 'Khách hàng ngoài phạm vi BHXH.';
  end if;

  if to_regprocedure('public.bhxh_staff_can_manage(uuid)') is not null then
    if not bhxh_staff_can_manage(p_staff_id) then
      raise exception 'Cần nghiệp vụ BHXH hoặc kiêm nhiệm BHXH để tiếp chuyển dữ liệu.';
    end if;
  elsif not exists (select 1 from clients where id = dst.client_id and insurance_person = actor) then
    raise exception 'Chỉ nhân viên phụ trách BHXH được tiếp chuyển mã đơn vị.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('bhxh:' || dst.client_id::text, 0));

  select * into src from bhxh_client_units where id = p_source_unit_id for update;
  select * into dst from bhxh_client_units where id = p_target_unit_id for update;

  if not dst.is_active or trim(dst.code) = '' then
    raise exception 'Mã đơn vị nhận tiếp chuyển phải đang sử dụng và đã có mã số.';
  end if;

  if src.kind is not null and dst.kind is not null and src.kind <> dst.kind then
    raise exception 'Chỉ tiếp chuyển giữa các mã cùng nhóm (VD: cùng Người lao động) hoặc từ mã cũ chờ phân loại.';
  end if;

  -- Check for collisions before modifying any financial rows.
  if exists (
    select 1
    from bhxh_periods s
    join bhxh_periods t on t.unit_id = dst.id and t.period_on = s.period_on
    where s.unit_id = src.id
  ) then
    raise exception 'Mã mới đã có kỳ C12 trùng tháng với mã cũ. Vui lòng kiểm tra trước khi tiếp chuyển.';
  end if;

  if exists (
    select 1
    from bhxh_payments s
    join bhxh_payments t
      on t.unit_id = dst.id
     and not t.is_void
     and trim(t.reference) <> ''
     and lower(trim(t.reference)) = lower(trim(s.reference))
    where s.unit_id = src.id
      and not s.is_void
      and trim(s.reference) <> ''
  ) then
    raise exception 'Mã mới có mã chứng từ giao dịch bị trùng với mã cũ.';
  end if;

  if exists (
    select 1
    from payment_followups s
    join payment_followups t
      on t.unit_id = dst.id
     and t.kind = 'bhxh'
     and lower(regexp_replace(trim(t.period), '\s+', ' ', 'g')) = lower(regexp_replace(trim(s.period), '\s+', ' ', 'g'))
    where s.unit_id = src.id
      and s.kind = 'bhxh'
  ) then
    raise exception 'Mã mới đã có lịch sử nhắc khách trùng kỳ với mã cũ.';
  end if;

  update bhxh_periods
  set unit_id = dst.id,
      unit_code = coalesce(nullif(unit_code, ''), src.code)
  where unit_id = src.id;
  get diagnostics moved_periods = row_count;

  update bhxh_payments
  set unit_id = dst.id,
      unit_code = coalesce(nullif(unit_code, ''), src.code)
  where unit_id = src.id;
  get diagnostics moved_payments = row_count;

  update payment_followups
  set unit_id = dst.id,
      unit_code = coalesce(nullif(unit_code, ''), src.code)
  where unit_id = src.id and kind = 'bhxh';
  get diagnostics moved_followups = row_count;

  select * into src_rec from bhxh_client_receivers where unit_id = src.id;
  if found and src_rec.agency_id is not null and src_rec.account_id is not null then
    select * into dst_rec from bhxh_client_receivers where unit_id = dst.id for update;
    if not found or dst_rec.agency_id is null then
      insert into bhxh_client_receivers (unit_id, client_id, agency_id, account_id, version, updated_by, updated_at)
      values (dst.id, dst.client_id, src_rec.agency_id, src_rec.account_id, coalesce(dst_rec.version, 0) + 1, p_staff_id, now())
      on conflict (unit_id) do update
        set agency_id = excluded.agency_id,
            account_id = excluded.account_id,
            version = excluded.version,
            updated_by = excluded.updated_by,
            updated_at = excluded.updated_at;
      copied_receiver := true;
    end if;
  end if;

  src_note := case
    when src.notes like ('%Chuyển tiếp sang mã ' || dst.code || '%') then src.notes
    else trim(both E'\n' from concat_ws(E'\n', nullif(src.notes, ''), 'Đã chuyển tiếp sang mã ' || dst.code))
  end;

  update bhxh_client_units
  set is_active = false,
      notes = src_note,
      version = version + 1,
      updated_by = p_staff_id,
      updated_at = now()
  where id = src.id
    and (is_active or notes is distinct from src_note);

  transfer_note := 'Tiếp chuyển từ mã cũ ' || coalesce(nullif(src.code, ''), 'chưa có mã');
  update bhxh_client_units
  set kind = coalesce(dst.kind, src.kind),
      notes = case
        when dst.notes like ('%' || transfer_note || '%') then dst.notes
        else trim(both E'\n' from concat_ws(E'\n', nullif(dst.notes, ''), transfer_note))
      end,
      version = version + 1,
      updated_by = p_staff_id,
      updated_at = now()
  where id = dst.id;

  snap := jsonb_build_object(
    'source_unit_id', src.id,
    'source_code', src.code,
    'target_unit_id', dst.id,
    'target_code', dst.code,
    'moved_periods', moved_periods,
    'moved_payments', moved_payments,
    'moved_followups', moved_followups,
    'copied_receiver', copied_receiver
  );

  insert into bhxh_unit_events (request_id, unit_id, client_id, actor_id, actor_name, payload, snapshot)
  values (
    p_request_id,
    dst.id,
    dst.client_id,
    p_staff_id,
    actor,
    jsonb_build_object('action', 'transfer', 'source_unit_id', src.id, 'target_unit_id', dst.id),
    snap
  );

  return snap;
end $$;

revoke all on function public.transfer_bhxh_unit_data(uuid, uuid, uuid, uuid) from public;
grant execute on function public.transfer_bhxh_unit_data(uuid, uuid, uuid, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
