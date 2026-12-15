import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cloud, Download, FolderDown, HardDrive, X } from 'lucide-react';
import { createProofUrl } from '../../lib/proofStorage';
import { supabase } from '../../lib/supabase';
import { findLocalSavedFile, getSavedDirectoryName, saveFileToPreferredDirectory, type TargetFolderSpec } from '../../lib/fileStorage';

interface TaskProofViewerProps {
  task: {
    id?: string;
    proof_image?: string;
    proof_file?: string;
    dossier_code?: string;
    completed_at?: string;
    created_at?: string;
    clients?: { name?: string; tax_code?: string } | null;
  };
  onClose: () => void;
  title?: string;
  imageAlt?: string;
}

type ProofTask = TaskProofViewerProps['task'];
type SourceOrigin = 'local' | 'cloud';

const PROOF_SUBFOLDER = 'Bang chung';

function extensionForMime(mime: string): string {
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('gif')) return 'gif';
  return 'png';
}

function proofBaseName(task: ProofTask): string {
  const datePart = (task.completed_at || task.created_at || new Date().toISOString()).slice(0, 10);
  const taxPart = (task.clients?.tax_code || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const codePart = (task.dossier_code || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const idPart = task.id ? task.id.slice(0, 8) : '';
  return [datePart, taxPart, codePart || 'BangChung', idPart].filter(Boolean).join('-');
}

function buildProofFileName(task: ProofTask, mime: string): string {
  return `${proofBaseName(task)}.${extensionForMime(mime)}`;
}

function proofDestination(task: ProofTask): TargetFolderSpec | string[] {
  return task.clients?.tax_code || task.clients?.name
    ? { taxCode: task.clients?.tax_code, companyName: task.clients?.name, subFolders: [PROOF_SUBFOLDER] }
    : [PROOF_SUBFOLDER];
}

function proofIndexKey(task: ProofTask): string | undefined {
  if (task.proof_file) return `proof:${task.proof_file}`;
  if (task.id) return `proof-task:${task.id}`;
  return undefined;
}

export function TaskProofViewer({ task, onClose, title = 'Ảnh chứng minh công việc', imageAlt = 'Ảnh chứng minh hoàn thành công việc' }: TaskProofViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState('');
  const [origin, setOrigin] = useState<SourceOrigin | null>(null);
  const [savedLocally, setSavedLocally] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [hasPreferredDir, setHasPreferredDir] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    void getSavedDirectoryName().then((name) => setHasPreferredDir(Boolean(name)));
    return () => element?.close();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';
    setLoading(true);
    setError('');
    setSource('');
    setOrigin(null);
    setSavedLocally(false);
    setSaveNotice('');

    const load = async () => {
      const indexKey = proofIndexKey(task);
      const destination = proofDestination(task);

      // 1) Ưu tiên mở từ thư mục trên máy
      const base = proofBaseName(task);
      const local = await findLocalSavedFile({
        indexKey,
        destination,
        candidateNames: ['webp', 'jpg', 'png', 'gif'].map((ext) => `${base}.${ext}`),
      }).catch(() => null);
      if (cancelled) return;
      if (local) {
        objectUrl = URL.createObjectURL(local.file);
        setSource(objectUrl);
        setOrigin('local');
        setSavedLocally(true);
        setSaveNotice(`Mở từ máy: ${local.relativePath}`);
        return;
      }

      // 2) Không thấy trên máy → lấy từ Supabase
      try {
        let url = task.proof_image || (task.proof_file ? await createProofUrl(task.proof_file) : '');
        if (!url && task.id) {
          const { data, error: fetchError } = await supabase
            .from('tasks')
            .select('proof_image')
            .eq('id', task.id)
            .single();
          if (fetchError) throw fetchError;
          url = data?.proof_image || '';
        }
        if (cancelled) return;
        if (!url) throw new Error('Không tìm thấy ảnh bằng chứng hoặc không thể tải ảnh.');
        setSource(url);
        setOrigin('cloud');

        // 3) Tự lưu về máy ở lần xem đầu tiên (nếu đã thiết lập thư mục)
        try {
          const response = await fetch(url);
          if (!response.ok) return;
          const blob = await response.blob();
          const mime = blob.type || 'image/png';
          const result = await saveFileToPreferredDirectory(buildProofFileName(task, mime), blob, mime, destination, { indexKey });
          if (!cancelled && result.success) {
            setSavedLocally(true);
            setSaveNotice(`Đã tự lưu về máy: ${result.relativePath}`);
          }
        } catch {
          // Tự lưu thất bại không ảnh hưởng việc xem ảnh
        }
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'Không thể tải ảnh bằng chứng.');
        setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [task, attempt]);

  const handleSaveToDirectory = async () => {
    if (!source || saving || savedLocally) return;
    setSaving(true);
    setSaveNotice('');
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error('Không thể tải dữ liệu ảnh để lưu.');
      const blob = await response.blob();
      const mime = blob.type || 'image/png';
      const fileName = buildProofFileName(task, mime);

      const result = await saveFileToPreferredDirectory(fileName, blob, mime, proofDestination(task), { indexKey: proofIndexKey(task) });
      if (result.success) {
        setSavedLocally(true);
        setSaveNotice(`Đã lưu vào thư mục chỉ định: ${result.relativePath || fileName}`);
        return;
      }

      // Fallback tải về Downloads nếu chưa chọn thư mục trong Cài đặt hoặc trình duyệt không hỗ trợ
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
      setSaveNotice(
        hasPreferredDir
          ? 'Không ghi được vào thư mục chỉ định (chưa cấp quyền), đã tải về Downloads.'
          : 'Chưa chọn thư mục trong Cài đặt, đã tải ảnh về Downloads.'
      );
    } catch (cause) {
      setSaveNotice(cause instanceof Error ? cause.message : 'Không thể lưu ảnh.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialog} aria-labelledby="proof-viewer-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-5xl max-h-[90vh] rounded-xl bg-white p-0 shadow-xl backdrop:bg-black/70">
      <div className="flex items-center justify-between gap-4 px-4 py-3 border-b">
        <div className="flex items-center gap-2 min-w-0">
          <h2 id="proof-viewer-title" className="font-bold text-gray-800 truncate">{title}</h2>
          {origin && !error && (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${origin === 'local' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-sky-200 bg-sky-50 text-sky-800'}`}>
              {origin === 'local' ? <><HardDrive size={12} /> Từ máy</> : <><Cloud size={12} /> Từ Supabase</>}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {source && !error && (
            savedLocally ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={15} /> Đã có trên máy
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleSaveToDirectory()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {hasPreferredDir ? <FolderDown size={15} /> : <Download size={15} />}
                {saving ? 'Đang lưu...' : hasPreferredDir ? 'Lưu vào thư mục' : 'Tải ảnh về'}
              </button>
            )
          )}
          <button type="button" autoFocus aria-label="Đóng ảnh" onClick={onClose} className="rounded-lg p-2 hover:bg-gray-100"><X size={20} /></button>
        </div>
      </div>
      {saveNotice && (
        <div role="status" className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
          {saveNotice}
        </div>
      )}
      <div className="bg-gray-100 p-3 min-h-40 flex flex-col items-center justify-center gap-3">
        {loading && <p role="status" className="text-sm text-gray-600">Đang tải ảnh...</p>}
        {error ? (
          <div className="text-center p-6 space-y-3">
            <p role="alert" className="text-sm text-red-700">{error}</p>
            <button type="button" onClick={() => setAttempt(value => value + 1)} className="rounded-lg bg-blue-600 text-white px-4 py-2 text-sm">Thử lại</button>
          </div>
        ) : source && (
          <img key={source} src={source} alt={imageAlt}
            onLoad={() => setLoading(false)}
            onError={() => { setLoading(false); setError('Không thể tải ảnh. Vui lòng thử lại hoặc kiểm tra kết nối mạng.'); }}
            className="max-w-full max-h-[72vh] object-contain rounded" />
        )}
      </div>
    </dialog>
  );
}
