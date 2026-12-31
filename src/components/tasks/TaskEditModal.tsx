import { useEffect, useMemo, useState, type ChangeEvent, type ClipboardEvent, type FormEvent } from 'react';
import { AlertCircle, Camera, ClipboardList, Save, Upload, X } from 'lucide-react';
import type { UserProfile } from '../../lib/profile';
import {
  fetchTaskUpdateLogs,
  hasTaskProof,
  TASK_FIELD_LABELS,
  updateTaskWithLog,
} from '../../lib/taskUpdates';
import type { TaskUpdateLog } from '../../lib/taskUpdates';
import { WorkNoteEditor } from '../WorkNote';
import { workNoteSummary } from '../../lib/workNotes';
import { statusAfterFiling } from '../../lib/taskStatus';
import { SupportClientCredentials } from './SupportClientCredentials';
import { fileToDataUrl, uploadTaskProofSafe } from '../../lib/proofStorage';
import { localDateKey } from '../../lib/date';

interface TaskEditModalProps {
  task: any;
  profile: UserProfile | null;
  onClose: () => void;
  onSaved: () => void;
}

interface TaskEditForm {
  content: string;
  contact_person: string;
  info_provided: string;
  info_pending: string;
  notes: string;
  dossier_code: string;
  dossier_progress: string;
  resolution_note: string;
  is_urgent: boolean;
  status: string;
}

const formFromTask = (task: any): TaskEditForm => ({
  content: task.content || '',
  contact_person: task.contact_person || '',
  info_provided: task.info_provided || '',
  info_pending: task.info_pending || '',
  notes: task.notes || '',
  dossier_code: task.dossier_code || '',
  dossier_progress: task.dossier_progress || '',
  resolution_note: task.resolution_note || '',
  is_urgent: Boolean(task.is_urgent),
  status: task.status || 'received',
});

const statusLabels: Record<string, string> = {
  received: 'Đã tiếp nhận',
  in_progress: 'Đang xử lý',
  completed: 'Hoàn thành',
  failed: 'Thất bại',
};

function displayLogValue(field: string, value: unknown) {
  if (value === null || value === undefined || value === '') return 'Trống';
  if (field === 'notes' || field === 'resolution_note' || field === 'dossier_progress') return workNoteSummary(String(value));
  if (field === 'is_urgent') return value ? 'Có' : 'Không';
  if (field === 'status') return statusLabels[String(value)] || String(value);
  if (field === 'completed_at') return new Date(String(value)).toLocaleString('vi-VN');
  if (field === 'proof_file' || field === 'proof_image') return value ? 'Có ảnh' : 'Không có ảnh';
  return String(value);
}

export function TaskEditModal({ task, profile, onClose, onSaved }: TaskEditModalProps) {
  const [noteBusy, setNoteBusy] = useState(false);
  const [progressBusy, setProgressBusy] = useState(false);
  const [resolutionBusy, setResolutionBusy] = useState(false);
  const [form, setForm] = useState<TaskEditForm>(() => formFromTask(task));
  const [baseline, setBaseline] = useState<TaskEditForm>(() => formFromTask(task));
  const [newProofFile, setNewProofFile] = useState<File | null>(null);
  const [newProofPreview, setNewProofPreview] = useState<string>('');
  const [newProofName, setNewProofName] = useState<string>('');
  const [logs, setLogs] = useState<TaskUpdateLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const existingHasProof = hasTaskProof(task);

  const loadLogs = async () => {
    setLoadingLogs(true);
    try {
      setLogs(await fetchTaskUpdateLogs(task.id));
    } catch (loadError) {
      console.error(loadError);
      setError('Không thể tải nhật ký cập nhật.');
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [task.id]);

  const buildProofFileName = () => {
    const today = localDateKey();
    const tax = task?.clients?.tax_code || 'MST';
    const suffix = form.dossier_code.trim() || 'BangChung';
    return `${today}-${tax}-${suffix}.png`;
  };

  const attachProofFile = (file: File) => {
    const name = buildProofFileName();
    const renamed = new File([file], name, { type: file.type || 'image/png' });
    setNewProofFile(renamed);
    setNewProofName(name);
    const reader = new FileReader();
    reader.onloadend = () => setNewProofPreview(reader.result as string);
    reader.readAsDataURL(renamed);
    setError('');
    setMessage('');
  };

  const handlePasteProof = (e: ClipboardEvent<HTMLDivElement>) => {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (file) {
      e.preventDefault();
      attachProofFile(file);
    }
  };

  const handleUploadProof = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) attachProofFile(file);
  };

  const changes = useMemo(() => {
    const nextChanges: Record<string, unknown> = {};
    const normalized = { ...form, status: statusAfterFiling(form.status, form.dossier_code) };
    (Object.keys(normalized) as Array<keyof TaskEditForm>).forEach((field) => {
      if (normalized[field] !== baseline[field]) nextChanges[field] = normalized[field];
    });
    if (nextChanges.status === 'completed' && baseline.status !== 'completed') {
      nextChanges.completed_at = new Date().toISOString();
    }
    return nextChanges;
  }, [baseline, form]);

  const hasAnyPendingSave = Object.keys(changes).length > 0 || Boolean(newProofFile);

  const updateField = <K extends keyof TaskEditForm>(field: K, value: TaskEditForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError('');
    setMessage('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (noteBusy || progressBusy || resolutionBusy) return;
    if (!form.content.trim()) {
      setError('Nội dung công việc không được để trống.');
      return;
    }
    if (!hasAnyPendingSave) {
      setError('Chưa có nội dung nào thay đổi.');
      return;
    }

    const effectiveStatus = statusAfterFiling(form.status, form.dossier_code);
    const isBhxhDossier = task.action_type === 'bhxh' && Boolean(form.dossier_code.trim());
    if (effectiveStatus === 'completed' && isBhxhDossier && !existingHasProof && !newProofFile) {
      setError('Hồ sơ BHXH bắt buộc phải đính kèm hình chụp bằng chứng kết quả trước khi chuyển sang Hoàn thành.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = { ...changes };
      if (newProofFile) {
        const uploadedPath = await uploadTaskProofSafe(newProofFile);
        if (uploadedPath) {
          payload.proof_file = uploadedPath;
          payload.proof_image = null;
        } else {
          payload.proof_file = null;
          payload.proof_image = newProofPreview || (await fileToDataUrl(newProofFile));
        }
      }

      await updateTaskWithLog(task.id, payload, profile, newProofFile ? 'Bổ sung bằng chứng / cập nhật công việc' : 'Cập nhật / bổ sung nội dung');
      const savedForm = { ...form, status: effectiveStatus };
      setForm(savedForm);
      setBaseline(savedForm);
      setNewProofFile(null);
      setMessage('Đã lưu thay đổi và ghi vào nhật ký hệ thống.');
      await loadLogs();
      onSaved();
    } catch (saveError) {
      console.error(saveError);
      setError('Không thể cập nhật công việc. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-start justify-between gap-4 bg-white">
          <div>
            <h3 className="font-bold text-base sm:text-lg text-gray-900">Cập nhật & bổ sung công việc</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {task.clients?.name || 'Công việc nội bộ'} · {statusLabels[task.status] || task.status}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid lg:grid-cols-[1.3fr_0.7fr]">
          <form onSubmit={save} className="p-5 space-y-4 border-b lg:border-b-0 lg:border-r">
            {task.task_category === 'support' && task.clients && (
              <SupportClientCredentials
                client={task.clients}
                supportedUserName={task.supported_user_name}
                defaultExpanded={true}
              />
            )}
            <label className="block text-sm font-semibold text-gray-700">
              Nội dung công việc *
              <textarea rows={2} value={form.content} onChange={(event) => updateField('content', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg font-normal outline-none focus:ring-2 focus:ring-blue-500 text-sm" required />
            </label>

            <div className="grid sm:grid-cols-3 gap-3">
              <label className="block text-sm font-semibold text-gray-700">
                Người liên hệ
                <input value={form.contact_person} onChange={(event) => updateField('contact_person', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg font-normal outline-none focus:ring-2 focus:ring-blue-500 text-sm" />
              </label>
              <label className="block text-sm font-semibold text-gray-700">
                Mã hồ sơ điện tử
                <input value={form.dossier_code} onChange={(event) => updateField('dossier_code', event.target.value)} placeholder="Để trống nếu chưa có" className="mt-1 w-full px-3 py-2 border rounded-lg font-normal outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm" />
              </label>
              <label className="block text-sm font-semibold text-gray-700">
                Trạng thái
                <select
                  value={form.status}
                  onChange={(event) => updateField('status', event.target.value)}
                  className="mt-1 w-full px-3 py-2 border rounded-lg font-normal outline-none focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                >
                  <option value="received">Đã tiếp nhận</option>
                  <option value="in_progress">Đang xử lý</option>
                  <option value="completed">Hoàn thành</option>
                  <option value="failed">Thất bại</option>
                </select>
              </label>
            </div>

            {/* Khối bổ sung kết quả hoàn thành & ảnh bằng chứng (rất tiện cho việc đã hoàn thành đồng loạt) */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
              <WorkNoteEditor
                label="Kết quả hoàn thành / Lý do xử lý (có thể bổ sung sau)"
                value={form.resolution_note}
                onChange={(value) => updateField('resolution_note', value)}
                onBusyChange={setResolutionBusy}
                disabled={saving}
              />

              <div>
                <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5 mb-1.5">
                  <Camera size={14} className="text-emerald-700" />
                  Ảnh bằng chứng kết quả {existingHasProof && !newProofFile ? '(Đã có ảnh — dán hoặc tải mới để thay thế)' : '(Bổ sung bằng Ctrl + V hoặc chọn file)'}
                </p>
                <div
                  onPaste={handlePasteProof}
                  tabIndex={0}
                  className="border border-dashed border-emerald-300 rounded-lg p-3 bg-white flex flex-col sm:flex-row items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <span className="text-xs text-gray-600">
                    Nhấn vào khung này rồi bấm <kbd className="px-1.5 py-0.5 bg-gray-100 border rounded font-mono text-[11px]">Ctrl + V</kbd> để dán ảnh chụp màn hình
                  </span>
                  <label className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition">
                    <Upload size={13} />
                    Chọn ảnh từ máy
                    <input type="file" accept="image/*" onChange={handleUploadProof} className="hidden" />
                  </label>
                </div>
                {newProofPreview && (
                  <div className="mt-2 border rounded-lg p-2 bg-white flex items-center gap-3">
                    <img src={newProofPreview} alt="Ảnh bằng chứng mới" className="h-16 w-24 object-contain rounded border bg-gray-50" />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="font-mono font-semibold text-emerald-800 truncate">{newProofName}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setNewProofFile(null);
                          setNewProofPreview('');
                          setNewProofName('');
                        }}
                        className="text-rose-600 hover:underline mt-1"
                      >
                        Bỏ ảnh vừa chọn
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-gray-700">
                Thông tin khách đã cung cấp
                <textarea rows={2} value={form.info_provided} onChange={(event) => updateField('info_provided', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg font-normal outline-none focus:ring-2 focus:ring-blue-500 text-sm" />
              </label>
              <label className="block text-xs font-semibold text-gray-700">
                Thông tin / chứng từ còn thiếu
                <textarea rows={2} value={form.info_pending} onChange={(event) => updateField('info_pending', event.target.value)} className="mt-1 w-full px-3 py-2 border border-amber-300 rounded-lg font-normal outline-none focus:ring-2 focus:ring-amber-500 text-sm" />
              </label>
            </div>

            <WorkNoteEditor label="Tiến độ hồ sơ" value={form.dossier_progress} onChange={(value) => updateField('dossier_progress', value)} onBusyChange={setProgressBusy} disabled={saving} />
            <WorkNoteEditor label="Ghi chú công việc" value={form.notes} onChange={(value) => updateField('notes', value)} onBusyChange={setNoteBusy} disabled={saving} />

            <label className="inline-flex items-center gap-2 text-sm font-semibold text-red-700 cursor-pointer">
              <input type="checkbox" checked={form.is_urgent} onChange={(event) => updateField('is_urgent', event.target.checked)} className="w-4 h-4" />
              Đánh dấu công việc gấp
            </label>

            {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 flex gap-2"><AlertCircle size={17} className="shrink-0" /> {error}</p>}
            {message && <p role="status" className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">{message}</p>}

            <div className="flex justify-end gap-3 pt-2 border-t">
              <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium">Đóng</button>
              <button type="submit" disabled={saving || noteBusy || progressBusy || resolutionBusy || !hasAnyPendingSave} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-semibold inline-flex items-center gap-2">
                <Save size={16} /> {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
              </button>
            </div>
          </form>

          <aside className="p-5 bg-gray-50/70">
            <h4 className="font-bold text-gray-800 text-sm flex items-center gap-2 mb-3"><ClipboardList size={17} className="text-blue-600" /> Nhật ký cập nhật</h4>
            {loadingLogs ? (
              <p className="text-sm text-gray-500">Đang tải nhật ký...</p>
            ) : logs.length === 0 ? (
              <p className="text-sm text-gray-500 bg-white border rounded-lg p-4">Chưa có lần cập nhật nào.</p>
            ) : (
              <div className="space-y-2.5">
                {logs.map((log) => (
                  <div key={log.id} className="bg-white border rounded-xl p-3 text-xs shadow-2xs">
                    <div className="flex justify-between gap-2 mb-1.5">
                      <div><p className="font-bold text-gray-800">{log.action}</p><p className="text-blue-700 font-medium mt-0.5">{log.changed_by_name}</p></div>
                      <time className="text-gray-400 text-right shrink-0">{new Date(log.created_at).toLocaleString('vi-VN')}</time>
                    </div>
                    <div className="space-y-1.5 border-t pt-1.5">
                      {Object.entries(log.changes || {}).map(([field, change]) => (
                        <div key={field}>
                          <p className="font-semibold text-gray-600">{TASK_FIELD_LABELS[field] || field}</p>
                          <p className="text-gray-500 break-words"><span className="line-through decoration-red-400">{displayLogValue(field, change.old)}</span> → <span className="text-emerald-700 font-medium">{displayLogValue(field, change.new)}</span></p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
