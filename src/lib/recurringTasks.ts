export type RecurringFrequency = 'quarterly' | 'monthly' | 'weekly' | 'daily';
export type QuarterMonthPosition = 1 | 2 | 3;

export interface RecurringSchedule {
  frequency: RecurringFrequency;
  month_day: number;
  week_day: number;
  /** 1 = Đầu quý (T1, 4, 7, 10) | 2 = Giữa quý (T2, 5, 8, 11) | 3 = Cuối quý (T3, 6, 9, 12) */
  quarter_month?: QuarterMonthPosition | number | null;
  start_on: string;
  end_on: string;
}

export const WEEK_DAYS = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];

export const QUARTER_MONTH_OPTIONS = [
  { value: 1 as const, label: 'Đầu quý (Tháng 1, 4, 7, 10)', shortLabel: 'đầu quý (T1, 4, 7, 10)' },
  { value: 2 as const, label: 'Giữa quý (Tháng 2, 5, 8, 11)', shortLabel: 'giữa quý (T2, 5, 8, 11)' },
  { value: 3 as const, label: 'Cuối quý (Tháng 3, 6, 9, 12)', shortLabel: 'cuối quý (T3, 6, 9, 12)' },
] as const;

export const RECURRING_DOMAINS = [
  ['ke_toan', 'Kế toán'],
  ['bhxh', 'BHXH'],
  ['nop_ho_so', 'GPKD / Setup'],
  ['ra_soat', 'Rà soát'],
  ['dau_tu', 'Đầu tư'],
  ['khac', 'Khác'],
] as const;

export function vietnamToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value).join('-');
}

export const recurringDateLabel = (value?: string) =>
  value ? value.slice(0, 10).split('-').reverse().join('/') : '—';

// Preview only. The database is authoritative for dates and duplicate prevention.
export function nextRecurringDate(schedule: RecurringSchedule, today: string) {
  const from = schedule.start_on > today ? schedule.start_on : today;
  const date = new Date(`${from}T00:00:00Z`);
  if (!from || Number.isNaN(date.getTime())) return null;

  if (schedule.frequency === 'weekly') {
    if (!Number.isInteger(schedule.week_day) || schedule.week_day < 1 || schedule.week_day > 7) return null;
    date.setUTCDate(date.getUTCDate() + ((schedule.week_day - (date.getUTCDay() || 7) + 7) % 7));
    const day = date.toISOString().slice(0, 10);
    return !schedule.end_on || day <= schedule.end_on ? day : null;
  }

  if (schedule.frequency === 'monthly') {
    if (!Number.isInteger(schedule.month_day) || schedule.month_day < 1 || schedule.month_day > 31) return null;
    const candidate = (year: number, month: number) =>
      new Date(Date.UTC(year, month, Math.min(schedule.month_day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())));
    let next = candidate(date.getUTCFullYear(), date.getUTCMonth());
    if (next < date) next = candidate(date.getUTCFullYear(), date.getUTCMonth() + 1);
    const day = next.toISOString().slice(0, 10);
    return !schedule.end_on || day <= schedule.end_on ? day : null;
  }

  if (schedule.frequency === 'quarterly') {
    const qMonth = Number(schedule.quarter_month ?? 1);
    if (
      !Number.isInteger(schedule.month_day) ||
      schedule.month_day < 1 ||
      schedule.month_day > 31 ||
      !Number.isInteger(qMonth) ||
      qMonth < 1 ||
      qMonth > 3
    ) {
      return null;
    }
    const candidate = (year: number, month0: number) =>
      new Date(
        Date.UTC(year, month0, Math.min(schedule.month_day, new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate())),
      );
    const qIndex = Math.floor(date.getUTCMonth() / 3);
    const targetMonth0 = qIndex * 3 + (qMonth - 1);
    let next = candidate(date.getUTCFullYear(), targetMonth0);
    if (next < date) next = candidate(date.getUTCFullYear(), targetMonth0 + 3);
    const day = next.toISOString().slice(0, 10);
    return !schedule.end_on || day <= schedule.end_on ? day : null;
  }

  if (schedule.frequency !== 'daily') return null;
  const day = date.toISOString().slice(0, 10);
  return !schedule.end_on || day <= schedule.end_on ? day : null;
}

export function recurringScheduleLabel(schedule: RecurringSchedule) {
  if (schedule.frequency === 'quarterly') {
    const qm = Number(schedule.quarter_month ?? 1);
    const pos =
      QUARTER_MONTH_OPTIONS.find((opt) => opt.value === qm)?.shortLabel ||
      QUARTER_MONTH_OPTIONS[0].shortLabel;
    return `Ngày ${schedule.month_day} ${pos} · Hằng quý`;
  }
  if (schedule.frequency === 'monthly') return `Ngày ${schedule.month_day} hằng tháng`;
  if (schedule.frequency === 'weekly') return `${WEEK_DAYS[schedule.week_day - 1]} hằng tuần`;
  return 'Hằng ngày';
}

export function renderRecurringContent(content: string, day: string) {
  const [year, month] = day.split('-');
  const monthNum = Number(month) || 1;
  const yearNum = Number(year) || new Date().getFullYear();
  const curQ = Math.floor((monthNum - 1) / 3) + 1;
  const prevQ = curQ === 1 ? 4 : curQ - 1;
  const prevQYear = curQ === 1 ? yearNum - 1 : yearNum;

  return content
    .replaceAll('{{thang}}', month)
    .replaceAll('{{nam}}', year)
    .replaceAll('{{ngay}}', recurringDateLabel(day))
    .replaceAll('{{quy}}', String(curQ))
    .replaceAll('{{quy_truoc}}', String(prevQ))
    .replaceAll('{{nam_quy_truoc}}', String(prevQYear));
}
