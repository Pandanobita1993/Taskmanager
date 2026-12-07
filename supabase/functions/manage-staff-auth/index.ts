import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type EmploymentStatus = 'probation' | 'official' | 'handover' | 'resigned';
type SystemRole = 'staff' | 'hr_admin' | 'sys_admin';

const VALID_STATUSES: EmploymentStatus[] = ['probation', 'official', 'handover', 'resigned'];
const VALID_ROLES: SystemRole[] = ['staff', 'hr_admin', 'sys_admin'];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function stripAccents(value: string): string {
  return value
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeUsername(input: string): string {
  return stripAccents(input).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function generateDefaultUsername(fullName: string): string {
  const words = stripAccents(fullName)
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map(w => w.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  if (words.length <= 2) return words.join('');
  return words.slice(-2).join('');
}

function generateDefaultPassword(fullName: string, birthDate?: string | null): string {
  const words = stripAccents(fullName)
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map(w => w.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  const lastWord = words[words.length - 1] || 'staff';
  if (!birthDate) return `${lastWord}123456`;
  const match = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return `${lastWord}123456`;
  const yy = match[1].slice(2);
  const mm = match[2];
  const dd = match[3];
  return `${lastWord}${yy}${mm}${dd}`;
}

function toInternalEmail(username: string): string {
  return `${username}@taskflow.local`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: 'Server missing Supabase environment configuration' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Thiếu token xác thực' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return json({ error: 'Phiên đăng nhập không hợp lệ' }, 401);
  }

  const { data: actor, error: actorError } = await adminClient
    .from('app_users')
    .select('id, name, system_role, employment_status, is_active')
    .eq('auth_user_id', authData.user.id)
    .single();

  if (actorError || !actor || !actor.is_active || actor.employment_status === 'resigned') {
    return json({ error: 'Tài khoản của bạn không còn quyền truy cập hệ thống' }, 403);
  }

  if (actor.system_role !== 'hr_admin' && actor.system_role !== 'sys_admin') {
    return json({ error: 'Chỉ Quản trị nhân sự hoặc Quản trị bảo trì hệ thống mới có quyền thực hiện' }, 403);
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== 'string') {
    return json({ error: 'Yêu cầu không hợp lệ' }, 400);
  }

  const { action } = body;

  if (action === 'create_staff') {
    const name = String(body.name || '').trim();
    const department = String(body.department || 'Kế toán').trim();
    const office = String(body.office || '').trim();
    const roles = Array.isArray(body.roles) ? body.roles : [];
    const birthDate = body.birth_date ? String(body.birth_date).trim() : null;
    const employmentStatus: EmploymentStatus = VALID_STATUSES.includes(body.employment_status)
      ? body.employment_status
      : 'probation';
    const requestedRole: SystemRole = VALID_ROLES.includes(body.system_role)
      ? body.system_role
      : 'staff';

    if (!name) return json({ error: 'Vui lòng nhập họ và tên' }, 400);
    if (requestedRole !== 'staff' && actor.system_role !== 'sys_admin') {
      return json({ error: 'Chỉ Quản trị bảo trì hệ thống mới được cấp quyền quản trị' }, 403);
    }

    const username = normalizeUsername(String(body.username || '')) || generateDefaultUsername(name);
    if (username.length < 2) {
      return json({ error: 'Tên đăng nhập phải có ít nhất 2 ký tự chữ hoặc số' }, 400);
    }

    const { data: existingUsername } = await adminClient
      .from('app_users')
      .select('id')
      .ilike('username', username)
      .maybeSingle();
    if (existingUsername) {
      return json({ error: `Tên đăng nhập "${username}" đã tồn tại. Vui lòng đổi sang tên khác.` }, 409);
    }

    const password = String(body.password || '').trim() || generateDefaultPassword(name, birthDate);
    if (password.length < 6) {
      return json({ error: 'Mật khẩu phải có ít nhất 6 ký tự' }, 400);
    }

    const email = toInternalEmail(username);
    const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { system_role: requestedRole },
      ban_duration: employmentStatus === 'resigned' ? '876000h' : 'none',
    });

    if (createAuthError || !createdAuth.user) {
      return json({ error: `Không tạo được tài khoản đăng nhập: ${createAuthError?.message || 'Lỗi không xác định'}` }, 400);
    }

    const { data: createdProfile, error: insertError } = await adminClient
      .from('app_users')
      .insert([{
        auth_user_id: createdAuth.user.id,
        name,
        username,
        email,
        birth_date: birthDate || null,
        department,
        office,
        roles,
        employment_status: employmentStatus,
        system_role: requestedRole,
        is_admin: requestedRole !== 'staff',
        is_active: employmentStatus !== 'resigned',
        must_change_password: true,
        status_updated_at: new Date().toISOString(),
        status_updated_by: actor.id,
        status_note: body.status_note ? String(body.status_note).trim() : 'Tạo hồ sơ nhân sự mới',
      }])
      .select()
      .single();

    if (insertError || !createdProfile) {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      return json({ error: `Lỗi lưu hồ sơ nhân sự: ${insertError?.message || 'Lỗi không xác định'}` }, 400);
    }

    await adminClient.from('staff_audit_logs').insert([{
      target_user_id: createdProfile.id,
      actor_user_id: actor.id,
      action: 'create_staff',
      new_status: employmentStatus,
      new_role: requestedRole,
      note: `Tạo tài khoản "${username}"`,
    }]);

    return json({ user: createdProfile, username, temporary_password: password });
  }

  if (action === 'provision_auth') {
    const targetId = String(body.target_user_id || '').trim();
    if (!targetId) return json({ error: 'Thiếu ID nhân sự' }, 400);

    const { data: target, error: targetError } = await adminClient
      .from('app_users')
      .select('*')
      .eq('id', targetId)
      .single();
    if (targetError || !target) return json({ error: 'Không tìm thấy nhân sự' }, 404);
    if (target.auth_user_id) return json({ error: 'Nhân sự này đã có tài khoản đăng nhập' }, 400);

    const birthDate = body.birth_date ? String(body.birth_date).trim() : target.birth_date;
    const username = normalizeUsername(String(body.username || target.username || '')) || generateDefaultUsername(target.name);
    if (username.length < 2) return json({ error: 'Tên đăng nhập không hợp lệ' }, 400);

    const { data: duplicate } = await adminClient
      .from('app_users')
      .select('id')
      .ilike('username', username)
      .neq('id', target.id)
      .maybeSingle();
    if (duplicate) {
      return json({ error: `Tên đăng nhập "${username}" đã trùng với nhân sự khác` }, 409);
    }

    const password = String(body.password || '').trim() || generateDefaultPassword(target.name, birthDate);
    const email = toInternalEmail(username);
    const status: EmploymentStatus = VALID_STATUSES.includes(target.employment_status) ? target.employment_status : 'official';
    const role: SystemRole = VALID_ROLES.includes(target.system_role) ? target.system_role : 'staff';

    const { data: createdAuth, error: createAuthError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { system_role: role },
      ban_duration: status === 'resigned' ? '876000h' : 'none',
    });
    if (createAuthError || !createdAuth.user) {
      return json({ error: `Không tạo được tài khoản Auth: ${createAuthError?.message || 'Lỗi'}` }, 400);
    }

    const { error: updateError } = await adminClient
      .from('app_users')
      .update({
        auth_user_id: createdAuth.user.id,
        username,
        email,
        birth_date: birthDate || null,
        must_change_password: true,
      })
      .eq('id', target.id);

    if (updateError) {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      return json({ error: updateError.message }, 400);
    }

    await adminClient.from('staff_audit_logs').insert([{
      target_user_id: target.id,
      actor_user_id: actor.id,
      action: 'provision_auth',
      new_status: status,
      new_role: role,
      note: `Cấp tài khoản đăng nhập "${username}"`,
    }]);

    return json({ username, temporary_password: password });
  }

  if (action === 'update_staff') {
    const targetId = String(body.target_user_id || '').trim();
    if (!targetId) return json({ error: 'Thiếu ID nhân sự' }, 400);

    const { data: target, error: targetError } = await adminClient
      .from('app_users')
      .select('*')
      .eq('id', targetId)
      .single();
    if (targetError || !target) return json({ error: 'Không tìm thấy nhân sự' }, 404);

    const name = String(body.name ?? target.name).trim();
    const department = String(body.department ?? target.department).trim();
    const office = String(body.office ?? target.office).trim();
    const roles = Array.isArray(body.roles) ? body.roles : (target.roles || []);
    const birthDate = body.birth_date !== undefined ? (body.birth_date ? String(body.birth_date).trim() : null) : target.birth_date;
    const nextStatus: EmploymentStatus = VALID_STATUSES.includes(body.employment_status)
      ? body.employment_status
      : target.employment_status;
    const nextRole: SystemRole = VALID_ROLES.includes(body.system_role)
      ? body.system_role
      : target.system_role;
    const statusNote = body.status_note !== undefined ? String(body.status_note).trim() : target.status_note;

    if (!name) return json({ error: 'Họ và tên không được để trống' }, 400);

    if (nextRole !== target.system_role && actor.system_role !== 'sys_admin') {
      return json({ error: 'Chỉ Quản trị bảo trì hệ thống mới được thay đổi quyền quản trị' }, 403);
    }

    // Protect the last active sys_admin from being demoted or resigned
    if (target.system_role === 'sys_admin' && (nextRole !== 'sys_admin' || nextStatus === 'resigned')) {
      const { count } = await adminClient
        .from('app_users')
        .select('id', { count: 'exact', head: true })
        .eq('system_role', 'sys_admin')
        .eq('is_active', true)
        .neq('employment_status', 'resigned');
      if ((count || 0) <= 1) {
        return json({ error: 'Không thể hạ quyền hoặc cho nghỉ Quản trị bảo trì hệ thống cuối cùng' }, 400);
      }
    }

    const statusChanged = nextStatus !== target.employment_status;
    const roleChanged = nextRole !== target.system_role;

    const { data: updated, error: updateError } = await adminClient
      .from('app_users')
      .update({
        name,
        department,
        office,
        roles,
        birth_date: birthDate,
        employment_status: nextStatus,
        system_role: nextRole,
        is_admin: nextRole !== 'staff',
        is_active: nextStatus !== 'resigned',
        status_note: statusNote || null,
        ...(statusChanged ? { status_updated_at: new Date().toISOString(), status_updated_by: actor.id } : {}),
      })
      .eq('id', target.id)
      .select()
      .single();

    if (updateError) return json({ error: updateError.message }, 400);

    if (target.auth_user_id) {
      await adminClient.auth.admin.updateUserById(target.auth_user_id, {
        app_metadata: { system_role: nextRole },
        ban_duration: nextStatus === 'resigned' ? '876000h' : 'none',
      });
    }

    const auditAction = statusChanged ? 'status_change' : roleChanged ? 'role_change' : 'profile_update';
    await adminClient.from('staff_audit_logs').insert([{
      target_user_id: target.id,
      actor_user_id: actor.id,
      action: auditAction,
      old_status: target.employment_status,
      new_status: nextStatus,
      old_role: target.system_role,
      new_role: nextRole,
      note: statusNote || null,
    }]);

    return json({ user: updated });
  }

  if (action === 'reset_password') {
    const targetId = String(body.target_user_id || '').trim();
    if (!targetId) return json({ error: 'Thiếu ID nhân sự' }, 400);

    const { data: target, error: targetError } = await adminClient
      .from('app_users')
      .select('id, name, birth_date, auth_user_id, employment_status')
      .eq('id', targetId)
      .single();
    if (targetError || !target) return json({ error: 'Không tìm thấy nhân sự' }, 404);
    if (!target.auth_user_id) return json({ error: 'Nhân sự này chưa có tài khoản Auth để đặt lại mật khẩu' }, 400);

    const tempPassword = String(body.password || '').trim() || generateDefaultPassword(target.name, target.birth_date);
    if (tempPassword.length < 6) {
      return json({ error: 'Mật khẩu tạm phải có ít nhất 6 ký tự' }, 400);
    }

    const { error: resetError } = await adminClient.auth.admin.updateUserById(target.auth_user_id, {
      password: tempPassword,
    });
    if (resetError) return json({ error: resetError.message }, 400);

    await adminClient
      .from('app_users')
      .update({ must_change_password: true })
      .eq('id', target.id);

    await adminClient.from('staff_audit_logs').insert([{
      target_user_id: target.id,
      actor_user_id: actor.id,
      action: 'reset_password',
      note: 'Đặt lại mật khẩu mặc định / tạm thời',
    }]);

    return json({ temporary_password: tempPassword });
  }

  return json({ error: `Hành động không hỗ trợ: ${action}` }, 400);
});
