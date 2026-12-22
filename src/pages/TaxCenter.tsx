import { lazy, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, ClipboardCheck, FileCheck2, FileCode2, ReceiptText } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { readCachedProfile } from '../lib/profile';
import { dedupeInternalCompanyClients, isInternalCompanyClient } from '../components/newTask/newTaskConstants';
import type { TaxClientOption } from '../lib/taxAccounting';

const PaymentFollowups = lazy(() => import('./PaymentFollowups'));
const TaxLedgerTab = lazy(() => import('../components/tax/TaxLedgerTab'));
const TaxDocumentsTab = lazy(() => import('../components/tax/TaxDocumentsTab'));
const TaxClosingTab = lazy(() => import('../components/tax/TaxClosingTab'));
const TaxNoticesTab = lazy(() => import('../components/tax/TaxNoticesTab'));

const TABS = [
  { key: 'followups', label: 'Nhắc đóng thuế', icon: ReceiptText },
  { key: 'ledger', label: 'Sổ nghĩa vụ & Đọc XML', icon: FileCode2 },
  { key: 'documents', label: 'Bàn giao chứng từ', icon: FileCheck2 },
  { key: 'closing', label: 'Đóng sổ & Quyết toán năm', icon: ClipboardCheck },
  { key: 'notices', label: 'Công văn & Thông báo Thuế', icon: Bell },
] as const;

type TaxTabKey = typeof TABS[number]['key'];

export default function TaxCenter() {
  const [params, setParams] = useSearchParams();
  const [clients, setClients] = useState<TaxClientOption[]>([]);
  const rawTab = params.get('tab') || 'followups';
  const activeTab: TaxTabKey = TABS.some(t => t.key === rawTab) ? (rawTab as TaxTabKey) : 'followups';
  const selectedClientId = params.get('client') || '';

  useEffect(() => {
    const profile = readCachedProfile();
    void supabase
      .from('clients')
      .select('id, name, tax_code, contact_name, contact_phone, accounting_person, insurance_person, services')
      .is('archived_at', null)
      .order('name')
      .then(({ data }) => {
        if (!data) return;
        const cleanData = dedupeInternalCompanyClients(data);
        const mine = profile.fullName
          ? cleanData.filter((c: any) =>
              isInternalCompanyClient(c) ||
              c.accounting_person === profile.fullName ||
              c.insurance_person === profile.fullName ||
              (c.services || []).some((s: string) => s === `Rà soát:${profile.fullName}` || s === `Đầu tư:${profile.fullName}`)
            )
          : cleanData;
        setClients((mine.length ? mine : cleanData).map((c: any) => ({
          id: c.id,
          name: c.name,
          tax_code: c.tax_code || '',
          contact_name: c.contact_name,
          contact_phone: c.contact_phone,
        })));
      });
  }, []);

  const setTab = (key: TaxTabKey) => {
    setParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('tab', key);
      return next;
    });
  };

  return (
    <div className="p-3 sm:p-6 max-w-6xl mx-auto space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-gray-800">Kế toán Thuế & Nghĩa vụ Thuế</h1>
        <p className="text-sm text-gray-500 mt-1">
          Nhắc đóng thuế, đọc tờ khai XML xuất PDF thay iTaxViewer, bàn giao chứng từ, quyết toán năm và theo dõi công văn thuế.
        </p>
      </header>

      <nav aria-label="Phân hệ Kế toán Thuế" className="flex flex-wrap gap-2">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={activeTab === key}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
              activeTab === key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </nav>

      <Suspense fallback={<p className="text-sm text-gray-500 p-6 text-center">Đang tải phân hệ thuế...</p>}>
        {activeTab === 'followups' && <PaymentFollowups scope="tax" embedded />}
        {activeTab === 'ledger' && <TaxLedgerTab clients={clients} selectedClientId={selectedClientId} />}
        {activeTab === 'documents' && <TaxDocumentsTab clients={clients} selectedClientId={selectedClientId} />}
        {activeTab === 'closing' && <TaxClosingTab clients={clients} selectedClientId={selectedClientId} />}
        {activeTab === 'notices' && <TaxNoticesTab clients={clients} selectedClientId={selectedClientId} />}
      </Suspense>
    </div>
  );
}
