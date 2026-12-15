const DB_NAME = 'taskflow-file-system';
const STORE_NAME = 'handles';
const DIRECTORY_KEY = 'reports-directory';

type DirectoryHandle = FileSystemDirectoryHandle & {
  requestPermission?: (options?: { mode: 'readwrite' }) => Promise<PermissionState>;
  queryPermission?: (options?: { mode: 'readwrite' }) => Promise<PermissionState>;
};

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
  return handle.name;
}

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

async function readClientDirectory(taxCode?: string, companyName?: string): Promise<ClientDirectoryRecord | null> {
  for (const key of clientDirectoryKeys(taxCode, companyName)) {
    const record = await idbGet<ClientDirectoryRecord>(key);
    if (record?.handle) return record;
  }
  return null;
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
  companyName?: string
): Promise<{ handle: DirectoryHandle; folderName: string }> {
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
  const safeCompany = sanitizeFolderName(companyName || 'KhachHang');
  const safeTax = sanitizeFolderName(cleanTax);
  const newFolderName = safeTax ? `${safeTax}-${safeCompany}`.slice(0, 90) : safeCompany;
  const createdHandle = await rootDir.getDirectoryHandle(newFolderName, { create: true });
  return { handle: createdHandle as DirectoryHandle, folderName: newFolderName };
}

async function resolveUnitDirectory(
  customerDir: DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> },
  unitCode: string
): Promise<{ handle: DirectoryHandle; folderName: string }> {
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

  const createdHandle = await customerDir.getDirectoryHandle(cleanUnit, { create: true });
  return { handle: createdHandle as DirectoryHandle, folderName: cleanUnit };
}

export async function saveFileToPreferredDirectory(
  fileName: string,
  data: BlobPart,
  mimeType: string,
  destination?: TargetFolderSpec | string[]
): Promise<SaveFileResult> {
  const spec = destination && !Array.isArray(destination) ? destination : null;
  let clientDir: ClientDirectoryRecord | null = null;
  if (spec && (spec.taxCode || spec.companyName)) {
    clientDir = await readClientDirectory(spec.taxCode, spec.companyName).catch(() => null);
    if (clientDir && !(await ensurePermission(clientDir.handle).catch(() => false))) clientDir = null;
  }

  let handle: DirectoryHandle | null = clientDir?.handle || null;
  if (!handle) {
    handle = await readHandle();
    if (!handle) return { success: false };
    if (!(await ensurePermission(handle))) return { success: false };
  }

  let targetDir: DirectoryHandle = handle;
  const pathSegments: string[] = clientDir ? [handle.name] : [];

  try {
    if (Array.isArray(destination)) {
      for (const seg of destination) {
        const clean = sanitizeFolderName(seg);
        if (!clean) continue;
        targetDir = (await targetDir.getDirectoryHandle(clean, { create: true })) as DirectoryHandle;
        pathSegments.push(clean);
      }
    } else if (destination && (destination.taxCode || destination.companyName || destination.unitCode || destination.subFolders)) {
      if (!clientDir && (destination.taxCode || destination.companyName)) {
        const cust = await resolveCustomerDirectory(
          targetDir as DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> },
          destination.taxCode,
          destination.companyName
        );
        targetDir = cust.handle;
        pathSegments.push(cust.folderName);
      }

      if (destination.unitCode) {
        const unit = await resolveUnitDirectory(
          targetDir as DirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> },
          destination.unitCode
        );
        targetDir = unit.handle;
        pathSegments.push(unit.folderName);
      }

      if (destination.subFolders && destination.subFolders.length > 0) {
        for (const sub of destination.subFolders) {
          const clean = sanitizeFolderName(sub);
          if (!clean) continue;
          targetDir = (await targetDir.getDirectoryHandle(clean, { create: true })) as DirectoryHandle;
          pathSegments.push(clean);
        }
      }
    }

    const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(new Blob([data], { type: mimeType }));
    await writable.close();

    const relativePath = pathSegments.length > 0 ? `${pathSegments.join('/')}/${fileName}` : fileName;
    return { success: true, relativePath };
  } catch (err) {
    console.error('saveFileToPreferredDirectory error:', err);
    return { success: false };
  }
}

export async function getSavedDirectoryName(): Promise<string | null> {
  return (await readHandle())?.name || null;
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

