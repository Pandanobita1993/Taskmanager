import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRightLeft, Building2, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { readCachedProfile } from '../lib/profile';
import { BHXH_UNIT_KINDS, bhxhUnitKindLabel, bhxhUnitLabel } from '../lib/bhxhUnits';
import type { BhxhUnit } from '../lib/bhxhUnits';
import { compareAgencyCodes, VIETNAM_BANKS } from '../lib/bhxhAgencies';
import type { BhxhAgency, ClientReceiver } from '../lib/bhxhAgencies';
import { transferLocalBhxhUnitProfiles } from '../lib/bhxhUnitTransfer';

type Client = {
  id: string;
  name: string;
  tax_code: string;
  archived: boolean;
  participating: boolean;
  can_edit_units: boolean;
  units: BhxhUnit[];
};

type UnitFormState = BhxhUnit & {
  requestId: string;
  agency_id: string;
  account_id: string;
  receiver_version: number;
  carryFromUnitId: string;
  carryChoiceTouched: boolean;
};

type TransferModalState = {
  client: Client;
  targetUnit: BhxhUnit;
  sourceUnitId: string;
  requestId: string;
};

const field = 'mt-1 w-full rounded-lg border bg-white p-2 text-sm disabled:bg-gray-100';
const button = 'rounded-lg border px-3 py-2 text-sm disabled:opacity-50';

function compatibleSourceUnits(client: Client | undefined, targetId: string, targetKind: BhxhUnit['kind']) {
  if (!client) return [];
  return client.units.filter(
    (u) => u.id !== targetId && (u.kind === null || targetKind === null || u.kind === targetKind)
  );
}

function defaultCarryCandidate(
  client: Client | undefined,
  targetId: string,
  targetKind: BhxhUnit['kind'],
  preferredInactiveOnly = false
): BhxhUnit | undefined {
  const candidates = compatibleSourceUnits(client, targetId, targetKind);
  if (!candidates.length) return undefined;
  const sameKindInactive = candidates.find((u) => !u.is_active && u.kind === targetKind && targetKind !== null);
  if (sameKindInactive) return sameKindInactive;
  const legacyUnit = candidates.find((u) => u.kind === null);
  if (legacyUnit) return legacyUnit;
  if (!preferredInactiveOnly) {
    return candidates.find((u) => u.kind === targetKind) || candidates[0];
  }
  return undefined;
}

export default function BhxhUnits({ onChanged }: { onChanged: () => void }) {
  const [params, setParams] = useSearchParams();
  const [clients, setClients] = useState<Client[]>([]);
  const [agencies, setAgencies] = useState<BhxhAgency[]>([]);
  const [receiversByUnit, setReceiversByUnit] = useState<Record<string, ClientReceiver>>({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<UnitFormState | null>(null);
  const [formError, setFormError] = useState('');
  const [transferModal, setTransferModal] = useState<TransferModalState | null>(null);
  const [transferError, setTransferError] = useState('');
  const busy = useRef(false);

  const load = useCallback(async () => {
    const staffId = readCachedProfile().id;
    if (!staffId) return;
    setLoading(true);
    try {
      const [unitsRes, agencyRes] = await Promise.all([
        supabase.rpc('bhxh_units_portal', { p_staff_id: staffId }),
        supabase.rpc('bhxh_agency_portal', { p_staff_id: staffId }),
      ]);
      if (unitsRes.error) {
        setError(
          unitsRes.error.code === 'PGRST202'
            ? 'Chạy toàn bộ file supabase-bhxh-units-migration.sql trong Supabase để bật tối đa 3 mã mỗi khách.'
            : unitsRes.error.message
        );
      } else {
        setClients(unitsRes.data.clients || []);
        setError('');
      }
      if (!agencyRes.error && agencyRes.data) {
        const activeAgencies = ((agencyRes.data.agencies as BhxhAgency[]) || [])
          .filter((a) => a.is_active)
          .sort((a, b) => compareAgencyCodes(a, b, 'asc'));
        setAgencies(activeAgencies);
        const recMap: Record<string, ClientReceiver> = {};
        for (const r of (agencyRes.data.receivers as ClientReceiver[]) || []) {
          if (r.unit_id) recMap[r.unit_id] = r;
        }
        setReceiversByUnit(recMap);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    const onDirectoryChanged = () => void load();
    window.addEventListener('taskflow-bhxh-directory-changed', onDirectoryChanged);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener('taskflow-bhxh-directory-changed', onDirectoryChanged);
    };
  }, [load]);

  useEffect(() => {
    if (!form && !transferModal) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy.current) {
        setForm(null);
        setTransferModal(null);
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [form, transferModal]);

  function edit(client: Client, unit?: BhxhUnit) {
    setFormError('');
    const existingRec = unit ? receiversByUnit[unit.id] : undefined;
    const initialKind = unit ? unit.kind : null;
    const candidate = !unit ? defaultCarryCandidate(client, '', initialKind, true) : undefined;
    const candidateRec = candidate ? receiversByUnit[candidate.id] : undefined;
    const initialRec = existingRec || candidateRec;

    setForm({
      ...(unit || {
        id: crypto.randomUUID(),
        client_id: client.id,
        kind: null,
        code: '',
        is_active: true,
        version: 0,
        notes: '',
      }),
      requestId: crypto.randomUUID(),
      agency_id: initialRec?.agency_id || '',
      account_id: initialRec?.account_id || '',
      receiver_version: existingRec?.version || 0,
      carryFromUnitId: candidate?.id || '',
      carryChoiceTouched: false,
    });
  }

  function update(patch: Partial<UnitFormState>) {
    setForm((previous) => {
      if (!previous) return null;
      const next: UnitFormState = { ...previous, ...patch, requestId: crypto.randomUUID() };
      if (patch.kind !== undefined && !previous.version && !previous.carryChoiceTouched) {
        const client = clients.find((c) => c.id === previous.client_id);
        const candidate = defaultCarryCandidate(client, previous.id, patch.kind, true);
        next.carryFromUnitId = candidate?.id || '';
        if (candidate && !next.agency_id) {
          const rec = receiversByUnit[candidate.id];
          if (rec) {
            next.agency_id = rec.agency_id || '';
            next.account_id = rec.account_id || '';
          }
        }
      }
      return next;
    });
  }

  function handleSelectAgency(agencyId: string) {
    const selectedAgency = agencies.find((a) => a.id === agencyId);
    const autoAccountId = selectedAgency?.accounts.length === 1 ? selectedAgency.accounts[0].id : '';
    update({ agency_id: agencyId, account_id: autoAccountId });
  }

  function handleSelectCarrySource(sourceUnitId: string) {
    const rec = sourceUnitId ? receiversByUnit[sourceUnitId] : undefined;
    update({
      carryFromUnitId: sourceUnitId,
      carryChoiceTouched: true,
      ...(rec && !form?.agency_id
        ? { agency_id: rec.agency_id || '', account_id: rec.account_id || '' }
        : {}),
    });
  }

  async function runTransferStep(
    staffId: string,
    client: Client,
    sourceUnit: BhxhUnit,
    targetUnitId: string,
    targetCode: string,
    requestId: string
  ) {
    let movedPeriods = 0;
    let movedPayments = 0;
    let movedFollowups = 0;
    let copiedReceiver = false;
    let migrationMissing = false;

    const transferRes = await supabase.rpc('transfer_bhxh_unit_data', {
      p_staff_id: staffId,
      p_request_id: requestId,
      p_source_unit_id: sourceUnit.id,
      p_target_unit_id: targetUnitId,
    });

    if (transferRes.error) {
      if (transferRes.error.code === 'PGRST202') {
        migrationMissing = true;
      } else {
        throw transferRes.error;
      }
    } else if (transferRes.data) {
      movedPeriods = Number(transferRes.data.moved_periods || 0);
      movedPayments = Number(transferRes.data.moved_payments || 0);
      movedFollowups = Number(transferRes.data.moved_followups || 0);
      copiedReceiver = Boolean(transferRes.data.copied_receiver);
    }

    const localStats = await transferLocalBhxhUnitProfiles({
      clientId: client.id,
      sourceUnitId: sourceUnit.id,
      sourceCode: sourceUnit.code,
      targetUnitId,
      targetCode,
    });

    return { movedPeriods, movedPayments, movedFollowups, copiedReceiver, migrationMissing, ...localStats };
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || busy.current) return;
    const staffId = readCachedProfile().id;
    const formClient = clients.find((c) => c.id === form.client_id);
    if (!staffId || !formClient) return;

    if (form.is_active && form.code.trim() && Boolean(form.agency_id) !== Boolean(form.account_id)) {
      setFormError('Vui lòng chọn cả Cơ sở BHXH và Tài khoản nhận tiền.');
      return;
    }

    busy.current = true;
    setSaving(true);
    setFormError('');
    setMessage('');

    const isNew = !form.version;
    const sourceUnit = isNew && form.carryFromUnitId
      ? formClient.units.find((u) => u.id === form.carryFromUnitId)
      : undefined;

    try {
      // If replacing an active unit of the same kind/legacy slot, deactivate it first so DB unique index allows the new unit.
      if (sourceUnit && sourceUnit.is_active) {
        const stopNote = sourceUnit.notes?.includes(form.code.trim().toUpperCase())
          ? sourceUnit.notes
          : [sourceUnit.notes?.trim(), `Ngừng để chuyển tiếp sang mã ${form.code.trim().toUpperCase()}`]
              .filter(Boolean)
              .join('\n');
        const stopRes = await supabase.rpc('save_bhxh_unit', {
          p_staff_id: staffId,
          p_request_id: crypto.randomUUID(),
          p_record: {
            id: sourceUnit.id,
            client_id: sourceUnit.client_id,
            kind: sourceUnit.kind,
            code: sourceUnit.code,
            is_active: false,
            version: sourceUnit.version,
            notes: stopNote,
          },
        });
        if (stopRes.error) throw stopRes.error;
      }

      const unitRecord: Record<string, unknown> = {
        id: form.id,
        client_id: form.client_id,
        kind: form.kind,
        code: form.code,
        is_active: form.is_active,
        version: form.version,
        notes: form.notes,
      };
      const unitRes = await supabase.rpc('save_bhxh_unit', {
        p_staff_id: staffId,
        p_request_id: form.requestId,
        p_record: unitRecord,
      });
      if (unitRes.error) throw unitRes.error;

      let transferSummaryText = '';
      let copiedReceiverVersion = form.receiver_version;
      let copiedSameReceiver = false;
      if (sourceUnit && form.is_active && form.code.trim()) {
        const stats = await runTransferStep(
          staffId,
          formClient,
          sourceUnit,
          form.id,
          form.code,
          crypto.randomUUID()
        );
        if (stats.copiedReceiver) {
          copiedReceiverVersion = 1;
          const srcRec = receiversByUnit[sourceUnit.id];
          copiedSameReceiver =
            (form.agency_id || '') === (srcRec?.agency_id || '') &&
            (form.account_id || '') === (srcRec?.account_id || '');
        }
        const parts: string[] = [];
        if (stats.movedPeriods) parts.push(`${stats.movedPeriods} kỳ C12`);
        if (stats.movedPayments) parts.push(`${stats.movedPayments} lần nộp`);
        if (stats.movedFollowups) parts.push(`${stats.movedFollowups} nhắc khách`);
        if (stats.dossierEmployeesCopied) parts.push(`${stats.dossierEmployeesCopied} nhân sự TK3-TS`);
        if (stats.bhytProfileCopied) parts.push('hồ sơ tra thẻ BHYT');
        transferSummaryText = stats.migrationMissing
          ? ` Đã chuyển hồ sơ nhân sự/cơ sở sang mã mới; chạy thêm file supabase-bhxh-unit-transfer-migration.sql trong Supabase để chuyển nốt C12 & tiền nộp cũ.`
          : parts.length
            ? ` Đã tiếp chuyển từ mã ${sourceUnit.code || 'cũ'}: ${parts.join(', ')}.`
            : ` Đã ghi nhận tiếp chuyển từ mã ${sourceUnit.code || 'cũ'}.`;
      }

      // Save default agency/account receiver if assigned (or cleared) and not already identical to SQL-copied receiver
      const existingRec = receiversByUnit[form.id];
      const recChanged =
        (form.agency_id || '') !== (existingRec?.agency_id || '') ||
        (form.account_id || '') !== (existingRec?.account_id || '');
      const shouldSaveReceiver =
        form.is_active &&
        form.code.trim() &&
        !copiedSameReceiver &&
        (Boolean(form.agency_id) || (Boolean(existingRec?.agency_id) && recChanged) || copiedReceiverVersion > 0);
      if (shouldSaveReceiver) {
        const recRes = await supabase.rpc('save_bhxh_directory', {
          p_staff_id: staffId,
          p_request_id: crypto.randomUUID(),
          p_entity: 'receiver',
          p_record: {
            client_id: form.client_id,
            unit_id: form.id,
            agency_id: form.agency_id || null,
            account_id: form.account_id || null,
            version: copiedReceiverVersion,
          },
        });
        if (recRes.error) throw recRes.error;
        window.dispatchEvent(new Event('taskflow-bhxh-directory-changed'));
      }

      setForm(null);
      setMessage(`Đã lưu mã đơn vị.${transferSummaryText}`);
      window.dispatchEvent(new Event('taskflow-bhxh-ledger-changed'));
      await load();
      onChanged();
    } catch (cause: any) {
      setFormError(cause.message || 'Chưa lưu được mã đơn vị.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function submitTransfer(event: FormEvent) {
    event.preventDefault();
    if (!transferModal || !transferModal.sourceUnitId || busy.current) return;
    const staffId = readCachedProfile().id;
    const sourceUnit = transferModal.client.units.find((u) => u.id === transferModal.sourceUnitId);
    if (!staffId || !sourceUnit) return;

    busy.current = true;
    setSaving(true);
    setTransferError('');
    setMessage('');

    try {
      const stats = await runTransferStep(
        staffId,
        transferModal.client,
        sourceUnit,
        transferModal.targetUnit.id,
        transferModal.targetUnit.code,
        transferModal.requestId
      );

      // Copy receiver in case SQL function was missing (PGRST202 fallback)
      const srcRec = receiversByUnit[sourceUnit.id];
      const dstRec = receiversByUnit[transferModal.targetUnit.id];
      if (stats.migrationMissing && srcRec?.agency_id && srcRec?.account_id && !dstRec?.agency_id) {
        await supabase.rpc('save_bhxh_directory', {
          p_staff_id: staffId,
          p_request_id: crypto.randomUUID(),
          p_entity: 'receiver',
          p_record: {
            client_id: transferModal.client.id,
            unit_id: transferModal.targetUnit.id,
            agency_id: srcRec.agency_id,
            account_id: srcRec.account_id,
            version: dstRec?.version || 0,
          },
        });
      }

      const parts: string[] = [];
      if (stats.movedPeriods) parts.push(`${stats.movedPeriods} kỳ C12`);
      if (stats.movedPayments) parts.push(`${stats.movedPayments} lần nộp`);
      if (stats.movedFollowups) parts.push(`${stats.movedFollowups} nhắc khách`);
      if (stats.dossierEmployeesCopied) parts.push(`${stats.dossierEmployeesCopied} nhân sự TK3-TS`);
      if (stats.bhytProfileCopied) parts.push('hồ sơ tra thẻ BHYT');

      setTransferModal(null);
      setMessage(
        stats.migrationMissing
          ? `Đã chuyển hồ sơ nhân sự/BHYT/cơ sở từ ${sourceUnit.code || 'mã cũ'} sang ${transferModal.targetUnit.code}. Để chuyển nốt sổ C12 & tiền nộp cũ trên Supabase, hãy chạy file supabase-bhxh-unit-transfer-migration.sql.`
          : parts.length
            ? `Đã tiếp chuyển sang mã ${transferModal.targetUnit.code}: ${parts.join(', ')}.`
            : `Đã hoàn tất tiếp chuyển từ mã ${sourceUnit.code || 'cũ'} sang ${transferModal.targetUnit.code}.`
      );
      window.dispatchEvent(new Event('taskflow-bhxh-directory-changed'));
      window.dispatchEvent(new Event('taskflow-bhxh-ledger-changed'));
      await load();
      onChanged();
    } catch (cause: any) {
      setTransferError(cause.message || 'Chưa thể tiếp chuyển dữ liệu.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const selected = params.get('client') || '';
  const agencyFilter = params.get('agency') || '';
  const queryText = search.trim().toLocaleLowerCase('vi');
  const unitMatchesAgency = (unit: BhxhUnit) => {
    if (!agencyFilter) return true;
    const agencyId = receiversByUnit[unit.id]?.agency_id || '';
    return agencyFilter === 'none' ? !agencyId : agencyId === agencyFilter;
  };
  const agencyUnitCounts = new Map<string, number>();
  let unassignedUnitCount = 0;
  for (const client of clients) {
    for (const unit of client.units) {
      if (!unit.is_active) continue;
      const agencyId = receiversByUnit[unit.id]?.agency_id || '';
      if (agencyId) agencyUnitCounts.set(agencyId, (agencyUnitCounts.get(agencyId) || 0) + 1);
      else unassignedUnitCount += 1;
    }
  }
  const usedAgencies = agencies.filter((a) => agencyUnitCounts.has(a.id));
  const filteredClients = clients.filter(
    (client) =>
      (!queryText ||
        `${client.name} ${client.tax_code} ${client.units.map((unit) => unit.code).join(' ')}`
          .toLocaleLowerCase('vi')
          .includes(queryText)) &&
      (!agencyFilter || client.units.some(unitMatchesAgency))
  );
  const visible = filteredClients.filter((client) => !selected || client.id === selected);
  const visibleUnitRows = visible.flatMap((client) =>
    client.units
      .filter((unit) => unit.is_active && unit.code.trim() && unitMatchesAgency(unit))
      .map((unit) => ({ client, unit }))
  );
  const setAgencyFilter = (value: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete('unit');
      next.delete('client');
      if (value) next.set('agency', value);
      else next.delete('agency');
      return next;
    });
  const copyVisibleUnitCodes = async () => {
    const text = visibleUnitRows.map(({ client, unit }) => `${unit.code.trim()}\t${client.name}\t${client.tax_code}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`Đã sao chép ${visibleUnitRows.length} mã đơn vị (mã · tên công ty · MST) để dán tra cứu C12.`);
    } catch {
      setError('Không sao chép được vào bộ nhớ tạm. Vui lòng thử lại.');
    }
  };
  const formClient = clients.find((client) => client.id === form?.client_id);
  const selectedFormAgency = agencies.find((a) => a.id === form?.agency_id);
  const carryCandidates = form && !form.version ? compatibleSourceUnits(formClient, form.id, form.kind) : [];
  const conflictingActiveUnit = form
    ? formClient?.units.find(
        (unit) =>
          unit.id !== form.id &&
          unit.is_active &&
          unit.kind === form.kind &&
          unit.id !== form.carryFromUnitId
      )
    : undefined;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-800">Mã đơn vị BHXH</h2>
          <p className="text-xs text-gray-500">Quản lý mã đơn vị (NLĐ, ĐDPL, Nước ngoài), gán cơ sở BHXH và tiếp chuyển dữ liệu mã cũ.</p>
        </div>
        <button className={`${button} inline-flex items-center gap-1.5 bg-white`} disabled={loading} onClick={() => void load()}>
          <RefreshCw size={14} /> Làm mới
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg p-3">{message}</p>}

      <div className="flex flex-wrap gap-2.5 bg-white border border-gray-200 rounded-xl p-3">
        <label className="flex-1 min-w-44 text-xs text-gray-600">
          Tìm tên / MST / mã đơn vị
          <input className={field} placeholder="Gõ tên cty, MST hoặc mã ĐV..." value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="flex-1 min-w-44 text-xs text-gray-600">
          Lọc theo BHXH cơ sở
          <select className={field} value={agencyFilter} onChange={(event) => setAgencyFilter(event.target.value)}>
            <option value="">Tất cả cơ sở BHXH</option>
            {usedAgencies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.agency_code} · {a.name} ({agencyUnitCounts.get(a.id)} mã)
              </option>
            ))}
            {unassignedUnitCount > 0 && <option value="none">Chưa gắn cơ sở BHXH ({unassignedUnitCount} mã)</option>}
          </select>
        </label>
        <label className="flex-1 min-w-44 text-xs text-gray-600">
          Lọc theo khách hàng
          <select
            className={field}
            value={selected}
            onChange={(event) =>
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                next.delete('unit');
                if (event.target.value) next.set('client', event.target.value);
                else next.delete('client');
                return next;
              })
            }
          >
            <option value="">Tất cả khách ({filteredClients.length})</option>
            {filteredClients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {agencyFilter && !loading && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-sm">
          <p className="text-emerald-900">
            <strong>{visibleUnitRows.length}</strong> mã đơn vị đang dùng · <strong>{visible.length}</strong> khách thuộc{' '}
            <strong>
              {agencyFilter === 'none'
                ? 'nhóm chưa gắn cơ sở BHXH'
                : (() => {
                    const a = agencies.find((item) => item.id === agencyFilter);
                    return a ? `${a.agency_code} · ${a.name}` : 'cơ sở đã chọn';
                  })()}
            </strong>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${button} bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-100`}
              disabled={!visibleUnitRows.length}
              onClick={() => void copyVisibleUnitCodes()}
            >
              Sao chép danh sách mã
            </button>
            <button type="button" className={`${button} bg-white`} onClick={() => setAgencyFilter('')}>
              Bỏ lọc
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">Đang tải mã đơn vị…</p>
      ) : (
        visible.map((client) => (
          <article key={client.id} className="rounded-xl border border-gray-200 bg-white p-4 space-y-2.5">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h3 className="font-bold text-gray-800">{client.name}</h3>
                <p className="text-xs text-gray-500">
                  MST {client.tax_code} · {client.units.filter((unit) => unit.is_active).length}/3 mã đang dùng
                  {client.archived && ' · Khách lưu trữ'}
                </p>
              </div>
              {client.can_edit_units && !client.archived && client.participating && (
                <button
                  className={button}
                  disabled={client.units.filter((unit) => unit.is_active).length >= 3}
                  onClick={() => edit(client)}
                >
                  Thêm mã đơn vị
                </button>
              )}
            </div>
            {!client.can_edit_units && <p className="text-xs text-gray-500">Cần phân quyền BHXH để thiết lập mã đơn vị.</p>}
            {!client.units.length && <p className="text-xs text-amber-800">Chưa thiết lập mã đơn vị.</p>}
            {client.units.filter(unitMatchesAgency).map((unit) => {
              const rec = receiversByUnit[unit.id];
              const ag = rec?.agency_id ? agencies.find((a) => a.id === rec.agency_id) : undefined;
              const acc = ag?.accounts.find((a) => a.id === rec?.account_id);
              const bankShort = acc ? VIETNAM_BANKS.find((b) => b.bin === acc.bank_bin)?.shortName : '';
              const transferSources = unit.is_active && unit.code.trim()
                ? compatibleSourceUnits(client, unit.id, unit.kind)
                : [];

              return (
                <div key={unit.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-gray-50/50 px-3 py-2.5">
                  <div className="space-y-0.5">
                    <p className={`text-sm font-semibold ${unit.is_active ? 'text-gray-800' : 'text-gray-500'}`}>
                      {bhxhUnitLabel(unit)}
                      {!unit.is_active && ' · Ngừng sử dụng'}
                    </p>
                    <p className="text-xs text-gray-500 flex items-center gap-1 flex-wrap">
                      <Building2 size={12} className="text-emerald-700 shrink-0" />
                      {ag ? (
                        <span>
                          <strong className="text-emerald-800">{ag.agency_code} · {ag.name}</strong>
                          {acc && ` (${bankShort ? `${bankShort} · ` : ''}${acc.account_no})`}
                        </span>
                      ) : (
                        <span className="text-amber-700">Chưa gắn cơ sở BHXH</span>
                      )}
                    </p>
                    {unit.notes && <p className="text-xs text-gray-500 whitespace-pre-wrap mt-0.5">{unit.notes}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={button}
                      onClick={() =>
                        setParams((previous) => {
                          const next = new URLSearchParams(previous);
                          next.set('tab', 'c12');
                          next.set('client', client.id);
                          next.set('unit', unit.id);
                          return next;
                        })
                      }
                    >
                      Xem sổ
                    </button>
                    {client.can_edit_units && transferSources.length > 0 && (
                      <button
                        className={`${button} text-blue-700 border-blue-200 bg-blue-50/60 hover:bg-blue-100/70 inline-flex items-center gap-1`}
                        onClick={() => {
                          setTransferError('');
                          const defSrc = defaultCarryCandidate(client, unit.id, unit.kind, false);
                          setTransferModal({
                            client,
                            targetUnit: unit,
                            sourceUnitId: defSrc?.id || transferSources[0].id,
                            requestId: crypto.randomUUID(),
                          });
                        }}
                      >
                        <ArrowRightLeft size={13} /> Tiếp chuyển từ mã cũ
                      </button>
                    )}
                    {client.can_edit_units && (
                      <button className={button} onClick={() => edit(client, unit)}>
                        {unit.kind ? 'Sửa' : 'Phân loại'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </article>
        ))
      )}

      {form && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3">
          <section role="dialog" aria-modal="true" aria-labelledby="bhxh-unit-title" className="max-h-[92vh] overflow-y-auto w-full max-w-xl rounded-xl bg-white p-5 space-y-4">
            <h2 id="bhxh-unit-title" className="font-bold text-lg">
              {form.version ? 'Cập nhật mã đơn vị' : 'Thêm mã đơn vị'} · {formClient?.name}
            </h2>
            <form onSubmit={save} className="space-y-4">
              <fieldset disabled={saving} className="space-y-4">
                <label className="block text-sm">
                  Nhóm mã *
                  <select
                    required={!form.version}
                    disabled={!!formClient?.units.find((unit) => unit.id === form.id)?.kind && !!form.has_activity}
                    value={form.kind || ''}
                    onChange={(event) => update({ kind: (event.target.value || null) as BhxhUnit['kind'] })}
                    className={field}
                  >
                    <option value="">{form.version ? 'Chờ phân loại' : 'Chọn nhóm'}</option>
                    {BHXH_UNIT_KINDS.map(([kind, label]) => (
                      <option key={kind} value={kind}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm">
                  Mã đơn vị *
                  <input
                    required={!!form.code || !form.version}
                    disabled={!!form.has_activity && !!formClient?.units.find((unit) => unit.id === form.id)?.code}
                    maxLength={30}
                    pattern="[A-Za-z0-9]{2,30}"
                    value={form.code}
                    onChange={(event) => update({ code: event.target.value.toUpperCase() })}
                    className={field}
                  />
                </label>

                {!form.version && carryCandidates.length > 0 && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 space-y-2">
                    <label className="block text-xs font-semibold text-blue-900">
                      Tiếp chuyển dữ liệu từ mã cũ cùng nhóm ({bhxhUnitKindLabel(form.kind)})
                      <select
                        value={form.carryFromUnitId}
                        onChange={(event) => handleSelectCarrySource(event.target.value)}
                        className={field}
                      >
                        <option value="">Không tiếp chuyển (tạo mã mới trắng)</option>
                        {carryCandidates.map((u) => (
                          <option key={u.id} value={u.id}>
                            {bhxhUnitLabel(u)} {u.is_active ? '(Đang dùng — sẽ tự ngừng mã này)' : '(Đã ngừng)'}
                          </option>
                        ))}
                      </select>
                    </label>
                    {form.carryFromUnitId && (
                      <p className="text-[11px] text-blue-800">
                        Tự động chuyển công nợ C12, tiền đã nộp, nhắc khách, cơ sở BHXH, danh sách nhân sự TK3-TS & hồ sơ BHYT từ mã cũ sang mã mới này.
                      </p>
                    )}
                  </div>
                )}

                {conflictingActiveUnit && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    Khách đang có mã <strong>{conflictingActiveUnit.code || 'chưa có mã'}</strong> cùng nhóm đang hoạt động.
                    {!form.version ? ' Hãy chọn mã đó ở mục "Tiếp chuyển dữ liệu từ mã cũ" bên trên hoặc ngừng mã cũ trước.' : ' Hãy ngừng mã cũ trước khi kích hoạt mã này.'}
                  </p>
                )}

                {/* Gán Cơ sở BHXH & Tài khoản nhận trực tiếp tại đây */}
                <div className="rounded-lg border border-gray-200 bg-gray-50/80 p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
                    <Building2 size={14} className="text-emerald-700" />
                    Cơ sở BHXH quản lý & tài khoản thu (tùy chọn)
                  </p>
                  {!form.is_active || !form.code.trim() ? (
                    <p className="text-xs text-gray-500">Chỉ gắn cơ sở BHXH khi mã đang sử dụng và đã nhập mã đơn vị.</p>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <label className="block text-xs text-gray-600">
                        Cơ sở BHXH
                        <select
                          value={form.agency_id}
                          onChange={(event) => handleSelectAgency(event.target.value)}
                          className={field}
                        >
                          <option value="">-- Chưa gắn cơ sở --</option>
                          {agencies.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.agency_code} · {a.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs text-gray-600">
                        Tài khoản nhận {form.agency_id ? '*' : ''}
                        <select
                          required={!!form.agency_id}
                          disabled={!form.agency_id}
                          value={form.account_id}
                          onChange={(event) => update({ account_id: event.target.value })}
                          className={field}
                        >
                          <option value="">-- Chọn tài khoản --</option>
                          {selectedFormAgency?.accounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {VIETNAM_BANKS.find((b) => b.bin === acc.bank_bin)?.shortName} · {acc.account_no}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                {form.has_activity && (
                  <p className="text-xs text-amber-900">
                    Mã đã có dữ liệu: giữ số mã và toàn bộ công nợ. Nếu đổi mã mới, hãy ngừng mã cũ rồi thêm mã mới và chọn tiếp chuyển.
                  </p>
                )}

                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(event) => update({ is_active: event.target.checked })}
                  />{' '}
                  Đang sử dụng
                </label>

                <label className="block text-sm">
                  Ghi chú / lý do ngừng hoặc khôi phục
                  <textarea
                    maxLength={5000}
                    rows={2}
                    value={form.notes || ''}
                    onChange={(event) => update({ notes: event.target.value })}
                    className={field}
                  />
                </label>
              </fieldset>
              {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
              <div className="flex justify-end gap-3">
                <button type="button" className={button} disabled={saving} onClick={() => setForm(null)}>
                  Hủy
                </button>
                <button className={`${button} bg-emerald-600 text-white`} disabled={saving}>
                  {saving ? 'Đang lưu…' : 'Lưu mã đơn vị'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {transferModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3">
          <section role="dialog" aria-modal="true" aria-labelledby="bhxh-transfer-title" className="w-full max-w-lg rounded-xl bg-white p-5 space-y-4">
            <h2 id="bhxh-transfer-title" className="font-bold text-lg flex items-center gap-2">
              <ArrowRightLeft size={18} className="text-blue-600" />
              Tiếp chuyển dữ liệu sang mã {transferModal.targetUnit.code}
            </h2>
            <p className="text-xs text-gray-600">
              Khách hàng: <strong>{transferModal.client.name}</strong> ({bhxhUnitKindLabel(transferModal.targetUnit.kind)})
            </p>
            <form onSubmit={submitTransfer} className="space-y-4">
              <label className="block text-sm">
                Chọn mã cũ cần lấy thông tin *
                <select
                  required
                  value={transferModal.sourceUnitId}
                  onChange={(event) =>
                    setTransferModal((prev) =>
                      prev ? { ...prev, sourceUnitId: event.target.value, requestId: crypto.randomUUID() } : null
                    )
                  }
                  className={field}
                >
                  {compatibleSourceUnits(transferModal.client, transferModal.targetUnit.id, transferModal.targetUnit.kind).map((u) => (
                    <option key={u.id} value={u.id}>
                      {bhxhUnitLabel(u)} {u.is_active ? '(Đang dùng)' : '(Đã ngừng)'}
                    </option>
                  ))}
                </select>
              </label>
              <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900 space-y-1">
                <p className="font-semibold">Dữ liệu sẽ được tiếp chuyển sang mã mới:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Toàn bộ kỳ công nợ C12, quá trình nộp tiền & lịch sử nhắc khách.</li>
                  <li>Cơ sở BHXH quản lý & tài khoản thu mặc định (nếu mã mới chưa gắn).</li>
                  <li>Danh sách nhân sự TK3-TS và hồ sơ theo dõi hạn thẻ BHYT.</li>
                  <li>Mã cũ sẽ được chuyển sang trạng thái <strong>Ngừng sử dụng</strong>.</li>
                </ul>
              </div>
              {transferError && <p role="alert" className="text-sm text-red-700">{transferError}</p>}
              <div className="flex justify-end gap-3">
                <button type="button" className={button} disabled={saving} onClick={() => setTransferModal(null)}>
                  Hủy
                </button>
                <button className={`${button} bg-blue-600 text-white`} disabled={saving}>
                  {saving ? 'Đang tiếp chuyển…' : 'Xác nhận tiếp chuyển'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
