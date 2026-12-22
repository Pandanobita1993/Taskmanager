import { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderCog, FolderOpen, Search, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { matchesClientSearch } from '../../lib/clientSearch';
import { dedupeInternalCompanyClients } from '../newTask/newTaskConstants';
import {
  chooseClientDirectory,
  clearClientDirectory,
  clientDirectoryKey,
  listClientDirectoryAssignments,
  type ClientDirectoryAssignment,
} from '../../lib/fileStorage';

interface ClientRow {
  id: string;
  name: string;
  tax_code?: string | null;
}

type Filter = 'all' | 'assigned' | 'unassigned';
const PAGE_SIZE = 40;

export default function ClientFolderSettings() {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [assignments, setAssignments] = useState<ClientDirectoryAssignment[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAssignments = useCallback(async () => {
    setAssignments(await listClientDirectoryAssignments().catch(() => []));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [{ data, error }] = await Promise.all([
        supabase.from('clients').select('id,name,tax_code').is('archived_at', null).order('name'),
        refreshAssignments(),
      ]);
      if (cancelled) return;
      if (error) setNotice({ tone: 'error', text: `Không tải được danh sách khách hàng: ${error.message}` });
      setClients(dedupeInternalCompanyClients((data as ClientRow[]) || []));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [refreshAssignments]);

  const assignmentByKey = useMemo(() => new Map(assignments.map((item) => [item.key, item])), [assignments]);

  const findAssignment = useCallback((client: ClientRow) => {
    const taxKey = clientDirectoryKey(client.tax_code || undefined, undefined);
    const nameKey = clientDirectoryKey(undefined, client.name);
    return (taxKey && assignmentByKey.get(taxKey)) || (nameKey && assignmentByKey.get(nameKey)) || null;
  }, [assignmentByKey]);

  const rows = useMemo(() => clients
    .map((client) => ({ client, assignment: findAssignment(client) }))
    .filter(({ client, assignment }) => {
      if (filter === 'assigned' && !assignment) return false;
      if (filter === 'unassigned' && assignment) return false;
      return !query.trim() || matchesClientSearch(`${client.name} ${client.tax_code || ''}`, query);
    }), [clients, filter, query, findAssignment]);

  const assignedCount = useMemo(() => clients.filter((client) => findAssignment(client)).length, [clients, findAssignment]);

  const assign = async (client: ClientRow) => {
    setBusyId(client.id);
    setNotice(null);
    try {
      const folder = await chooseClientDirectory({ taxCode: client.tax_code || undefined, name: client.name });
      await refreshAssignments();
      setNotice({ tone: 'ok', text: `Đã gán thư mục "${folder}" cho ${client.name}. Mọi file lưu của khách này sẽ tự vào đây.` });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Không gán được thư mục.' });
    } finally {
      setBusyId('');
    }
  };

  const unassign = async (client: ClientRow) => {
    setBusyId(client.id);
    try {
      await clearClientDirectory({ taxCode: client.tax_code || undefined, name: client.name });
      await refreshAssignments();
      setNotice({ tone: 'ok', text: `Đã bỏ gán thư mục riêng của ${client.name}. File sẽ quay về lưu theo thư mục báo cáo chung.` });
    } finally {
      setBusyId('');
    }
  };

  return (
    <section>
      <h2 className="text-lg font-semibold text-blue-700 border-b pb-2 mb-4 flex items-center gap-2">
        <FolderCog size={19} /> Thư mục riêng theo khách hàng
        <span className="ml-auto text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
          {assignedCount}/{clients.length} đã gán
        </span>
      </h2>
      <p className="text-sm text-gray-600 mb-3">
        Khách hàng đã gán sẽ được lưu thẳng vào thư mục đó (ảnh bằng chứng, file BHXH, TK3-TS…). Khách chưa gán sẽ tự tạo thư mục
        <code className="mx-1 px-1 bg-gray-100 rounded">MST-Tên khách</code> trong thư mục báo cáo chung ở trên.
      </p>

      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <label className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE); }}
            placeholder="Tìm theo tên hoặc MST…"
            className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
          />
        </label>
        <div className="inline-flex rounded-lg border bg-white p-0.5 text-xs font-semibold">
          {([['all', 'Tất cả'], ['assigned', 'Đã gán'], ['unassigned', 'Chưa gán']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => { setFilter(value); setLimit(PAGE_SIZE); }}
              className={`px-3 py-1.5 rounded-md ${filter === value ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <p role="status" className={`text-sm rounded-lg p-2.5 mb-3 border ${notice.tone === 'ok' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}>
          {notice.text}
        </p>
      )}

      <div className="border rounded-xl divide-y max-h-[420px] overflow-y-auto bg-white">
        {loading && <p className="p-4 text-sm text-gray-500">Đang tải khách hàng…</p>}
        {!loading && rows.length === 0 && <p className="p-4 text-sm text-gray-500">Không có khách hàng phù hợp.</p>}
        {rows.slice(0, limit).map(({ client, assignment }) => (
          <div key={client.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2.5">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-800 truncate">{client.name}</p>
              <p className="text-xs text-gray-500 font-mono">{client.tax_code || 'Chưa có MST'}</p>
            </div>
            <div className="flex items-center gap-2">
              {assignment ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 max-w-[220px]" title={assignment.folderName}>
                  <FolderOpen size={14} className="shrink-0" /> <span className="truncate">{assignment.folderName}</span>
                </span>
              ) : (
                <span className="text-xs text-gray-400 italic">Tự động</span>
              )}
              <button
                type="button"
                disabled={busyId === client.id}
                onClick={() => void assign(client)}
                className="px-3 py-1.5 text-xs font-semibold border rounded-lg bg-white hover:bg-blue-50 hover:border-blue-300 disabled:opacity-50"
              >
                {assignment ? 'Đổi' : 'Gán thư mục'}
              </button>
              {assignment && (
                <button
                  type="button"
                  disabled={busyId === client.id}
                  onClick={() => void unassign(client)}
                  title="Bỏ gán"
                  className="p-1.5 border rounded-lg text-gray-500 hover:text-rose-600 hover:border-rose-300 disabled:opacity-50"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
        {rows.length > limit && (
          <button type="button" onClick={() => setLimit((v) => v + PAGE_SIZE)} className="w-full py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">
            Xem thêm ({rows.length - limit} khách)
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500 mt-2">
        Thiết lập lưu trên trình duyệt của máy này (Chrome/Edge). Lần đầu lưu sau khi mở lại trình duyệt, máy có thể hỏi cấp quyền ghi — bấm “Cho phép”.
      </p>
    </section>
  );
}
