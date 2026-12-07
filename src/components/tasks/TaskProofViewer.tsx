import { useEffect, useRef, useState } from 'react';
import { Download, FolderDown, X } from 'lucide-react';
import { createProofUrl } from '../../lib/proofStorage';
import { supabase } from '../../lib/supabase';
import { getSavedDirectoryName, saveFileToPreferredDirectory } from '../../lib/fileStorage';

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

function extensionForMime(mime: string): string {
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('gif')) return 'gif';
  return 'png';
}

function buildProofFileName(task: TaskProofViewerProps['task'], mime: string): string {
  const datePart = (task.completed_at || task.created_at || new Date().toISOString()).slice(0, 10);
  const taxPart = (task.clients?.tax_code || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const codePart = (task.dossier_code || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const idPart = task.id ? task.id.slice(0, 8) : '';
  const parts = [datePart, taxPart, codePart || 'BangChung', idPart].filter(Boolean);
  return `${parts.join('-')}.${extensionForMime(mime)}`;
}

export function TaskProofViewer({ task, onClose, title = 'Ảnh chứng minh công việc', imageAlt = 'Ảnh chứng minh hoàn thành công việc' }: TaskProofViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState('');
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
    setLoading(true);
    setError('');
    setSource('');
    setSaveNotice('');
    const load = async () => {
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
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'Không thể tải ảnh bằng chứng.');
        setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [task, attempt]);

  const handleSaveToDirectory = async () => {
    if (!source || saving) return;
    setSaving(true);
    setSaveNotice('');
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error('Không thể tải dữ liệu ảnh để lưu.');
      const blob = await response.blob();
      const mime = blob.type || 'image/png';
      const fileName = buildProofFileName(task, mime);

      const destination = task.clients?.tax_code || task.clients?.name
        ? {
            taxCode: task.clients?.tax_code,
            companyName: task.clients?.name,
            subFolders: ['Bang chung'],
          }
        : ['Bang chung'];

      const result = await saveFileToPreferredDirectory(fileName, blob, mime, destination);
      if (result.success) {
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
        <h2 id="proof-viewer-title" className="font-bold text-gray-800">{title}</h2>
        <div className="flex items-center gap-2">
          {source && !error && (
            <button
              type="button"
              onClick={() => void handleSaveToDirectory()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {hasPreferredDir ? <FolderDown size={15} /> : <Download size={15} />}
              {saving ? 'Đang lưu...' : hasPreferredDir ? 'Lưu vào thư mục' : 'Tải ảnh về'}
            </button>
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
