import { createClient } from '@supabase/supabase-js';
import { supabase } from './supabase';
import {
  readNamedDirectoryHandle,
  storeNamedDirectoryHandle,
  type DirectoryHandle,
} from './fileStorage';

const ADMIN_BACKUP_DIR_KEY = 'admin-backup-directory';
const MACHINE_ID_STORAGE_KEY = 'taskflow_admin_machine_id_v1';
const MACHINE_LABEL_STORAGE_KEY = 'taskflow_admin_machine_label_v1';

export interface BackupColumnMeta {
  name: string;
  type: string;
  nullable: boolean;
  default?: string | null;
}

export interface BackupForeignKeyMeta {
  constraint: string;
  ref_table: string;
  definition: string;
}

export interface BackupTableMeta {
  name: string;
  rows: number;
  columns: BackupColumnMeta[];
  primary_key: string[];
  foreign_keys: BackupForeignKeyMeta[];
}

export interface BackupStorageObjectMeta {
  bucket_id: string;
  name: string;
  created_at?: string;
}

export interface AdminBackupConfig {
  id?: number;
  designated_machine_id?: string | null;
  designated_machine_label?: string | null;
  designated_folder_name?: string | null;
  interval_days: number;
  auto_backup_enabled: boolean;
  last_backup_at?: string | null;
  last_backup_by?: string | null;
  last_backup_summary?: {
    folder_name?: string;
    machine_label?: string;
    trigger_mode?: string;
    table_count?: number;
    total_rows?: number;
    storage_files?: number;
    actor_name?: string;
  } | null;
}

export interface AdminBackupLogEntry {
  id: string;
  actor_name?: string | null;
  machine_id?: string | null;
  machine_label?: string | null;
  trigger_mode: string;
  table_count: number;
  total_rows: number;
  storage_files: number;
  folder_name?: string | null;
  created_at: string;
}

export interface AdminBackupCatalogResult {
  rpcInstalled: boolean;
  serverVersion: string;
  config: AdminBackupConfig;
  recentLogs: AdminBackupLogEntry[];
  tables: BackupTableMeta[];
  storageObjects: BackupStorageObjectMeta[];
}

export interface BackupProgress {
  phase: 'catalog' | 'tables' | 'ddl' | 'storage' | 'writing' | 'done';
  message: string;
  current: number;
  total: number;
}

export interface BackupRunSummary {
  folderName: string;
  tableCount: number;
  totalRows: number;
  storageSaved: number;
  storageFailed: number;
  createdAt: string;
}

export interface InspectedBackupPackage {
  dirHandle: DirectoryHandle;
  folderName: string;
  createdAt: string;
  sourceProject: string;
  tables: Array<{ name: string; rows: number; primaryKey: string[] }>;
  storageFiles: Array<{ bucket: string; path: string; fileHandle: FileSystemFileHandle }>;
  hasSnapshotJson: boolean;
  hasOpenJson: boolean;
  hasOpenCsv: boolean;
  hasClosedSql: boolean;
}

const FALLBACK_DIRECT_TABLES: Array<{ name: string; pk: string[]; deps: string[] }> = [
  { name: 'clients', pk: ['id'], deps: [] },
  { name: 'app_users', pk: ['id'], deps: [] },
  { name: 'report_settings', pk: ['id'], deps: [] },
  { name: 'company_announcements', pk: ['id'], deps: ['app_users'] },
  { name: 'tasks', pk: ['id'], deps: ['clients'] },
  { name: 'task_update_logs', pk: ['id'], deps: ['tasks'] },
  { name: 'staff_audit_logs', pk: ['id'], deps: ['app_users'] },
  { name: 'tax_declarations', pk: ['id'], deps: ['clients'] },
  { name: 'tax_document_checklists', pk: ['id'], deps: ['clients'] },
  { name: 'tax_closing_checklists', pk: ['id'], deps: ['clients'] },
  { name: 'tax_authority_notices', pk: ['id'], deps: ['clients'] },
];

export function getThisMachineId(): string {
  try {
    let existing = localStorage.getItem(MACHINE_ID_STORAGE_KEY);
    if (!existing) {
      existing = `win-${crypto.randomUUID().slice(0, 12)}`;
      localStorage.setItem(MACHINE_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return 'win-session';
  }
}

export function getThisMachineLabel(): string {
  try {
    return localStorage.getItem(MACHINE_LABEL_STORAGE_KEY) || 'Máy Quản trị Windows';
  } catch {
    return 'Máy Quản trị Windows';
  }
}

export function setThisMachineLabel(label: string): void {
  try {
    localStorage.setItem(MACHINE_LABEL_STORAGE_KEY, label.trim() || 'Máy Quản trị Windows');
  } catch {
    // ignore storage errors
  }
}

export async function chooseAdminBackupDirectory(): Promise<string> {
  if (!('showDirectoryPicker' in window)) {
    throw new Error('Trình duyệt này chưa hỗ trợ chọn thư mục trên ổ cứng. Vui lòng dùng Chrome hoặc Microsoft Edge trên Windows.');
  }
  const handle = await (window as Window & {
    showDirectoryPicker: (options?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<DirectoryHandle>;
  }).showDirectoryPicker({ mode: 'readwrite', id: 'taskflow-admin-backup' });
  await storeNamedDirectoryHandle(ADMIN_BACKUP_DIR_KEY, handle);
  return handle.name;
}

export async function getAdminBackupDirectoryInfo(): Promise<{
  folderName: string | null;
  permissionGranted: boolean;
}> {
  const handle = await readNamedDirectoryHandle(ADMIN_BACKUP_DIR_KEY).catch(() => null);
  if (!handle) return { folderName: null, permissionGranted: false };
  const perm = await handle.queryPermission?.({ mode: 'readwrite' }).catch(() => 'prompt');
  return { folderName: handle.name, permissionGranted: perm === 'granted' };
}

/** Sắp xếp thứ tự bảng theo quan hệ khóa ngoại (bảng cha nạp trước, bảng con nạp sau). */
export function sortTablesByDependency(tables: BackupTableMeta[]): BackupTableMeta[] {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: BackupTableMeta[] = [];

  const visit = (table: BackupTableMeta) => {
    if (visited.has(table.name)) return;
    if (visiting.has(table.name)) return; // tránh vòng tự tham chiếu
    visiting.add(table.name);
    for (const fk of table.foreign_keys || []) {
      if (fk.ref_table && fk.ref_table !== table.name) {
        const parent = byName.get(fk.ref_table);
        if (parent) visit(parent);
      }
    }
    visiting.delete(table.name);
    visited.add(table.name);
    ordered.push(table);
  };

  // Ưu tiên danh mục gốc lên đầu nếu không có khóa ngoại
  const priority = ['bhxh_provinces', 'bhxh_banks', 'bhxh_agencies', 'clients', 'app_users', 'report_settings'];
  for (const name of priority) {
    const item = byName.get(name);
    if (item) visit(item);
  }
  for (const table of tables) visit(table);
  return ordered;
}

export async function loadAdminBackupCatalog(): Promise<AdminBackupCatalogResult> {
  const { data, error } = await supabase.rpc('admin_backup_catalog');
  if (!error && data) {
    const raw = data as {
      server_version?: string;
      config?: Partial<AdminBackupConfig> | null;
      recent_logs?: AdminBackupLogEntry[];
      tables?: BackupTableMeta[];
      storage_objects?: BackupStorageObjectMeta[];
    };
    const sorted = sortTablesByDependency(raw.tables || []);
    return {
      rpcInstalled: true,
      serverVersion: raw.server_version || 'PostgreSQL',
      config: {
        interval_days: raw.config?.interval_days ?? 90,
        auto_backup_enabled: raw.config?.auto_backup_enabled ?? true,
        designated_machine_id: raw.config?.designated_machine_id ?? null,
        designated_machine_label: raw.config?.designated_machine_label ?? null,
        designated_folder_name: raw.config?.designated_folder_name ?? null,
        last_backup_at: raw.config?.last_backup_at ?? null,
        last_backup_summary: raw.config?.last_backup_summary ?? null,
      },
      recentLogs: raw.recent_logs || [],
      tables: sorted,
      storageObjects: raw.storage_objects || [],
    };
  }

  // Fallback khi chưa chạy file supabase-admin-backup-migration.sql
  const fallbackTables: BackupTableMeta[] = await Promise.all(
    FALLBACK_DIRECT_TABLES.map(async (item) => {
      const { count } = await supabase.from(item.name).select('*', { count: 'exact', head: true });
      return {
        name: item.name,
        rows: count || 0,
        columns: [],
        primary_key: item.pk,
        foreign_keys: item.deps.map((ref) => ({ constraint: `${item.name}_${ref}_fk`, ref_table: ref, definition: '' })),
      };
    })
  );

  return {
    rpcInstalled: false,
    serverVersion: 'Chưa kích hoạt RPC sao lưu đầy đủ',
    config: {
      interval_days: 90,
      auto_backup_enabled: true,
    },
    recentLogs: [],
    tables: fallbackTables,
    storageObjects: [],
  };
}

export async function saveAdminBackupConfig(patch: Partial<AdminBackupConfig>): Promise<void> {
  const { error } = await supabase
    .from('admin_backup_config')
    .upsert({ id: 1, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) throw new Error(`Không lưu được cấu hình máy sao lưu: ${error.message}`);
}

function mapNeutralColumnType(pgType: string): string {
  const t = (pgType || '').toLowerCase();
  if (t.endsWith('[]')) return `array<${mapNeutralColumnType(t.slice(0, -2))}>`;
  if (t.includes('uuid')) return 'uuid';
  if (t.includes('bool')) return 'boolean';
  if (t.includes('bigint') || t.includes('int8')) return 'int64';
  if (t.includes('int')) return 'int32';
  if (t.includes('numeric') || t.includes('decimal') || t.includes('double') || t.includes('real')) return 'decimal';
  if (t.includes('timestamp')) return 'datetime_tz';
  if (t === 'date') return 'date';
  if (t.includes('json')) return 'json';
  return 'string';
}

function toCsvText(rows: Record<string, unknown>[], columnOrder: string[]): string {
  const cols = columnOrder.length > 0
    ? columnOrder
    : Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  if (cols.length === 0) return '';

  const escapeCell = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
    if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };

  const lines = [cols.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => escapeCell(row[c])).join(','));
  }
  // Thêm UTF-8 BOM để mở trực tiếp bằng Excel không lỗi tiếng Việt
  return `\uFEFF${lines.join('\r\n')}`;
}

function escapePgString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function formatPgLiteral(value: unknown, pgType?: string): string {
  if (value === null || value === undefined) return 'NULL';
  const typeLower = (pgType || '').toLowerCase();

  if (typeLower.endsWith('[]') && Array.isArray(value)) {
    const elemType = typeLower.slice(0, -2);
    if (value.length === 0) return `'{}'::${pgType}`;
    return `ARRAY[${value.map((item) => formatPgLiteral(item, elemType)).join(', ')}]::${pgType}`;
  }

  if (typeLower.includes('json')) {
    return `${escapePgString(JSON.stringify(value))}::${pgType || 'jsonb'}`;
  }

  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'object') return `${escapePgString(JSON.stringify(value))}::jsonb`;
  return escapePgString(String(value));
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function buildTableInsertSql(table: BackupTableMeta, rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return `-- Bảng ${table.name}: 0 dòng\n`;
  const colTypeMap = new Map(table.columns.map((c) => [c.name, c.type]));
  const cols = table.columns.length > 0
    ? table.columns.map((c) => c.name)
    : Object.keys(rows[0]);
  const quotedCols = cols.map(quoteIdent).join(', ');
  const conflictClause = table.primary_key.length > 0
    ? ` ON CONFLICT (${table.primary_key.map(quoteIdent).join(', ')}) DO NOTHING`
    : ' ON CONFLICT DO NOTHING';

  const chunks: string[] = [`-- Bảng ${table.name}: ${rows.length} dòng`];
  const BATCH = 100;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const valuesSql = slice
      .map((row) => `  (${cols.map((col) => formatPgLiteral(row[col], colTypeMap.get(col))).join(', ')})`)
      .join(',\n');
    chunks.push(`INSERT INTO public.${quoteIdent(table.name)} (${quotedCols})\nVALUES\n${valuesSql}${conflictClause};`);
  }
  return `${chunks.join('\n')}\n\n`;
}

async function sha256Hex(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function writeFileInDir(dir: DirectoryHandle, fileName: string, data: BlobPart, mimeType: string): Promise<void> {
  const fh = await dir.getFileHandle(fileName, { create: true });
  const writable = await fh.createWritable();
  await writable.write(new Blob([data], { type: mimeType }));
  await writable.close();
}

async function ensureSubDir(parent: DirectoryHandle, segments: string[]): Promise<DirectoryHandle> {
  let curr = parent;
  for (const seg of segments) {
    if (!seg) continue;
    curr = (await curr.getDirectoryHandle(seg, { create: true })) as DirectoryHandle;
  }
  return curr;
}

async function fetchAllRowsForTable(tableName: string, rpcInstalled: boolean): Promise<Record<string, unknown>[]> {
  const PAGE = 1000;
  const all: Record<string, unknown>[] = [];
  let offset = 0;

  while (true) {
    if (rpcInstalled) {
      const { data, error } = await supabase.rpc('admin_backup_table_rows', {
        p_table: tableName,
        p_offset: offset,
        p_limit: PAGE,
      });
      if (error) throw new Error(`Lỗi đọc bảng ${tableName}: ${error.message}`);
      const batch = (data as Record<string, unknown>[]) || [];
      all.push(...batch);
      if (batch.length < PAGE) break;
    } else {
      const { data, error } = await supabase
        .from(tableName)
        .select('*')
        .range(offset, offset + PAGE - 1);
      if (error) throw new Error(`Lỗi đọc bảng ${tableName}: ${error.message}`);
      const batch = (data as Record<string, unknown>[]) || [];
      all.push(...batch);
      if (batch.length < PAGE) break;
    }
    offset += PAGE;
  }
  return all;
}

export async function runFullAdminBackup(options: {
  triggerMode: 'manual' | 'scheduled_auto';
  includeStorage: boolean;
  askPermission?: boolean;
  onProgress?: (p: BackupProgress) => void;
}): Promise<BackupRunSummary> {
  const askPermission = options.askPermission ?? true;
  const rootHandle = await readNamedDirectoryHandle(ADMIN_BACKUP_DIR_KEY);
  if (!rootHandle) {
    throw new Error('Chưa chọn thư mục sao lưu trên máy này. Vui lòng chọn thư mục trước.');
  }

  let perm = await rootHandle.queryPermission?.({ mode: 'readwrite' });
  if (perm !== 'granted' && askPermission) {
    perm = await rootHandle.requestPermission?.({ mode: 'readwrite' });
  }
  if (perm !== 'granted') {
    throw new Error('Chưa được cấp quyền ghi vào thư mục sao lưu trên máy.');
  }

  options.onProgress?.({ phase: 'catalog', message: 'Đang đọc danh mục bảng & cấu trúc từ Supabase…', current: 0, total: 1 });
  const catalog = await loadAdminBackupCatalog();
  const orderedTables = sortTablesByDependency(catalog.tables);

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  const folderName = `TaskFlow_Backup_${stamp}`;

  const backupDir = await ensureSubDir(rootHandle, [folderName]);
  const openDir = await ensureSubDir(backupDir, ['open']);
  const openCsvDir = await ensureSubDir(openDir, ['csv']);
  const openJsonDir = await ensureSubDir(openDir, ['json']);
  const closedDir = await ensureSubDir(backupDir, ['closed']);
  const storageRootDir = await ensureSubDir(backupDir, ['storage']);

  const allTableRows: Record<string, Record<string, unknown>[]> = {};
  const manifestTables: Array<{ name: string; rows: number; csv_sha256: string; json_sha256: string }> = [];
  const sqlChunks: string[] = [
    '-- TaskFlow Full Data Snapshot (PostgreSQL / Supabase Closed Format)',
    `-- Created at: ${now.toISOString()}`,
    'BEGIN;',
    'SET session_replication_role = replica;',
    '',
  ];

  let totalRows = 0;

  for (let idx = 0; idx < orderedTables.length; idx++) {
    const table = orderedTables[idx];
    options.onProgress?.({
      phase: 'tables',
      message: `Đang sao lưu bảng ${table.name} (${idx + 1}/${orderedTables.length})…`,
      current: idx + 1,
      total: orderedTables.length,
    });

    const rows = await fetchAllRowsForTable(table.name, catalog.rpcInstalled);
    allTableRows[table.name] = rows;
    totalRows += rows.length;

    const colNames = table.columns.map((c) => c.name);
    const csvText = toCsvText(rows, colNames);
    const jsonText = JSON.stringify(rows, null, 2);

    await writeFileInDir(openCsvDir, `${table.name}.csv`, csvText, 'text/csv;charset=utf-8');
    await writeFileInDir(openJsonDir, `${table.name}.json`, jsonText, 'application/json;charset=utf-8');

    sqlChunks.push(buildTableInsertSql(table, rows));
    manifestTables.push({
      name: table.name,
      rows: rows.length,
      csv_sha256: await sha256Hex(csvText),
      json_sha256: await sha256Hex(jsonText),
    });
  }

  sqlChunks.push('SET session_replication_role = origin;', 'COMMIT;', '');
  const fullUpsertSql = sqlChunks.join('\n');

  // 1) Định dạng mở: schema.json trung lập cho mọi hệ CSDL
  const neutralSchema = {
    app: 'TaskFlow',
    format: 'open-relational-schema-v1',
    created_at: now.toISOString(),
    restore_order: orderedTables.map((t) => t.name),
    tables: orderedTables.map((t) => ({
      name: t.name,
      primary_key: t.primary_key,
      foreign_keys: t.foreign_keys,
      columns: t.columns.map((c) => ({
        name: c.name,
        postgres_type: c.type,
        neutral_type: mapNeutralColumnType(c.type),
        nullable: c.nullable,
        default_expr: c.default || null,
      })),
    })),
  };
  await writeFileInDir(openDir, 'schema.json', JSON.stringify(neutralSchema, null, 2), 'application/json;charset=utf-8');

  // 2) Định dạng đóng: SQL + DDL + Snapshot nguyên khối
  options.onProgress?.({ phase: 'ddl', message: 'Đang đóng gói cấu trúc SQL & gói Snapshot…', current: 1, total: 1 });
  await writeFileInDir(closedDir, 'data-upsert.sql', fullUpsertSql, 'application/sql;charset=utf-8');

  let ddlSql = '';
  if (catalog.rpcInstalled) {
    const { data: ddlData } = await supabase.rpc('admin_backup_ddl');
    if (typeof ddlData === 'string' && ddlData.trim()) {
      ddlSql = ddlData;
      await writeFileInDir(closedDir, 'functions-and-indexes.sql', ddlSql, 'application/sql;charset=utf-8');
    }
  }

  const snapshotPayload = {
    app: 'TaskFlow',
    format: 'taskflow-snapshot-v1',
    created_at: now.toISOString(),
    restore_order: orderedTables.map((t) => t.name),
    primary_keys: Object.fromEntries(orderedTables.map((t) => [t.name, t.primary_key])),
    tables: allTableRows,
  };
  const snapshotText = JSON.stringify(snapshotPayload);
  await writeFileInDir(closedDir, 'snapshot.taskflow.json', snapshotText, 'application/json;charset=utf-8');

  // 3) Tải file ảnh bằng chứng từ Supabase Storage
  let storageSaved = 0;
  let storageFailed = 0;
  if (options.includeStorage) {
    let objects = catalog.storageObjects;
    if (!catalog.rpcInstalled) {
      // Thu thập đường dẫn ảnh từ bảng tasks khi chưa cài RPC
      const taskRows = allTableRows['tasks'] || [];
      const paths = Array.from(
        new Set(
          taskRows
            .map((r) => (typeof r.proof_file === 'string' ? r.proof_file.trim() : ''))
            .filter(Boolean)
        )
      );
      objects = paths.map((name) => ({ bucket_id: 'task-proofs', name }));
    }

    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      options.onProgress?.({
        phase: 'storage',
        message: `Đang tải ảnh bằng chứng (${i + 1}/${objects.length}): ${obj.name}`,
        current: i + 1,
        total: objects.length,
      });
      try {
        const { data: blob, error } = await supabase.storage.from(obj.bucket_id).download(obj.name);
        if (error || !blob) throw error || new Error('Empty blob');
        const parts = obj.name.split('/').filter(Boolean);
        const fileName = parts[parts.length - 1];
        const subFolders = [obj.bucket_id, ...parts.slice(0, -1)];
        const targetDir = await ensureSubDir(storageRootDir, subFolders);
        await writeFileInDir(targetDir, fileName, blob, blob.type || 'application/octet-stream');
        storageSaved++;
      } catch {
        storageFailed++;
      }
    }
  }

  // 4) Ghi manifest.json & last-backup.json
  options.onProgress?.({ phase: 'writing', message: 'Đang ghi manifest.json & nhật ký sao lưu…', current: 1, total: 1 });
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string) || '';
  const projectMatch = supabaseUrl.match(/https?:\/\/([^.]+)\./);
  const manifest = {
    app: 'TaskFlow',
    format_version: 1,
    generator: 'web-admin-center',
    created_at: now.toISOString(),
    source_project: projectMatch ? projectMatch[1] : supabaseUrl,
    server_version: catalog.serverVersion,
    rpc_full_catalog: catalog.rpcInstalled,
    restore_order: orderedTables.map((t) => t.name),
    tables: manifestTables,
    closed_files: [
      { file: 'data-upsert.sql', sha256: await sha256Hex(fullUpsertSql) },
      { file: 'snapshot.taskflow.json', sha256: await sha256Hex(snapshotText) },
      ...(ddlSql ? [{ file: 'functions-and-indexes.sql', sha256: await sha256Hex(ddlSql) }] : []),
    ],
    storage_files: storageSaved,
    storage_failed: storageFailed,
  };
  await writeFileInDir(backupDir, 'manifest.json', JSON.stringify(manifest, null, 2), 'application/json;charset=utf-8');

  const lastStatus = {
    status: 'success',
    finished_at: now.toISOString(),
    folder_name: folderName,
    tables: orderedTables.length,
    total_rows: totalRows,
    storage_files: storageSaved,
    storage_failed: storageFailed,
  };
  await writeFileInDir(rootHandle, 'last-backup.json', JSON.stringify(lastStatus, null, 2), 'application/json;charset=utf-8');

  if (catalog.rpcInstalled) {
    try {
      await supabase.rpc('admin_record_backup_run', {
        p_machine_id: getThisMachineId(),
        p_machine_label: getThisMachineLabel(),
        p_trigger_mode: options.triggerMode,
        p_table_count: orderedTables.length,
        p_total_rows: totalRows,
        p_storage_files: storageSaved,
        p_folder_name: folderName,
      });
    } catch {
      // ignore audit log network hiccup
    }
  }

  options.onProgress?.({ phase: 'done', message: 'Đã hoàn tất sao lưu toàn bộ dữ liệu!', current: 1, total: 1 });

  return {
    folderName,
    tableCount: orderedTables.length,
    totalRows,
    storageSaved,
    storageFailed,
    createdAt: now.toISOString(),
  };
}

async function tryGetSubDir(parent: DirectoryHandle, name: string): Promise<DirectoryHandle | null> {
  try {
    return (await parent.getDirectoryHandle(name, { create: false })) as DirectoryHandle;
  } catch {
    return null;
  }
}

async function tryReadText(dir: DirectoryHandle, name: string): Promise<string | null> {
  try {
    const fh = await dir.getFileHandle(name, { create: false });
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

async function collectStorageFiles(
  storageRoot: DirectoryHandle | null
): Promise<Array<{ bucket: string; path: string; fileHandle: FileSystemFileHandle }>> {
  const result: Array<{ bucket: string; path: string; fileHandle: FileSystemFileHandle }> = [];
  if (!storageRoot || typeof storageRoot.values !== 'function') return result;

  const walk = async (bucket: string, dir: DirectoryHandle, prefix: string) => {
    if (typeof dir.values !== 'function') return;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file') {
        result.push({
          bucket,
          path: prefix ? `${prefix}/${entry.name}` : entry.name,
          fileHandle: entry as FileSystemFileHandle,
        });
      } else if (entry.kind === 'directory') {
        await walk(bucket, entry as DirectoryHandle, prefix ? `${prefix}/${entry.name}` : entry.name);
      }
    }
  };

  for await (const bucketEntry of storageRoot.values()) {
    if (bucketEntry.kind === 'directory') {
      await walk(bucketEntry.name, bucketEntry as DirectoryHandle, '');
    }
  }
  return result;
}

/** Bộ đọc CSV chuẩn RFC 4180 để khôi phục được cả bản sao lưu tạo từ PowerShell backup.ps1 */
function parseCsvRows(csvContent: string): Record<string, unknown>[] {
  const text = csvContent.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      currentRow.push(cell);
      rows.push(currentRow);
      currentRow = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || currentRow.length > 0) {
    currentRow.push(cell);
    rows.push(currentRow);
  }
  if (rows.length < 2) return [];
  const headers = rows[0];
  return rows.slice(1).filter((r) => !(r.length === 1 && r[0] === '')).map((r) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const raw = r[idx] ?? '';
      if (raw === '') {
        obj[h] = null;
      } else if ((raw.startsWith('[') && raw.endsWith(']')) || (raw.startsWith('{') && raw.endsWith('}'))) {
        try {
          obj[h] = JSON.parse(raw);
        } catch {
          obj[h] = raw;
        }
      } else if (raw === 'true' || raw === 't') {
        obj[h] = true;
      } else if (raw === 'false' || raw === 'f') {
        obj[h] = false;
      } else {
        obj[h] = raw;
      }
    });
    return obj;
  });
}

export async function pickAndInspectBackupFolder(): Promise<InspectedBackupPackage> {
  if (!('showDirectoryPicker' in window)) {
    throw new Error('Trình duyệt này chưa hỗ trợ chọn thư mục. Vui lòng dùng Chrome hoặc Edge trên máy tính.');
  }
  const dirHandle = await (window as Window & {
    showDirectoryPicker: (options?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandle>;
  }).showDirectoryPicker({ mode: 'read' });

  const manifestText = await tryReadText(dirHandle, 'manifest.json');
  if (!manifestText) {
    throw new Error('Thư mục đã chọn không có file manifest.json hợp lệ của TaskFlow (hãy chọn đúng thư mục TaskFlow_Backup_... hoặc giải nén file .7z trước).');
  }
  const manifest = JSON.parse(manifestText) as {
    created_at?: string;
    source_project?: string;
    restore_order?: string[];
    tables?: Array<{ name: string; rows: number }>;
  };

  const closedDir = await tryGetSubDir(dirHandle, 'closed');
  const openDir = await tryGetSubDir(dirHandle, 'open');
  const openJsonDir = openDir ? await tryGetSubDir(openDir, 'json') : null;
  const openCsvDir = openDir ? await tryGetSubDir(openDir, 'csv') : null;
  const storageDir = await tryGetSubDir(dirHandle, 'storage');

  const schemaText = openDir ? await tryReadText(openDir, 'schema.json') : null;
  const pkMap = new Map<string, string[]>();
  let schemaOrder: string[] = [];
  if (schemaText) {
    try {
      const parsedSchema = JSON.parse(schemaText) as {
        restore_order?: string[];
        tables?: Array<{ name?: string; table?: string; primary_key?: string[] }>;
      };
      schemaOrder = parsedSchema.restore_order || [];
      for (const t of parsedSchema.tables || []) {
        const tName = t.name || t.table;
        if (tName && t.primary_key) pkMap.set(tName, t.primary_key);
      }
    } catch {
      // ignore optional schema parse issue
    }
  }

  const hasSnapshotJson = closedDir ? Boolean(await tryReadText(closedDir, 'snapshot.taskflow.json')) : false;
  const hasClosedSql = closedDir
    ? Boolean((await tryReadText(closedDir, 'data-upsert.sql')) || (await tryReadText(closedDir, 'data.sql')))
    : false;
  const hasOpenJson = Boolean(openJsonDir);
  const hasOpenCsv = Boolean(openCsvDir);

  const manifestTableMap = new Map((manifest.tables || []).map((t) => [t.name, t.rows]));
  const order = manifest.restore_order || (schemaOrder.length > 0 ? schemaOrder : Array.from(manifestTableMap.keys()));

  const tables = order
    .filter((name) => manifestTableMap.has(name))
    .map((name) => ({
      name,
      rows: manifestTableMap.get(name) || 0,
      primaryKey: pkMap.get(name) || ['id'],
    }));

  // Thêm các bảng có trong manifest nhưng chưa nằm trong restore_order
  for (const [name, rows] of manifestTableMap.entries()) {
    if (!tables.some((t) => t.name === name)) {
      tables.push({ name, rows, primaryKey: pkMap.get(name) || ['id'] });
    }
  }

  const storageFiles = await collectStorageFiles(storageDir);

  return {
    dirHandle,
    folderName: dirHandle.name,
    createdAt: manifest.created_at || '',
    sourceProject: manifest.source_project || '',
    tables,
    storageFiles,
    hasSnapshotJson,
    hasOpenJson,
    hasOpenCsv,
    hasClosedSql,
  };
}

export interface RestoreTableReport {
  table: string;
  expectedRows: number;
  restoredRows: number;
  status: 'ok' | 'skipped' | 'error';
  error?: string;
}

export async function restoreBackupToTargetSupabase(params: {
  pkg: InspectedBackupPackage;
  targetUrl: string;
  targetServiceRoleKey: string;
  includeStorage: boolean;
  onProgress?: (msg: string) => void;
}): Promise<{
  tableReports: RestoreTableReport[];
  storageUploaded: number;
  storageFailed: number;
}> {
  const cleanUrl = params.targetUrl.trim().replace(/\/+$/, '');
  const cleanKey = params.targetServiceRoleKey.trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(cleanUrl) && !cleanUrl.startsWith('http://localhost')) {
    throw new Error('URL Supabase đích không hợp lệ (ví dụ: https://ten-project.supabase.co).');
  }
  if (cleanKey.length < 30) {
    throw new Error('Vui lòng nhập Service Role Key (secret) hợp lệ của project Supabase đích.');
  }

  const targetClient = createClient(cleanUrl, cleanKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const closedDir = await tryGetSubDir(params.pkg.dirHandle, 'closed');
  const openDir = await tryGetSubDir(params.pkg.dirHandle, 'open');
  const openJsonDir = openDir ? await tryGetSubDir(openDir, 'json') : null;
  const openCsvDir = openDir ? await tryGetSubDir(openDir, 'csv') : null;

  let snapshotTables: Record<string, Record<string, unknown>[]> | null = null;
  let snapshotPks: Record<string, string[]> = {};
  if (closedDir) {
    const snapText = await tryReadText(closedDir, 'snapshot.taskflow.json');
    if (snapText) {
      const parsed = JSON.parse(snapText) as {
        primary_keys?: Record<string, string[]>;
        tables?: Record<string, Record<string, unknown>[]>;
      };
      snapshotTables = parsed.tables || null;
      snapshotPks = parsed.primary_keys || {};
    }
  }

  const tableReports: RestoreTableReport[] = [];

  for (let idx = 0; idx < params.pkg.tables.length; idx++) {
    const tbl = params.pkg.tables[idx];
    params.onProgress?.(`Đang nạp bảng ${tbl.name} (${idx + 1}/${params.pkg.tables.length})…`);

    let rows: Record<string, unknown>[] = [];
    if (snapshotTables && snapshotTables[tbl.name]) {
      rows = snapshotTables[tbl.name];
    } else if (openJsonDir) {
      const txt = await tryReadText(openJsonDir, `${tbl.name}.json`);
      if (txt) rows = JSON.parse(txt) as Record<string, unknown>[];
    } else if (openCsvDir) {
      const txt = await tryReadText(openCsvDir, `${tbl.name}.csv`);
      if (txt) rows = parseCsvRows(txt);
    }

    if (rows.length === 0) {
      tableReports.push({ table: tbl.name, expectedRows: tbl.rows, restoredRows: 0, status: 'skipped' });
      continue;
    }

    const pks = snapshotPks[tbl.name] || tbl.primaryKey;
    const onConflict = pks && pks.length > 0 ? pks.join(',') : undefined;
    const BATCH = 200;
    let restored = 0;
    let tableErr = '';

    for (let offset = 0; offset < rows.length; offset += BATCH) {
      const slice = rows.slice(offset, offset + BATCH);
      const { error } = onConflict
        ? await targetClient.from(tbl.name).upsert(slice, { onConflict })
        : await targetClient.from(tbl.name).insert(slice);
      if (error) {
        tableErr = error.message;
        break;
      }
      restored += slice.length;
    }

    tableReports.push({
      table: tbl.name,
      expectedRows: rows.length,
      restoredRows: restored,
      status: tableErr ? 'error' : 'ok',
      error: tableErr || undefined,
    });
  }

  let storageUploaded = 0;
  let storageFailed = 0;
  if (params.includeStorage && params.pkg.storageFiles.length > 0) {
    const buckets = Array.from(new Set(params.pkg.storageFiles.map((f) => f.bucket)));
    for (const b of buckets) {
      await targetClient.storage.createBucket(b, { public: false }).catch(() => null);
    }
    for (let i = 0; i < params.pkg.storageFiles.length; i++) {
      const item = params.pkg.storageFiles[i];
      params.onProgress?.(`Đang tải ảnh lên Supabase đích (${i + 1}/${params.pkg.storageFiles.length}): ${item.path}`);
      try {
        const file = await item.fileHandle.getFile();
        const { error } = await targetClient.storage.from(item.bucket).upload(item.path, file, {
          upsert: true,
          contentType: file.type || 'application/octet-stream',
        });
        if (error) throw error;
        storageUploaded++;
      } catch {
        storageFailed++;
      }
    }
  }

  return { tableReports, storageUploaded, storageFailed };
}
