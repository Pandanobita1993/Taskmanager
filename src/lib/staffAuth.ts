import { supabase } from './supabase';

export type EmploymentStatus = 'probation' | 'official' | 'handover' | 'resigned';
export type SystemRole = 'staff' | 'hr_admin' | 'sys_admin';

export interface StaffProfileRow {
  id: string;
  name: string;
  username: string | null;
  department: string | null;
  office: string | null;
  roles: string[] | null;
  birth_date: string | null;
  employment_status: EmploymentStatus;
  system_role: SystemRole;
  must_change_password: boolean;
  is_active: boolean;
  can_manage_announcements?: boolean;
}

export const EMPLOYMENT_STATUS_META: Record<EmploymentStatus, { label: string; badgeClass: string }> = {
  probation: { label: 'Thử việc', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  official: { label: 'Chính thức', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  handover: { label: 'Bàn giao', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  resigned: { label: 'Đã nghỉ', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const SYSTEM_ROLE_META: Record<SystemRole, { label: string; badgeClass: string }> = {
  staff: { label: 'Nhân viên', badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' },
  hr_admin: { label: 'Quản trị nhân sự', badgeClass: 'bg-purple-50 text-purple-700 border-purple-200' },
  sys_admin: { label: 'Quản trị bảo trì hệ thống', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
};

export function stripVietnameseAccents(value: string): string {
  return value
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizeUsername(input: string): string {
  return stripVietnameseAccents(input).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Sinh tên đăng nhập mặc định từ họ và tên:
 * - "Ngô Minh Tiến" -> "minhtien"
 * - "Nguyễn Thị Minh Thư" -> "minhthu"
 * - "Danh Lợi" -> "danhloi"
 */
export function generateDefaultUsername(fullName: string): string {
  const words = stripVietnameseAccents(fullName)
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map(w => w.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  if (words.length <= 2) return words.join('');
  return words.slice(-2).join('');
}

/**
 * Sinh mật khẩu mặc định: từ cuối của tên (không dấu, viết thường) + yymmdd.
 * Ví dụ: "Ngô Minh Tiến" + "1993-03-04" -> "tien930304".
 */
export function generateDefaultPassword(fullName: string, birthDate?: string | null): string {
  const words = stripVietnameseAccents(fullName)
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map(w => w.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  const lastWord = words[words.length - 1] || '';
  if (!lastWord || !birthDate) return '';
  const match = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  return `${lastWord}${match[1].slice(2)}${match[2]}${match[3]}`;
}

export function usernameToAuthEmail(usernameOrEmail: string): string {
  const trimmed = usernameOrEmail.trim().toLowerCase();
  if (trimmed.includes('@')) return trimmed;
  return `${normalizeUsername(trimmed)}@taskflow.local`;
}

export function isHrOrSysAdmin(role?: string | null): boolean {
  return role === 'hr_admin' || role === 'sys_admin';
}

export function canManageAnnouncements(profile: {
  systemRole?: string | null;
  additionalRoles?: string[];
  canManageAnnouncements?: boolean;
}): boolean {
  return (
    Boolean(profile.canManageAnnouncements) ||
    isHrOrSysAdmin(profile.systemRole) ||
    Boolean(profile.additionalRoles?.includes('announcements')) ||
    Boolean(profile.additionalRoles?.includes('manager'))
  );
}

export async function fetchMyStaffProfile(): Promise<StaffProfileRow | null> {
  const { data, error } = await supabase.rpc('get_my_staff_profile');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return (row as StaffProfileRow | undefined) ?? null;
}

export async function callManageStaffAuth<T = any>(payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('manage-staff-auth', {
    body: payload,
  });
  if (error) {
    throw new Error(error.message || 'Không thể kết nối máy chủ quản lý nhân sự');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return data as T;
}
