import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { readCachedProfile } from '../lib/profile';
import { paymentFollowupUrgency } from '../lib/paymentFollowups';
import type { PaymentFollowup } from '../lib/paymentFollowups';
import { formatVnNumber } from '../lib/numberFormat';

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
      if (!force && Date.now() - lastLoadedAt < 900000) return;
      fetching = true;
      try {
        const [taxRes, bhxhSummaryRes] = await Promise.all([
          supabase.rpc('payment_followup_portal', { p_staff_id: profile.id, p_summary_only: true }),
          supabase.rpc('bhxh_followup_portal', { p_staff_id: profile.id, p_summary_only: true }),
        ]);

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
    document.addEventListener('visibilitychange', onRefresh);
    window.addEventListener('taskflow-payment-followups-changed', onForced);
    window.addEventListener('taskflow-profile-changed', onForced);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onRefresh);
      window.removeEventListener('taskflow-payment-followups-changed', onForced);
      window.removeEventListener('taskflow-profile-changed', onForced);
    };
  }, []);

  if (!failed && !counts) return null;

  const bhxh = counts?.bhxh || { unpaid: 0, attention: 0, overdue: 0 };
  const tax = counts?.tax || { unpaid: 0, attention: 0, overdue: 0 };
  const hasAnyItem = failed || bhxh.unpaid > 0 || bhxh.attention > 0 || bhxh.overdue > 0 || tax.unpaid > 0 || tax.attention > 0 || tax.overdue > 0;

  // Khi không có khoản nào chờ đóng hay đến hạn, ẩn hoàn toàn để giao diện sạch gọn
  if (!hasAnyItem) return null;

  const hasUrgent = bhxh.attention > 0 || bhxh.overdue > 0 || tax.attention > 0 || tax.overdue > 0;

  return (
    <div
      className={`rounded-xl border px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs ${
        hasUrgent
          ? 'bg-amber-50/90 border-amber-300 text-amber-950'
          : 'bg-white/95 border-slate-200 text-slate-700'
      }`}
    >
      <span className="inline-flex items-center gap-1.5 font-semibold shrink-0">
        <BellRing size={14} className={hasUrgent ? 'text-amber-600' : 'text-slate-400'} />
        Nhắc đóng nghĩa vụ:
      </span>

      {failed ? (
        <span className="text-amber-800">
          Chưa tải được nhắc đóng.{' '}
          <Link to="/insurance?tab=reminders" className="underline font-semibold text-blue-700">Mở BHXH</Link> ·{' '}
          <Link to="/tax-followups" className="underline font-semibold text-blue-700">Mở Thuế</Link>
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-2 flex-1">
          {(['bhxh', 'tax'] as const).map((scope) => {
            const stat = counts?.[scope] || { unpaid: 0, attention: 0, overdue: 0 };
            if (stat.unpaid === 0 && stat.attention === 0 && stat.overdue === 0) return null;
            const label = scope === 'bhxh' ? 'BHXH' : 'Thuế';
            const baseUrl = scope === 'bhxh' ? '/insurance?tab=reminders' : '/tax-followups';
            const targetUrl = `${baseUrl}${stat.attention ? `${baseUrl.includes('?') ? '&' : '?'}filter=attention` : ''}`;
            return (
              <Link
                key={scope}
                to={targetUrl}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition tabular-nums ${
                  stat.overdue > 0
                    ? 'bg-rose-50 border-rose-200 text-rose-900 hover:bg-rose-100'
                    : stat.attention > 0
                      ? 'bg-white border-amber-300 text-amber-950 hover:bg-amber-100/70'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <strong>{label}:</strong>
                {stat.attention > 0 && <span className="font-semibold text-amber-800">{formatVnNumber(stat.attention)} cần nhắc</span>}
                {stat.overdue > 0 && <span className="font-semibold text-rose-700">· {formatVnNumber(stat.overdue)} quá hạn</span>}
                {stat.attention === 0 && stat.overdue === 0 && <span>{formatVnNumber(stat.unpaid)} chờ đóng</span>}
                <span className="text-blue-700 font-semibold ml-0.5">→</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
