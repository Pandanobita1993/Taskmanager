import { supabase } from './supabase';

export type AnnouncementPriority = 'normal' | 'important' | 'urgent';

export interface CompanyAnnouncement {
  id: string;
  title: string;
  content: string;
  priority: AnnouncementPriority;
  target_office: string | null;
  is_pinned: boolean;
  is_active: boolean;
  expires_at: string | null;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
}

export const ANNOUNCEMENT_PRIORITY_META: Record<
  AnnouncementPriority,
  { label: string; badgeClass: string; borderClass: string }
> = {
  normal: {
    label: 'Thông báo',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    borderClass: 'border-l-blue-500',
  },
  important: {
    label: 'Quan trọng',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    borderClass: 'border-l-amber-500',
  },
  urgent: {
    label: 'Khẩn cấp',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    borderClass: 'border-l-rose-500',
  },
};

export const ANNOUNCEMENT_COLUMNS =
  'id,title,content,priority,target_office,is_pinned,is_active,expires_at,created_by,created_by_name,created_at';

export const ANNOUNCEMENTS_CHANGED_EVENT = 'taskflow-announcements-changed';

export function dispatchAnnouncementsChanged() {
  window.dispatchEvent(new Event(ANNOUNCEMENTS_CHANGED_EVENT));
}

export async function fetchActiveAnnouncements(): Promise<CompanyAnnouncement[]> {
  const { data, error } = await supabase
    .from('company_announcements')
    .select(ANNOUNCEMENT_COLUMNS)
    .eq('is_active', true)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) throw error;
  return (data || []) as CompanyAnnouncement[];
}

export interface AnnouncementPayload {
  title: string;
  content: string;
  priority: AnnouncementPriority;
  target_office: string | null;
  is_pinned: boolean;
  expires_at: string | null;
}

export async function createAnnouncement(
  payload: AnnouncementPayload,
  author: { id?: string; fullName: string }
): Promise<void> {
  const { error } = await supabase.from('company_announcements').insert([
    {
      title: payload.title.trim(),
      content: payload.content.trim(),
      priority: payload.priority,
      target_office: payload.target_office || null,
      is_pinned: payload.is_pinned,
      is_active: true,
      expires_at: payload.expires_at || null,
      created_by: author.id || null,
      created_by_name: author.fullName || 'Quản lý',
    },
  ]);
  if (error) throw error;
  dispatchAnnouncementsChanged();
}

export async function updateAnnouncement(id: string, payload: AnnouncementPayload): Promise<void> {
  const { error } = await supabase
    .from('company_announcements')
    .update({
      title: payload.title.trim(),
      content: payload.content.trim(),
      priority: payload.priority,
      target_office: payload.target_office || null,
      is_pinned: payload.is_pinned,
      expires_at: payload.expires_at || null,
    })
    .eq('id', id);
  if (error) throw error;
  dispatchAnnouncementsChanged();
}

export async function togglePinAnnouncement(id: string, isPinned: boolean): Promise<void> {
  const { error } = await supabase
    .from('company_announcements')
    .update({ is_pinned: isPinned })
    .eq('id', id);
  if (error) throw error;
  dispatchAnnouncementsChanged();
}

export async function archiveAnnouncement(id: string): Promise<void> {
  const { error } = await supabase
    .from('company_announcements')
    .update({ is_active: false })
    .eq('id', id);
  if (error) throw error;
  dispatchAnnouncementsChanged();
}
