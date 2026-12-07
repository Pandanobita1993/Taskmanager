import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { readCachedProfile } from '../lib/profile';
import { paymentFollowupUrgency } from '../lib/paymentFollowups';
import type { PaymentFollowup } from '../lib/paymentFollowups';

interface ScopeCounts {
  unpaid: number;
  attention: number;
  overdue: number;
}

export function PaymentFollowupReminder() {
  const [counts, setCounts] = useState<{ bhxh: ScopeCounts; tax: ScopeCounts } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let fetching = false;
    let lastLoadedAt = 0;

    const summarizeRecords = (records: PaymentFollowup[], today: string, isBhxh: boolean): ScopeCounts => {
      const open = records.filter(row => (isBhxh ? row.kind === 'bhxh' : row.kind !== 'bhxh') && row.status !== 'paid' && row.status !== 'cancelled');
      return {
        unpaid: open.length,
        attention: open.filter(row => paymentFollowupUrgency(row, today)).length,
        overdue: open.filter(row => row.due_on < today).length,
      };
    };

    const load = async (force = false) => {
      const profile = readCachedProfile();
      if (!profile.id || fetching || document.hidden) return;
      if (!force && Date.now() - lastLoadedAt < 180000) return;
      fetching = true;
      try {
        const [taxRes, bhxhSummaryRes] = await Promise.all([
          supabase.rpc('payment_followup_portal', { p_staff_id: profile.id, p_summary_only: true }),
          supabase.rpc('bhxh_followup_portal', { p_staff_id: profile.id, p_summary_only: true }),
        ]);

        // Fallback nếu DB chưa chạy migration thêm tham số p_summary_only cho bhxh_followup_portal
        const bhxhRes = bhxhSummaryRes.error && bhxhSummaryRes.error.code === 'PGRST202'
          ? await supabase.rpc('bhxh_followup_portal', { p_staff_id: profile.id })
          : bhxhSummaryRes;

        if (!active) return;
        if (taxRes.error || bhxhRes.error || !taxRes.data || !bhxhRes.data) {
          setCounts(null);
          setFailed(true);
          return;
        }

        const bhxhSummary: ScopeCounts = bhxhRes.data.summary
          ? bhxhRes.data.summary
          : summarizeRecords(bhxhRes.data.records || [], bhxhRes.data.today, true);

        const taxSummary: ScopeCounts = taxRes.data.summary
          ? {
              unpaid: Math.max(0, Number(taxRes.data.summary.unpaid || 0) - bhxhSummary.unpaid),
              attention: Math.max(0, Number(taxRes.data.summary.attention || 0) - bhxhSummary.attention),
              overdue: Math.max(0, Number(taxRes.data.summary.overdue || 0) - bhxhSummary.overdue),
            }
          : summarizeRecords(taxRes.data.records || [], taxRes.data.today, false);

        setCounts({ bhxh: bhxhSummary, tax: taxSummary });
        setFailed(false);
        lastLoadedAt = Date.now();
      } catch {
        if (active) { setCounts(null); setFailed(true); }
      } finally {
        fetching = false;
      }
    };

    void load(true);
    const onRefresh = () => void load(false);
    const onForced = () => void load(true);
    const timer = window.setInterval(onRefresh, 300000);
    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    window.addEventListener('taskflow-payment-followups-changed', onForced);
    window.addEventListener('taskflow-profile-changed', onForced);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
      window.removeEventListener('taskflow-payment-followups-changed', onForced);
      window.removeEventListener('taskflow-profile-changed', onForced);
    };
  }, []);

  if (!failed && !counts) return null;
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      {(['bhxh', 'tax'] as const).map(scope => {
        const stat = counts?.[scope] || { unpaid: 0, attention: 0, overdue: 0 };
        const label = scope === 'bhxh' ? 'BHXH' : 'Thuế';
        const url = scope === 'bhxh' ? '/insurance?tab=reminders' : '/tax-followups';
        return (
          <Link
            key={scope}
            to={`${url}${stat.attention ? `${url.includes('?') ? '&' : '?'}filter=attention` : ''}`}
            className={`flex items-start gap-3 rounded-xl p-4 border text-sm ${stat.attention ? 'bg-amber-50 border-amber-300 text-amber-950' : 'bg-white border-gray-200 text-gray-700'}`}
          >
            <BellRing size={20} className="shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{label}{stat.attention ? ` · ${stat.attention} khoản cần kiểm tra / nhắc khách` : ''}</p>
              <p className="text-xs mt-1">
                {failed ? 'Chưa tải được nhắc đóng. Mở sổ theo dõi để kiểm tra.' : `${stat.unpaid} khoản còn chờ đóng · ${stat.overdue} khoản quá hạn.`}
              </p>
            </div>
            <span className="ml-auto shrink-0 font-semibold text-blue-700 text-xs">Xem →</span>
          </Link>
        );
      })}
    </div>
  );
}
