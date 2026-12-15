import { readTextFileFromPreferredDirectory, saveFileToPreferredDirectory } from './fileStorage';

const DOSSIER_STORAGE_KEY = 'taskflow_bhxh_dossiers_v1';
const DOSSIER_DB_FILENAME = 'taskflow-bhxh-dossiers.json';
const BHYT_STORAGE_KEY = 'taskflow_bhxh_bhyt_profiles_v1';

interface LocalDossierLike {
  key: string;
  clientId: string;
  unitId?: string;
  unitCode?: string;
  employees?: Array<{ id?: string; bhxhCode?: string; cccd?: string; fullName?: string }>;
  updatedAt?: string;
  [k: string]: unknown;
}

interface LocalBhytLike {
  key: string;
  unitCode?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

export async function transferLocalBhxhUnitProfiles(params: {
  clientId: string;
  sourceUnitId: string;
  sourceCode?: string;
  targetUnitId: string;
  targetCode: string;
}): Promise<{ dossierEmployeesCopied: number; bhytProfileCopied: boolean }> {
  const { clientId, sourceUnitId, sourceCode = '', targetUnitId, targetCode } = params;
  const srcKey = `${clientId}:${sourceUnitId}`;
  const dstKey = `${clientId}:${targetUnitId}`;
  const normalizedTargetCode = targetCode.trim().toUpperCase();
  const normalizedSourceCode = sourceCode.trim().toUpperCase();
  let dossierEmployeesCopied = 0;
  let bhytProfileCopied = false;

  // 1. Dossier (Hồ sơ 3 đối tượng & TK3-TS)
  try {
    let dossiers: Record<string, LocalDossierLike> = {};
    const rawLocal = localStorage.getItem(DOSSIER_STORAGE_KEY);
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal);
      if (parsed && typeof parsed === 'object') dossiers = parsed;
    }
    const diskText = await readTextFileFromPreferredDirectory(DOSSIER_DB_FILENAME).catch(() => null);
    if (diskText) {
      try {
        const fromDisk = JSON.parse(diskText);
        if (fromDisk && typeof fromDisk === 'object') {
          dossiers = { ...fromDisk, ...dossiers };
        }
      } catch {
        // Ignore corrupt disk JSON
      }
    }

    const srcDossier =
      dossiers[srcKey] ||
      Object.values(dossiers).find(
        (d) =>
          d.clientId === clientId &&
          ((sourceUnitId && d.unitId === sourceUnitId) ||
            (normalizedSourceCode && (d.unitCode || '').trim().toUpperCase() === normalizedSourceCode))
      );

    if (srcDossier) {
      const existingDst = dossiers[dstKey];
      const srcEmployees = Array.isArray(srcDossier.employees) ? srcDossier.employees : [];
      const dstEmployees = Array.isArray(existingDst?.employees) ? existingDst.employees : [];

      if (!existingDst) {
        dossiers[dstKey] = {
          ...srcDossier,
          key: dstKey,
          unitId: targetUnitId,
          unitCode: normalizedTargetCode,
          updatedAt: new Date().toISOString(),
        };
        dossierEmployeesCopied = srcEmployees.length;
      } else {
        const seen = new Set(
          dstEmployees.map(
            (e) =>
              (e.bhxhCode || '').trim() ||
              (e.cccd || '').trim() ||
              (e.fullName || '').trim().toLowerCase() ||
              e.id ||
              ''
          )
        );
        const mergedEmployees = [...dstEmployees];
        for (const emp of srcEmployees) {
          const sig =
            (emp.bhxhCode || '').trim() ||
            (emp.cccd || '').trim() ||
            (emp.fullName || '').trim().toLowerCase() ||
            emp.id ||
            '';
          if (sig && !seen.has(sig)) {
            mergedEmployees.push({ ...emp, id: emp.id || crypto.randomUUID() });
            seen.add(sig);
            dossierEmployeesCopied++;
          }
        }
        dossiers[dstKey] = {
          ...srcDossier,
          ...existingDst,
          key: dstKey,
          unitId: targetUnitId,
          unitCode: normalizedTargetCode || existingDst.unitCode,
          employees: mergedEmployees,
          updatedAt: new Date().toISOString(),
        };
      }

      const serialized = JSON.stringify(dossiers, null, 2);
      localStorage.setItem(DOSSIER_STORAGE_KEY, serialized);
      void saveFileToPreferredDirectory(DOSSIER_DB_FILENAME, serialized, 'application/json').catch(() => {});
    }
  } catch {
    // Ignore storage parse/write issues
  }

  // 2. BHYT card watchlist profile
  try {
    const rawBhyt = localStorage.getItem(BHYT_STORAGE_KEY);
    if (rawBhyt) {
      const profiles = JSON.parse(rawBhyt) as Record<string, LocalBhytLike>;
      if (profiles && typeof profiles === 'object') {
        const srcBhyt =
          profiles[srcKey] ||
          (normalizedSourceCode
            ? Object.values(profiles).find(
                (p) => (p.unitCode || '').trim().toUpperCase() === normalizedSourceCode
              )
            : undefined);
        if (srcBhyt && !profiles[dstKey]) {
          profiles[dstKey] = {
            ...srcBhyt,
            key: dstKey,
            unitCode: normalizedTargetCode,
            updatedAt: new Date().toISOString(),
          };
          localStorage.setItem(BHYT_STORAGE_KEY, JSON.stringify(profiles));
          bhytProfileCopied = true;
        }
      }
    }
  } catch {
    // Ignore storage parse/write issues
  }

  return { dossierEmployeesCopied, bhytProfileCopied };
}
