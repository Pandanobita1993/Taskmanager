import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { UserProfile } from '../lib/profile';
import { getOffice, OFFICES } from '../lib/offices';
import { canManageAnnouncements } from '../lib/staffAuth';
import {
  ANNOUNCEMENT_PRIORITY_META,
  ANNOUNCEMENTS_CHANGED_EVENT,
  archiveAnnouncement,
  createAnnouncement,
  fetchActiveAnnouncements,
  togglePinAnnouncement,
  updateAnnouncement,
  type AnnouncementPriority,
  type CompanyAnnouncement,
} from '../lib/announcements';

interface CompanyAnnouncementsPanelProps {
  profile: UserProfile;
  desktopOpen: boolean;
  onToggleDesktop: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onCountChange?: (count: number) => void;
}

interface EditorState {
  id?: string;
  title: string;
  content: string;
  priority: AnnouncementPriority;
  target_office: string;
  is_pinned: boolean;
  expires_date: string;
}

const EMPTY_EDITOR: EditorState = {
  title: '',
  content: '',
  priority: 'normal',
  target_office: '',
  is_pinned: false,
  expires_date: '',
};

const REFRESH_STALE_MS = 1800000; // 30 minutes

function isMissingTableError(error: any): boolean {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || message.includes('company_announcements');
}

function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

function toEndOfDayIso(dateStr: string): string | null {
  if (!dateStr) return null;
  const end = new Date(`${dateStr}T23:59:59`);
  return Number.isNaN(end.getTime()) ? null : end.toISOString();
}

export const CompanyAnnouncementsPanel: React.FC<CompanyAnnouncementsPanelProps> = ({
  profile,
  desktopOpen,
  onToggleDesktop,
  mobileOpen,
  onCloseMobile,
  onCountChange,
}) => {
  const [items, setItems] = useState<CompanyAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [error, setError] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const fetchingRef = useRef(false);
  const lastLoadedAt = useRef(0);

  const canManage = canManageAnnouncements(profile);
  const userOffice = getOffice(profile.office);

  const load = useCallback(async (force = false) => {
    if (fetchingRef.current) return;
    if (!force && lastLoadedAt.current > 0 && Date.now() - lastLoadedAt.current < REFRESH_STALE_MS) {
      return;
    }
    fetchingRef.current = true;
    setLoading((prev) => (items.length === 0 ? true : prev));
    try {
      const data = await fetchActiveAnnouncements();
      setItems(data);
      setMissingTable(false);
      setError('');
      lastLoadedAt.current = Date.now();
    } catch (cause: any) {
      if (isMissingTableError(cause)) {
        setMissingTable(true);
        setError('');
      } else {
        setError(cause?.message || 'Không thể tải thông báo nội bộ.');
      }
    } finally {
      fetchingRef.current = false;
      setLoading(false);
    }
  }, [items.length]);

  useEffect(() => {
    void load(true);
    const onChanged = () => void load(true);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void load(false);
      }
    };
    window.addEventListener(ANNOUNCEMENTS_CHANGED_EVENT, onChanged);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(ANNOUNCEMENTS_CHANGED_EVENT, onChanged);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load]);

  const visibleAnnouncements = useMemo(() => {
    const now = Date.now();
    return items.filter((item) => {
      if (item.expires_at && new Date(item.expires_at).getTime() <= now) return false;
      if (canManage) return true;
      return !item.target_office || item.target_office === userOffice;
    });
  }, [items, canManage, userOffice]);

  useEffect(() => {
    onCountChange?.(visibleAnnouncements.length);
  }, [visibleAnnouncements.length, onCountChange]);

  const openCreate = () => {
    setFormError('');
    setEditor(EMPTY_EDITOR);
  };

  const openEdit = (item: CompanyAnnouncement) => {
    setFormError('');
    setEditor({
      id: item.id,
      title: item.title,
      content: item.content,
      priority: item.priority,
      target_office: item.target_office || '',
      is_pinned: item.is_pinned,
      expires_date: item.expires_at ? item.expires_at.slice(0, 10) : '',
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editor || submitting) return;
    const title = editor.title.trim();
    const content = editor.content.trim();
    if (!title || !content) {
      setFormError('Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        title,
        content,
        priority: editor.priority,
        target_office: editor.target_office || null,
        is_pinned: editor.is_pinned,
        expires_at: toEndOfDayIso(editor.expires_date),
      };
      if (editor.id) {
        await updateAnnouncement(editor.id, payload);
      } else {
        await createAnnouncement(payload, { id: profile.id, fullName: profile.fullName });
      }
      setEditor(null);
    } catch (cause: any) {
      setFormError(cause?.message || 'Không thể lưu thông báo. Kiểm tra quyền quản lý thông báo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (item: CompanyAnnouncement) => {
    if (actionBusyId) return;
    setActionBusyId(item.id);
    try {
      await togglePinAnnouncement(item.id, !item.is_pinned);
    } catch (cause: any) {
      setError(cause?.message || 'Không thể ghim thông báo.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleArchive = async (item: CompanyAnnouncement) => {
    if (actionBusyId) return;
    if (!window.confirm(`Ẩn thông báo "${item.title}" khỏi bảng tin?`)) return;
    setActionBusyId(item.id);
    try {
      await archiveAnnouncement(item.id);
    } catch (cause: any) {
      setError(cause?.message || 'Không thể ẩn thông báo.');
    } finally {
      setActionBusyId(null);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderPanelContent = (isMobileDrawer: boolean) => (
    <>
      <div className="px-3.5 py-2.5 border-b border-gray-200/80 flex items-center justify-between gap-2 bg-white/95">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Megaphone size={15} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[13px] font-bold text-gray-800 truncate">Thông báo nội bộ</h2>
            <p className="text-[10px] text-gray-500 leading-tight">
              {visibleAnnouncements.length} tin đang hiển thị
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 transition"
              title="Đăng thông báo mới"
            >
              <Plus size={13} />
              Đăng
            </button>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading}
            aria-label="Làm mới thông báo"
            title="Làm mới"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={isMobileDrawer ? onCloseMobile : onToggleDesktop}
            aria-label={isMobileDrawer ? 'Đóng bảng thông báo' : 'Thu gọn bảng thông báo'}
            title={isMobileDrawer ? 'Đóng' : 'Thu gọn'}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          >
            {isMobileDrawer ? <X size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/60">
        {missingTable && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
            <p className="font-semibold">Chưa bật bảng thông báo trên Supabase</p>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Quản trị cần chạy file <code className="font-mono bg-amber-100 px-1 rounded">supabase-announcements-migration.sql</code> trong SQL Editor để kích hoạt mục này.
            </p>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {!loading && !missingTable && !error && visibleAnnouncements.length === 0 && (
          <div className="rounded-xl border border-dashed border-gray-200 bg-white/80 p-5 text-center space-y-2">
            <Megaphone size={22} className="mx-auto text-gray-300" />
            <p className="text-xs font-medium text-gray-500">Hiện chưa có thông báo nội bộ nào.</p>
            {canManage && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
              >
                <Plus size={13} /> Đăng thông báo đầu tiên
              </button>
            )}
          </div>
        )}

        {visibleAnnouncements.map((item) => {
          const meta = ANNOUNCEMENT_PRIORITY_META[item.priority] || ANNOUNCEMENT_PRIORITY_META.normal;
          const isLong = item.content.length > 140;
          const isExpanded = Boolean(expandedIds[item.id]);
          const displayContent = isLong && !isExpanded ? `${item.content.slice(0, 140)}…` : item.content;

          return (
            <article
              key={item.id}
              className={`rounded-xl bg-white border border-gray-200/80 border-l-4 ${meta.borderClass} p-3 shadow-2xs space-y-2`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {item.is_pinned && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                    <Pin size={10} /> Ghim
                  </span>
                )}
                {item.priority !== 'normal' && (
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${meta.badgeClass}`}>
                    {meta.label}
                  </span>
                )}
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-medium">
                  {item.target_office || 'Toàn công ty'}
                </span>
              </div>

              <h3 className="text-[13px] font-semibold text-gray-900 leading-snug break-words">
                {item.title}
              </h3>

              <div className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap break-words">
                {displayContent}
                {isLong && (
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    className="ml-1 text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    {isExpanded ? 'Thu gọn' : 'Xem thêm'}
                  </button>
                )}
              </div>

              <div className="pt-1.5 border-t border-gray-100 flex items-center justify-between gap-2 text-[10px] text-gray-500">
                <span className="truncate font-medium" title={item.created_by_name}>
                  {item.created_by_name}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span>{formatShortDateTime(item.created_at)}</span>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusyId === item.id}
                        onClick={() => void handleTogglePin(item)}
                        title={item.is_pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
                        className="p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-indigo-600"
                      >
                        {item.is_pinned ? <PinOff size={12} /> : <Pin size={12} />}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === item.id}
                        onClick={() => openEdit(item)}
                        title="Sửa thông báo"
                        className="p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-blue-600"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === item.id}
                        onClick={() => void handleArchive(item)}
                        title="Ẩn thông báo"
                        className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-rose-600"
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop right rail */}
      {desktopOpen ? (
        <aside
          aria-label="Thông báo nội bộ công ty"
          className="hidden xl:flex flex-col w-[276px] shrink-0 border-l border-gray-200/80 bg-white/90 backdrop-blur-sm"
        >
          {renderPanelContent(false)}
        </aside>
      ) : (
        <aside
          aria-label="Mở bảng thông báo nội bộ"
          className="hidden xl:flex flex-col items-center py-3 w-10 shrink-0 border-l border-gray-200/80 bg-white/85"
        >
          <button
            type="button"
            onClick={onToggleDesktop}
            title="Mở bảng thông báo nội bộ"
            className="flex flex-col items-center gap-2 p-1.5 rounded-lg text-gray-600 hover:bg-blue-50 hover:text-blue-700 transition"
          >
            <ChevronLeft size={16} />
            <Megaphone size={16} />
            {visibleAnnouncements.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                {visibleAnnouncements.length}
              </span>
            )}
          </button>
        </aside>
      )}

      {/* Mobile / smaller screens slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 xl:hidden">
          <button
            type="button"
            aria-label="Đóng bảng thông báo"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/35"
          />
          <aside className="fixed inset-y-0 right-0 z-50 w-[300px] max-w-[88vw] bg-white shadow-2xl flex flex-col">
            {renderPanelContent(true)}
          </aside>
        </div>
      )}

      {/* Create / Edit modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-black/45 grid place-items-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Megaphone size={18} className="text-blue-600" />
                {editor.id ? 'Sửa thông báo nội bộ' : 'Đăng thông báo nội bộ'}
              </h3>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setEditor(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-sm">
              <div>
                <label className="block font-medium text-gray-700 mb-1">Tiêu đề *</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  autoFocus
                  placeholder="Ví dụ: Lịch nộp tờ khai quý IV / Họp giao ban đầu tuần..."
                  value={editor.title}
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-gray-700 mb-1">Nội dung *</label>
                <textarea
                  required
                  rows={4}
                  maxLength={4000}
                  placeholder="Nhập nội dung thông báo gửi nhân sự trong công ty..."
                  value={editor.content}
                  onChange={(e) => setEditor({ ...editor, content: e.target.value })}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-gray-700 mb-1">Mức độ</label>
                  <select
                    value={editor.priority}
                    onChange={(e) => setEditor({ ...editor, priority: e.target.value as AnnouncementPriority })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 bg-white"
                  >
                    <option value="normal">Thông báo</option>
                    <option value="important">Quan trọng</option>
                    <option value="urgent">Khẩn cấp</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-gray-700 mb-1">Phạm vi</label>
                  <select
                    value={editor.target_office}
                    onChange={(e) => setEditor({ ...editor, target_office: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 bg-white"
                  >
                    <option value="">Toàn công ty</option>
                    {OFFICES.map((office) => (
                      <option key={office} value={office}>{office}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-gray-700 mb-1">Hết hạn sau ngày</label>
                  <input
                    type="date"
                    value={editor.expires_date}
                    onChange={(e) => setEditor({ ...editor, expires_date: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 bg-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editor.is_pinned}
                  onChange={(e) => setEditor({ ...editor, is_pinned: e.target.checked })}
                />
                Ghim thông báo lên đầu bảng
              </label>

              {formError && (
                <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditor(null)}
                  className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 font-semibold"
                >
                  {submitting ? 'Đang lưu...' : editor.id ? 'Cập nhật' : 'Đăng thông báo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
