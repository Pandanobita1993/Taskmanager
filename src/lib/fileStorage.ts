const DB_NAME = 'taskflow-file-system';
const STORE_NAME = 'handles';
const DIRECTORY_KEY = 'reports-directory';

export type DirectoryHandle = FileSystemDirectoryHandle & {
  requestPermission?: (options?: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  queryPermission?: (options?: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  values?: () => AsyncIterable<FileSystemHandle>;
};

export async function storeNamedDirectoryHandle(key: string, handle: DirectoryHandle): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function readNamedDirectoryHandle(key: string): Promise<DirectoryHandle | null> {
  const db = await openDatabase();
  const handle = await new Promise<DirectoryHandle | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return handle;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeHandle(handle: DirectoryHandle) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, DIRECTORY_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function readHandle(): Promise<DirectoryHandle | null> {
  const db = await openDatabase();
  const handle = await new Promise<DirectoryHandle | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(DIRECTORY_KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return handle;
}

export async function chooseReportsDirectory(): Promise<string> {
  if (!('showDirectoryPicker' in window)) {
    throw new Error('Trình duyệt này chưa hỗ trợ chọn thư mục. Báo cáo sẽ được tải xuống thư mục Downloads.');
  }
  const handle = await (window as Window & {
    showDirectoryPicker: () => Promise<DirectoryHandle>;
  }).showDirectoryPicker();
  await storeHandle(handle);
  // Tạo sẵn thư mục dành cho báo cáo công việc
  await handle.getDirectoryHandle(WORK_REPORTS_FOLDER, { create: true }).catch(() => null);
  return handle.name;
}

/** Thư mục con mặc định để lưu báo cáo công việc. */
export const WORK_REPORTS_FOLDER = 'Báo cáo công việc';

// ===== Thư mục riêng theo từng khách hàng =====
const CLIENT_DIR_PREFIX = 'client-dir:';

interface ClientDirectoryRecord {
  handle: DirectoryHandle;
  clientName?: string;
  taxCode?: string;
  assignedAt: string;
}

export interface ClientDirectoryAssignment {
  key: string;
  folderName: string;
  clientName?: string;
  taxCode?: string;
  assignedAt: string;
}

function clientDirectoryKeys(taxCode?: string, companyName?: string): string[] {
  const keys: string[] = [];
  const taxKey = (taxCode || '').replace(/[^0-9A-Za-z]/g, '').toLowerCase();
  if (taxKey.length >= 8) keys.push(`${CLIENT_DIR_PREFIX}tax:${taxKey}`);
  const nameKey = normalizeKey(companyName || '');
  if (nameKey.length >= 3) keys.push(`${CLIENT_DIR_PREFIX}name:${nameKey}`);
  return keys;
}

export function clientDirectoryKey(taxCode?: string, companyName?: string): string | null {
  return clientDirectoryKeys(taxCode, companyName)[0] || null;
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  const value = await new Promise<T | null>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve((request.result as T) || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

async function idbWrite(action: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    action(tx.objectStore(STORE_NAME));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function chooseClientDirectory(client: { taxCode?: string; name?: string }): Promise<string> {
  if (!('showDirectoryPicker' in window)) {
    throw new Error('Trình duyệt này chưa hỗ trợ chọn thư mục (hãy dùng Chrome hoặc Edge trên máy tính).');
  }
  const keys = clientDirectoryKeys(client.taxCode, client.name);
  if (!keys.length) throw new Error('Khách hàng chưa có MST hoặc tên hợp lệ để gán thư mục.');
  const handle = await (window as Window & {
    showDirectoryPicker: (options?: { mode?: 'readwrite'; id?: string }) => Promise<DirectoryHandle>;
  }).showDirectoryPicker({ mode: 'readwrite' });
  const record: ClientDirectoryRecord = {
    handle,
    clientName: client.name,
    taxCode: client.taxCode,
    assignedAt: new Date().toISOString(),
  };
  // Lưu dưới khóa chính (MST nếu có), xóa khóa phụ cũ để tránh trỏ lệch
  await idbWrite((store) => {
    store.put(record, keys[0]);
    keys.slice(1).forEach((key) => store.delete(key));
  });
  return handle.name;
}

export async function clearClientDirectory(client: { taxCode?: string; name?: string }): Promise<void> {
  const keys = clientDirectoryKeys(client.taxCode, client.name);
  if (!keys.length) return;
  await idbWrite((store) => keys.forEach((key) => store.delete(key)));
}

export async function listClientDirectoryAssignments(): Promise<ClientDirectoryAssignment[]> {
  const db = await openDatabase();
  const result = await new Promise<ClientDirectoryAssignment[]>((resolve, reject) => {
    const items: ClientDirectoryAssignment[] = [];
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(items);
      const key = String(cursor.key);
      const value = cursor.value as ClientDirectoryRecord | undefined;
      if (key.startsWith(CLIENT_DIR_PREFIX) && value?.handle) {
        items.push({
          key,
          folderName: value.handle.name,
          clientName: value.clientName,
          taxCode: value.taxCode,
          assignedAt: value.assignedAt,
        });
      }
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result;
}

async function ensurePermission(handle: DirectoryHandle): Promise<boolean> {
  let permission = await handle.queryPermission?.({ mode: 'readwrite' });
  if (permission !== 'granted') {
    permission = await handle.requestPermission?.({ mode: 'readwrite' });
  }
  return permission === 'granted';
}

export interface TargetFolderSpec {
  taxCode?: string;
  companyName?: string;
  unitCode?: string;
  subFolders?: string[];
}

export interface SaveFileResult {
  success: boolean;
  relativePath?: string;
}

function sanitizeFolderName(name: string): string {
  return (name || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function normalizeKey(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function resolveCustomerDirectory(
  rootDir: DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> },
  taxCode?: string,
  companyName?: string,
  create = true
): Promise<{ handle: DirectoryHandle; folderName: string } | null> {
  const cleanTax = (taxCode || '').trim();
  const cleanTaxKey = cleanTax.replace(/[^0-9A-Za-z]/g, '').toLowerCase();
  const cleanCompanyKey = normalizeKey(companyName || '');

  // 1. Try to find an existing directory that matches
  if (typeof rootDir.values === 'function') {
    for await (const entry of rootDir.values()) {
      if (entry.kind !== 'directory') continue;
      const entryName = entry.name;
      const entryKey = normalizeKey(entryName);

      // Match by Tax Code (e.g. folder starts with or contains tax code)
      if (cleanTaxKey && cleanTaxKey.length >= 8) {
        const entryDigits = entryName.replace(/[^0-9A-Za-z]/g, '').toLowerCase();
        if (
          entryDigits.includes(cleanTaxKey) ||
          (cleanTaxKey.length >= 10 && entryDigits.includes(cleanTaxKey.slice(0, 10)))
        ) {
          return { handle: entry as DirectoryHandle, folderName: entryName };
        }
      }

      // Match by company name key if both have significant characters
      if (cleanCompanyKey.length >= 6 && entryKey.length >= 6) {
        if (entryKey.includes(cleanCompanyKey) || cleanCompanyKey.includes(entryKey)) {
          return { handle: entry as DirectoryHandle, folderName: entryName };
        }
      }
    }
  }

  // 2. If no existing folder matches, create new folder following: [MST]-[Tên khách hàng]
  if (!create) return null;
  const safeCompany = sanitizeFolderName(companyName || 'KhachHang');
  const safeTax = sanitizeFolderName(cleanTax);
  const newFolderName = safeTax ? `${safeTax}-${safeCompany}`.slice(0, 90) : safeCompany;
  const createdHandle = await rootDir.getDirectoryHandle(newFolderName, { create: true });
  return { handle: createdHandle as DirectoryHandle, folderName: newFolderName };
}

async function resolveUnitDirectory(
  customerDir: DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> },
  unitCode: string,
  create = true
): Promise<{ handle: DirectoryHandle; folderName: string } | null> {
  const cleanUnit = sanitizeFolderName(unitCode);
  const cleanUnitKey = cleanUnit.toLowerCase();

  if (typeof customerDir.values === 'function') {
    for await (const entry of customerDir.values()) {
      if (entry.kind !== 'directory') continue;
      if (entry.name.trim().toLowerCase() === cleanUnitKey) {
        return { handle: entry as DirectoryHandle, folderName: entry.name };
      }
    }
  }

  if (!create) return null;
  const createdHandle = await customerDir.getDirectoryHandle(cleanUnit, { create: true });
  return { handle: createdHandle as DirectoryHandle, folderName: cleanUnit };
}

type IterableDirectory = DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> };

interface ResolvedTarget {
  dir: DirectoryHandle;
  baseKey: string; // khóa IndexedDB của thư mục gốc (chung hoặc riêng của khách)
  baseName: string;
  isClientDir: boolean;
  segments: string[]; // đường dẫn con tính từ thư mục gốc
}

async function resolveTargetDirectory(
  destination: TargetFolderSpec | string[] | undefined,
  options: { create: boolean; askPermission: boolean }
): Promise<ResolvedTarget | null> {
  const permissionOk = async (handle: DirectoryHandle) => {
    if (options.askPermission) return ensurePermission(handle).catch(() => false);
    return (await handle.queryPermission?.({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted';
  };

  const spec = destination && !Array.isArray(destination) ? destination : null;
  let base: { handle: DirectoryHandle; key: string; isClientDir: boolean } | null = null;
  if (spec && (spec.taxCode || spec.companyName)) {
    for (const key of clientDirectoryKeys(spec.taxCode, spec.companyName)) {
      const record = await idbGet<ClientDirectoryRecord>(key).catch(() => null);
      if (record?.handle && (await permissionOk(record.handle))) {
        base = { handle: record.handle, key, isClientDir: true };
        break;
      }
    }
  }
  if (!base) {
    const root = await readHandle().catch(() => null);
    if (!root || !(await permissionOk(root))) return null;
    base = { handle: root, key: DIRECTORY_KEY, isClientDir: false };
  }

  let dir: DirectoryHandle = base.handle;
  const segments: string[] = [];
  const enter = async (name: string) => {
    const clean = sanitizeFolderName(name);
    if (!clean) return;
    dir = (await dir.getDirectoryHandle(clean, { create: options.create })) as DirectoryHandle;
    segments.push(clean);
  };

  if (Array.isArray(destination)) {
    for (const seg of destination) await enter(seg);
  } else if (spec) {
    if (!base.isClientDir && (spec.taxCode || spec.companyName)) {
      const cust = await resolveCustomerDirectory(dir as IterableDirectory, spec.taxCode, spec.companyName, options.create);
      if (!cust) return null;
      dir = cust.handle;
      segments.push(cust.folderName);
    }
    if (spec.unitCode) {
      const unit = await resolveUnitDirectory(dir as IterableDirectory, spec.unitCode, options.create);
      if (!unit) return null;
      dir = unit.handle;
      segments.push(unit.folderName);
    }
    for (const sub of spec.subFolders || []) await enter(sub);
  }

  return { dir, baseKey: base.key, baseName: base.handle.name, isClientDir: base.isClientDir, segments };
}

// ===== Sổ ghi nhớ file đã lưu về máy (để lần sau mở từ máy trước) =====
const FILE_INDEX_PREFIX = 'file-index:';

interface LocalFileIndexRecord {
  baseKey: string;
  segments: string[];
  fileName: string;
  savedAt: string;
}

export interface SaveFileOptions {
  /** Khóa định danh nguồn (ví dụ đường dẫn Supabase) để ghi nhớ vị trí file trên máy. */
  indexKey?: string;
}

export async function saveFileToPreferredDirectory(
  fileName: string,
  data: BlobPart,
  mimeType: string,
  destination?: TargetFolderSpec | string[],
  options?: SaveFileOptions
): Promise<SaveFileResult> {
  try {
    const target = await resolveTargetDirectory(destination, { create: true, askPermission: true });
    if (!target) return { success: false };

    const fileHandle = await target.dir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(new Blob([data], { type: mimeType }));
    await writable.close();

    if (options?.indexKey) {
      const record: LocalFileIndexRecord = {
        baseKey: target.baseKey,
        segments: target.segments,
        fileName,
        savedAt: new Date().toISOString(),
      };
      await idbWrite((store) => store.put(record, `${FILE_INDEX_PREFIX}${options.indexKey}`)).catch(() => {});
    }

    const pathSegments = target.isClientDir ? [target.baseName, ...target.segments] : target.segments;
    const relativePath = pathSegments.length > 0 ? `${pathSegments.join('/')}/${fileName}` : fileName;
    return { success: true, relativePath };
  } catch (err) {
    console.error('saveFileToPreferredDirectory error:', err);
    return { success: false };
  }
}

export interface LocalFileHit {
  file: File;
  relativePath: string;
}

/**
 * Tìm file đã lưu trên máy: tra sổ ghi nhớ trước, sau đó dò theo tên file dự kiến.
 * Không tạo thư mục mới. Trả về null nếu không thấy hoặc chưa có quyền.
 */
export async function findLocalSavedFile(params: {
  indexKey?: string;
  candidateNames?: string[];
  destination?: TargetFolderSpec | string[];
  askPermission?: boolean;
}): Promise<LocalFileHit | null> {
  const askPermission = params.askPermission ?? true;

  if (params.indexKey) {
    try {
      const record = await idbGet<LocalFileIndexRecord>(`${FILE_INDEX_PREFIX}${params.indexKey}`);
      if (record) {
        const base = record.baseKey === DIRECTORY_KEY
          ? await readHandle()
          : (await idbGet<ClientDirectoryRecord>(record.baseKey))?.handle || null;
        if (base) {
          const ok = askPermission
            ? await ensurePermission(base)
            : (await base.queryPermission?.({ mode: 'readwrite' })) === 'granted';
          if (ok) {
            let dir: DirectoryHandle = base;
            for (const seg of record.segments) dir = (await dir.getDirectoryHandle(seg)) as DirectoryHandle;
            const file = await (await dir.getFileHandle(record.fileName)).getFile();
            const prefix = record.baseKey === DIRECTORY_KEY ? record.segments : [base.name, ...record.segments];
            return { file, relativePath: [...prefix, record.fileName].join('/') };
          }
        }
      }
    } catch {
      // File đã bị xóa/đổi chỗ → thử dò theo tên
    }
  }

  if (params.candidateNames?.length) {
    try {
      const target = await resolveTargetDirectory(params.destination, { create: false, askPermission });
      if (target) {
        for (const name of params.candidateNames) {
          try {
            const file = await (await target.dir.getFileHandle(name)).getFile();
            const prefix = target.isClientDir ? [target.baseName, ...target.segments] : target.segments;
            return { file, relativePath: [...prefix, name].join('/') };
          } catch {
            // thử tên tiếp theo
          }
        }
      }
    } catch {
      // Không có thư mục phù hợp
    }
  }
  return null;
}

export async function getSavedDirectoryName(): Promise<string | null> {
  const handle = await readHandle();
  if (!handle) return null;
  // Nếu đã có quyền ghi thì đảm bảo thư mục "Báo cáo công việc" luôn được tạo sẵn
  if ((await handle.queryPermission?.({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted') {
    void handle.getDirectoryHandle(WORK_REPORTS_FOLDER, { create: true }).catch(() => null);
  }
  return handle.name || null;
}

export async function readTextFileFromPreferredDirectory(fileName: string): Promise<string | null> {
  try {
    const handle = await readHandle();
    if (!handle) return null;
    const permission = await handle.queryPermission?.({ mode: 'readwrite' });
    if (permission !== 'granted') return null;
    const fileHandle = await handle.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export interface LocalExcelFileEntry {
  path: string;
  name: string;
  lastModified: number;
  getFile: () => Promise<File>;
}

export async function listExcelFilesInPreferredDirectory(): Promise<LocalExcelFileEntry[]> {
  const handle = await readHandle();
  if (!handle) return [];
  let permission = await handle.queryPermission?.({ mode: 'readwrite' });
  if (permission !== 'granted') {
    permission = await handle.requestPermission?.({ mode: 'readwrite' });
  }
  if (permission !== 'granted') return [];

  const entries: LocalExcelFileEntry[] = [];
  const iterHandle = handle as DirectoryHandle & {
    values?: () => AsyncIterable<FileSystemHandle>;
  };
  if (typeof iterHandle.values !== 'function') return [];

  async function scanDir(dir: DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> }, prefix: string, depth: number) {
    if (typeof dir.values !== 'function' || depth > 4) return;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file' && /\.(xlsx|xls|csv)$/i.test(entry.name) && !entry.name.startsWith('~$')) {
        const fileHandle = entry as FileSystemFileHandle;
        const file = await fileHandle.getFile();
        entries.push({
          path: prefix ? `${prefix}/${entry.name}` : entry.name,
          name: entry.name,
          lastModified: file.lastModified,
          getFile: () => fileHandle.getFile()
        });
      } else if (entry.kind === 'directory' && depth < 4) {
        const subDir = entry as DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> };
        await scanDir(subDir, prefix ? `${prefix}/${entry.name}` : entry.name, depth + 1);
      }
    }
  }

  await scanDir(iterHandle, '', 0);
  return entries.sort((a, b) => b.lastModified - a.lastModified);
}

