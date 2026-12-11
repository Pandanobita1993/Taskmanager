import React, { useState } from 'react';
import { Plus, Edit2, KeyRound, UserPlus, UserX, History } from 'lucide-react';
import type { UserFormData } from './adminTypes';
import { OFFICES, getOffice } from '../../lib/offices';
import {
  EMPLOYMENT_STATUS_META,
  SYSTEM_ROLE_META,
  generateDefaultPassword,
  generateDefaultUsername,
  normalizeUsername,
  type EmploymentStatus,
  type SystemRole,
} from '../../lib/staffAuth';

interface AdminUsersTabProps {
  users: any[];
  auditLogs: any[];
  currentSystemRole: SystemRole;
  userActionBusy: boolean;
  credentialNotice: string;
  showUserForm: boolean;
  userForm: UserFormData;
  setUserForm: React.Dispatch<React.SetStateAction<UserFormData>>;
  onOpenAddUser: () => void;
  onCloseUserForm: () => void;
  onSaveUser: (e: React.FormEvent) => void;
  onToggleUserRole: (role: string) => void;
  onEditUser: (user: any) => void;
  onDeleteUser: (user: any) => void;
  onProvisionAuth: (user: any) => void;
  onResetPassword: (user: any) => void;
}

const STATUS_OPTIONS: EmploymentStatus[] = ['probation', 'official', 'handover', 'resigned'];
const ROLE_OPTIONS: SystemRole[] = ['staff', 'hr_admin', 'sys_admin'];

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  users,
  auditLogs,
  currentSystemRole,
  userActionBusy,
  credentialNotice,
  showUserForm,
  userForm,
  setUserForm,
  onOpenAddUser,
  onCloseUserForm,
  onSaveUser,
  onToggleUserRole,
  onEditUser,
  onDeleteUser,
  onProvisionAuth,
  onResetPassword,
}) => {
  const [officeFilter, setOfficeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [showAuditLogs, setShowAuditLogs] = useState(false);

  const visibleUsers = users.filter((user) => {
    if (officeFilter && getOffice(user.office) !== officeFilter) return false;
    const status = (user.employment_status || (user.is_active === false ? 'resigned' : 'official')) as EmploymentStatus;
    if (statusFilter === 'active') return status !== 'resigned';
    if (statusFilter && status !== statusFilter) return false;
    return true;
  });

  const isCreating = !userForm.id;
  const previewPassword = generateDefaultPassword(userForm.name, userForm.birth_date);
  const canAssignAdminRole = currentSystemRole === 'sys_admin';

  const userNameById = new Map(users.map((u) => [u.id, u.name]));

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Quản lý nhân sự & tài khoản đăng nhập</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Tài khoản được cấp tự động theo tên không dấu và mật khẩu mặc định (tên + ngày sinh yymmdd).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAuditLogs((v) => !v)}
              className="px-3 py-2 rounded-md border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5"
            >
              <History size={16} />
              Nhật ký thay đổi ({auditLogs.length})
            </button>
            <button
              type="button"
              onClick={onOpenAddUser}
              className="bg-blue-600 text-white px-4 py-2 rounded-md flex items-center gap-2 hover:bg-blue-700 text-sm font-medium"
            >
              <Plus size={18} /> Thêm nhân sự
            </button>
          </div>
        </div>

        {credentialNotice && (
          <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {credentialNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700 mb-5">
          <label className="flex items-center gap-2">
            Văn phòng
            <select value={officeFilter} onChange={e => setOfficeFilter(e.target.value)} className="px-3 py-2 border rounded-lg bg-white">
              <option value="">Tất cả văn phòng</option>
              {OFFICES.map(office => <option key={office} value={office}>{office}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Trạng thái
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 border rounded-lg bg-white">
              <option value="active">Đang làm việc (trừ Đã nghỉ)</option>
              <option value="">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{EMPLOYMENT_STATUS_META[s].label}</option>
              ))}
            </select>
          </label>
          <span className="text-gray-500">{visibleUsers.length} nhân sự</span>
        </div>

        {showUserForm && (
          <form onSubmit={onSaveUser} className="bg-gray-50 p-5 rounded-xl mb-6 border border-gray-200 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Họ và tên *</label>
                <input
                  required
                  type="text"
                  placeholder="Ví dụ: Ngô Minh Tiến"
                  value={userForm.name}
                  onChange={e => {
                    const name = e.target.value;
                    setUserForm((prev) => ({
                      ...prev,
                      name,
                      username: !prev.id && !prev.usernameManuallyEdited ? generateDefaultUsername(name) : prev.username,
                    }));
                  }}
                  className="w-full px-3 py-2 border rounded-md bg-white"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Ngày sinh (tạo mật khẩu mặc định)</label>
                <input
                  type="date"
                  value={userForm.birth_date}
                  onChange={e => setUserForm({ ...userForm, birth_date: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md bg-white"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Tên đăng nhập *</label>
                <input
                  required={isCreating}
                  disabled={!isCreating && Boolean(userForm.has_auth)}
                  type="text"
                  placeholder="minhtien"
                  value={userForm.username}
                  onChange={e => setUserForm({
                    ...userForm,
                    username: normalizeUsername(e.target.value),
                    usernameManuallyEdited: true,
                  })}
                  className="w-full px-3 py-2 border rounded-md bg-white font-mono disabled:bg-gray-100 disabled:text-gray-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Nghiệp vụ chính</label>
                <select value={userForm.department} onChange={e => setUserForm({ ...userForm, department: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-white">
                  <option value="Kế toán">Kế toán</option>
                  <option value="BHXH">Bảo hiểm xã hội</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Văn phòng *</label>
                <select required value={userForm.office} onChange={e => setUserForm({ ...userForm, office: e.target.value })} className="w-full px-3 py-2 border rounded-md bg-white">
                  {OFFICES.map(office => <option key={office} value={office}>{office}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Trạng thái nhân sự *</label>
                <select
                  value={userForm.employment_status}
                  onChange={e => setUserForm({ ...userForm, employment_status: e.target.value as EmploymentStatus })}
                  className="w-full px-3 py-2 border rounded-md bg-white"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>{EMPLOYMENT_STATUS_META[s].label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Quyền hệ thống</label>
                <select
                  value={userForm.system_role}
                  disabled={!canAssignAdminRole}
                  onChange={e => setUserForm({ ...userForm, system_role: e.target.value as SystemRole })}
                  className="w-full px-3 py-2 border rounded-md bg-white disabled:bg-gray-100 disabled:text-gray-500"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>{SYSTEM_ROLE_META[r].label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Ghi chú / Lý do thay đổi trạng thái</label>
              <input
                type="text"
                placeholder="Ví dụ: Bắt đầu thử việc / Bàn giao hồ sơ khách hàng A / Nghỉ việc từ ngày..."
                value={userForm.status_note}
                onChange={e => setUserForm({ ...userForm, status_note: e.target.value })}
                className="w-full px-3 py-2 border rounded-md bg-white text-sm"
              />
            </div>

            {isCreating && userForm.username && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                Thông tin cấp mới dự kiến: Tên đăng nhập <strong className="font-mono">{userForm.username}</strong>
                {previewPassword ? (
                  <> · Mật khẩu mặc định <strong className="font-mono">{previewPassword}</strong> (ép đổi mật khẩu ở lần đăng nhập đầu tiên)</>
                ) : (
                  <> · Nhập thêm <strong>Ngày sinh</strong> để tự sinh mật khẩu mặc định dạng <code className="font-mono">ten+yymmdd</code></>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-2">Quyền hạn kiêm nhiệm thêm:</label>
              <div className="flex gap-4 flex-wrap text-sm">
                {userForm.department !== 'Kế toán' && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={userForm.roles.includes('ketoan')} onChange={() => onToggleUserRole('ketoan')} /> Kiêm Kế toán
                  </label>
                )}
                {userForm.department !== 'BHXH' && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={userForm.roles.includes('bhxh')} onChange={() => onToggleUserRole('bhxh')} /> Kiêm BHXH
                  </label>
                )}
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={userForm.roles.includes('gpkd')} onChange={() => onToggleUserRole('gpkd')} /> Hồ sơ GPKD
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={userForm.roles.includes('dt')} onChange={() => onToggleUserRole('dt')} /> Chứng nhận đầu tư
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={userForm.roles.includes('khac')} onChange={() => onToggleUserRole('khac')} /> Việc khác
                </label>
                <label className="flex items-center gap-2 font-medium text-blue-700">
                  <input type="checkbox" checked={userForm.roles.includes('announcements')} onChange={() => onToggleUserRole('announcements')} /> Đăng thông báo nội bộ
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onCloseUserForm} className="px-4 py-2 bg-gray-200 rounded-md text-sm">Hủy</button>
              <button type="submit" disabled={userActionBusy} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium disabled:opacity-50">
                {userActionBusy ? 'Đang lưu...' : 'Lưu nhân sự'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 border-y border-gray-200">
                <th className="py-3 px-4 font-medium text-gray-600">Họ và tên / Tài khoản</th>
                <th className="py-3 px-4 font-medium text-gray-600">Trạng thái</th>
                <th className="py-3 px-4 font-medium text-gray-600">Quyền hệ thống</th>
                <th className="py-3 px-4 font-medium text-gray-600">Văn phòng / Nghiệp vụ</th>
                <th className="py-3 px-4 font-medium text-gray-600">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibleUsers.map(u => {
                const status = (u.employment_status || (u.is_active === false ? 'resigned' : 'official')) as EmploymentStatus;
                const role = (u.system_role || 'staff') as SystemRole;
                const statusMeta = EMPLOYMENT_STATUS_META[status] || EMPLOYMENT_STATUS_META.official;
                const roleMeta = SYSTEM_ROLE_META[role] || SYSTEM_ROLE_META.staff;
                return (
                  <tr key={u.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-gray-900">{u.name}</div>
                      <div className="text-xs text-gray-500 font-mono mt-0.5">
                        {u.auth_user_id ? `@${u.username || 'chua-dat-ten'}` : <span className="text-amber-700 font-sans">Chưa cấp tài khoản đăng nhập</span>}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>
                      {u.status_note && <div className="text-[11px] text-gray-400 mt-1 max-w-[180px] truncate" title={u.status_note}>{u.status_note}</div>}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${roleMeta.badgeClass}`}>
                          {roleMeta.label}
                        </span>
                        {u.roles?.includes('announcements') && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                            Đăng thông báo
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold bg-blue-50 text-blue-700 rounded-full px-2.5 py-0.5">{getOffice(u.office)}</span>
                        <span className="text-xs text-gray-700">{u.department}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <button type="button" title="Sửa / Đổi trạng thái" onClick={() => onEditUser(u)} className="p-1.5 rounded text-gray-500 hover:bg-blue-50 hover:text-blue-600">
                          <Edit2 size={16} />
                        </button>
                        {!u.auth_user_id ? (
                          <button type="button" title="Cấp tài khoản đăng nhập" onClick={() => onProvisionAuth(u)} disabled={userActionBusy} className="p-1.5 rounded text-amber-600 hover:bg-amber-50">
                            <UserPlus size={16} />
                          </button>
                        ) : (
                          <button type="button" title="Đặt lại mật khẩu mặc định" onClick={() => onResetPassword(u)} disabled={userActionBusy} className="p-1.5 rounded text-gray-500 hover:bg-indigo-50 hover:text-indigo-600">
                            <KeyRound size={16} />
                          </button>
                        )}
                        {status !== 'resigned' && (
                          <button type="button" title="Chuyển trạng thái Đã nghỉ & khóa tài khoản" onClick={() => onDeleteUser(u)} disabled={userActionBusy} className="p-1.5 rounded text-gray-400 hover:bg-rose-50 hover:text-rose-600">
                            <UserX size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visibleUsers.length === 0 && (
                <tr><td colSpan={5} className="p-6 text-center text-gray-500">Không có nhân sự phù hợp bộ lọc.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAuditLogs && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-base font-semibold text-gray-800 mb-4">Nhật ký thay đổi nhân sự gần đây</h3>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-gray-500">Chưa có nhật ký thay đổi nào.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-y border-gray-200 text-gray-600">
                    <th className="py-2.5 px-3">Thời gian</th>
                    <th className="py-2.5 px-3">Người thực hiện</th>
                    <th className="py-2.5 px-3">Nhân sự</th>
                    <th className="py-2.5 px-3">Hành động / Thay đổi</th>
                    <th className="py-2.5 px-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-3 whitespace-nowrap text-gray-500">
                        {new Date(log.created_at).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2 px-3 font-medium">{userNameById.get(log.actor_user_id) || 'Hệ thống'}</td>
                      <td className="py-2 px-3 font-medium">{userNameById.get(log.target_user_id) || log.target_user_id}</td>
                      <td className="py-2 px-3">
                        <span className="font-mono text-[11px] bg-gray-100 px-1.5 py-0.5 rounded mr-1.5">{log.action}</span>
                        {log.old_status && log.new_status && log.old_status !== log.new_status && (
                          <span>{log.old_status} → <strong>{log.new_status}</strong></span>
                        )}
                        {log.old_role && log.new_role && log.old_role !== log.new_role && (
                          <span className="ml-2">{log.old_role} → <strong>{log.new_role}</strong></span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-gray-600">{log.note || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
