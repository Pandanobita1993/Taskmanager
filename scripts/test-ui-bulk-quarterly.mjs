import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  nextRecurringDate,
  renderRecurringContent,
  recurringScheduleLabel,
} from '../src/lib/recurringTasks.ts';
import {
  formatVnNumber,
  formatVnCurrency,
  stripToRawInteger,
  formatRawIntegerWithDots,
} from '../src/lib/numberFormat.ts';
import {
  isBhxhDossierTask,
  hasTaskProof,
  requiresBhxhProofToComplete,
} from '../src/lib/taskCompletionRules.ts';

// 1. Verify Vietnamese Number Formatting (thousand/million/billion dot separators)
assert.equal(formatVnNumber(0), '0');
assert.equal(formatVnNumber(1500), '1.500');
assert.equal(formatVnNumber(1500000), '1.500.000');
assert.equal(formatVnNumber(1250000000), '1.250.000.000');
assert.equal(formatVnNumber(-250000), '-250.000');
assert.equal(formatVnCurrency(1500000), '1.500.000 đ');
assert.equal(stripToRawInteger('001.500.000'), '1500000');
assert.equal(stripToRawInteger('-250.000', true), '-250000');
assert.equal(stripToRawInteger('-250.000', false), '250000');
assert.equal(formatRawIntegerWithDots('1500000'), '1.500.000');
assert.equal(formatRawIntegerWithDots('-250000', true), '-250.000');

// 2. Verify BHXH Dossier Proof Rule Helpers
assert.equal(isBhxhDossierTask({ action_type: 'bhxh', dossier_code: '123/2026/08009' }), true);
assert.equal(isBhxhDossierTask({ action_type: 'bhxh', dossier_code: '' }), false);
assert.equal(isBhxhDossierTask({ action_type: 'nop_ho_so', dossier_code: 'GPKD-01' }), false);
assert.equal(hasTaskProof({ proof_file: 'public/abc.png' }), true);
assert.equal(hasTaskProof({ proof_file: '', proof_image: '' }), false);
assert.equal(requiresBhxhProofToComplete({ action_type: 'bhxh', dossier_code: 'HS-01', proof_file: '' }), true);
assert.equal(requiresBhxhProofToComplete({ action_type: 'bhxh', dossier_code: 'HS-01', proof_file: 'public/ok.png' }), false);
assert.equal(requiresBhxhProofToComplete({ action_type: 'bhxh', dossier_code: null, proof_file: '' }), false);
assert.equal(requiresBhxhProofToComplete({ action_type: 'nop_ho_so', dossier_code: 'GPKD-01', proof_file: '' }), false);

// 3. Verify Real PostgreSQL Migration (PGlite)
const tempQaPkg = path.join(os.tmpdir(), 'anan-recurrence-qa', 'package.json');
const isolatedRequire = createRequire(tempQaPkg);
const { PGlite } = isolatedRequire('@electric-sql/pglite');
const db = new PGlite();
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => Object.values((await rows(sql, args))[0])[0];

await db.exec(`
  create role anon;
  create role authenticated;
  create table app_users(id uuid primary key default gen_random_uuid(), name text, is_active boolean default true);
  create table clients(
    id uuid primary key default gen_random_uuid(),
    name text,
    tax_code text,
    contact_name text,
    contact_phone text,
    services text[] default '{}',
    accounting_person text,
    insurance_person text,
    archived_at timestamptz
  );
  create table tasks(
    id uuid primary key default gen_random_uuid(),
    type text not null default 'normal',
    client_id uuid references clients(id),
    user_id text,
    contact_person text,
    content text,
    info_provided text,
    info_pending text,
    notes text,
    dossier_code text,
    dossier_progress text,
    is_urgent boolean default false,
    status text default 'received',
    task_category text default 'main',
    action_type text default 'ke_toan',
    resolution_note text,
    completed_at timestamptz,
    proof_file text,
    proof_image text,
    created_at timestamptz default now()
  );
`);

const auditMigration = await fs.readFile(new URL('../supabase-task-update-log-migration.sql', import.meta.url), 'utf8');
await db.exec(auditMigration);

const baseRecurringMigration = await fs.readFile(new URL('../supabase-recurring-tasks-migration.sql', import.meta.url), 'utf8');
const baseRecurringCore = baseRecurringMigration.split('-- CRON INSTALL:')[0] + '\ncommit;';
await db.exec(baseRecurringCore);

const upgradeMigration = await fs.readFile(new URL('../supabase-ui-bulk-quarterly-migration.sql', import.meta.url), 'utf8');
await db.exec(upgradeMigration);
await db.exec(upgradeMigration); // Verify idempotency when run multiple times!

// 4. Verify Quarterly Dates (Đầu quý = 1, Giữa quý = 2, Cuối quý = 3) match between PostgreSQL and TypeScript
const quarterlyCases = [
  // [quarter_month, month_day, start_on, expected]
  [1, 15, '2027-01-01', '2027-01-15'], // Đầu quý T1
  [1, 15, '2027-01-16', '2027-04-15'], // Qua ngày 15/01 -> nhảy sang đầu Quý 2 (15/04)
  [1, 20, '2027-02-10', '2027-04-20'], // Đang tháng 2 chọn đầu quý -> 20/04
  [2, 31, '2027-01-10', '2027-02-28'], // Giữa quý T2 năm không nhuận -> lùi về 28/02
  [2, 31, '2028-01-10', '2028-02-29'], // Giữa quý T2 năm nhuận -> lùi về 29/02
  [2, 15, '2027-05-16', '2027-08-15'], // Qua giữa Quý 2 -> nhảy giữa Quý 3 (15/08)
  [3, 25, '2027-01-05', '2027-03-25'], // Cuối quý T3
  [3, 25, '2027-12-26', '2028-03-25'], // Vượt cuối Quý 4 -> nhảy sang cuối Quý 1 năm sau (25/03/2028)
];

for (const [qm, md, startOn, expected] of quarterlyCases) {
  const sqlNext = await scalar('select recurring_next_date($1, $2, null, $3, $4)::text', ['quarterly', md, startOn, qm]);
  assert.equal(sqlNext, expected, `SQL quarterly mismatch for qm=${qm}, md=${md}, start=${startOn}`);
  const tsNext = nextRecurringDate(
    { frequency: 'quarterly', month_day: md, week_day: 1, quarter_month: qm, start_on: startOn, end_on: '' },
    startOn,
  );
  assert.equal(tsNext, expected, `TS quarterly mismatch for qm=${qm}, md=${md}, start=${startOn}`);
}

assert.match(
  recurringScheduleLabel({ frequency: 'quarterly', month_day: 15, week_day: 1, quarter_month: 1, start_on: '2027-01-01', end_on: '' }),
  /đầu quý.*Hằng quý/,
);
assert.match(
  recurringScheduleLabel({ frequency: 'quarterly', month_day: 20, week_day: 1, quarter_month: 2, start_on: '2027-01-01', end_on: '' }),
  /giữa quý.*Hằng quý/,
);
assert.match(
  recurringScheduleLabel({ frequency: 'quarterly', month_day: 28, week_day: 1, quarter_month: 3, start_on: '2027-01-01', end_on: '' }),
  /cuối quý.*Hằng quý/,
);

// 5. Verify Template Placeholders ({{quy}}, {{quy_truoc}}, {{nam_quy_truoc}})
const tplStr = 'Tờ khai Quý {{quy_truoc}}/{{nam_quy_truoc}} (nộp Q{{quy}}/{{nam}} ngày {{ngay}})';
assert.equal(
  await scalar('select render_recurring_content_sql($1, $2)', [tplStr, '2027-01-15']),
  'Tờ khai Quý 4/2026 (nộp Q1/2027 ngày 15/01/2027)',
);
assert.equal(
  renderRecurringContent(tplStr, '2027-01-15'),
  'Tờ khai Quý 4/2026 (nộp Q1/2027 ngày 15/01/2027)',
);
assert.equal(
  await scalar('select render_recurring_content_sql($1, $2)', [tplStr, '2027-07-15']),
  'Tờ khai Quý 2/2027 (nộp Q3/2027 ngày 15/07/2027)',
);
assert.equal(
  renderRecurringContent(tplStr, '2027-07-15'),
  'Tờ khai Quý 2/2027 (nộp Q3/2027 ngày 15/07/2027)',
);

// 6. Verify Multi-Task x Multi-Company Atomic Batch Save + Quarterly Generation
const staffId = await scalar("insert into app_users(name) values('Kế toán A') returning id");
const c1 = await scalar("insert into clients(name, tax_code, accounting_person, insurance_person) values('Cty Alpha', '0101', 'Kế toán A', 'Kế toán A') returning id");
const c2 = await scalar("insert into clients(name, tax_code, accounting_person, insurance_person) values('Cty Beta', '0102', 'Kế toán A', 'Kế toán A') returning id");
const c3 = await scalar("insert into clients(name, tax_code, accounting_person, insurance_person) values('Cty Gamma', '0103', 'Kế toán A', 'Kế toán A') returning id");

const futureYear = new Date().getUTCFullYear() + 2;
const batchTemplates = [
  {
    request_id: crypto.randomUUID(),
    action_type: 'ke_toan',
    content: 'Kê khai thuế GTGT Quý {{quy_truoc}}/{{nam_quy_truoc}}',
    notes: '',
    frequency: 'quarterly',
    month_day: 15,
    week_day: null,
    quarter_month: 1,
    start_on: `${futureYear}-01-01`,
    end_on: `${futureYear}-12-31`,
  },
  {
    request_id: crypto.randomUUID(),
    action_type: 'ra_soat',
    content: 'Đối chiếu sổ sách cuối Quý {{quy}}/{{nam}}',
    notes: 'Kiểm tra sổ phụ',
    frequency: 'quarterly',
    month_day: 28,
    week_day: null,
    quarter_month: 3,
    start_on: `${futureYear}-01-01`,
    end_on: `${futureYear}-12-31`,
  },
  {
    request_id: crypto.randomUUID(),
    action_type: 'bhxh',
    content: 'Nhắc đóng BHXH tháng {{thang}}/{{nam}}',
    notes: '',
    frequency: 'monthly',
    month_day: 5,
    week_day: null,
    quarter_month: null,
    start_on: `${futureYear}-01-01`,
    end_on: `${futureYear}-12-31`,
  },
];

const batchResult = await scalar('select save_recurring_tasks_batch($1, $2::jsonb, $3::uuid[])', [
  staffId,
  JSON.stringify(batchTemplates),
  [c1, c2, c3],
]);
assert.equal(batchResult.ids.length, 9, '3 tasks x 3 companies = 9 schedules');
assert.equal(batchResult.template_count, 3);

// Generate on Jan 15 of futureYear: monthly (Jan 5) + Q1 start (Jan 15) should fire for all 3 companies = 6 tasks!
// Q1 end (Mar 28) must NOT fire yet!
const genJan15 = await scalar('select generate_recurring_tasks($1, $2)', [`${futureYear}-01-15`, staffId]);
assert.equal(genJan15.created_count, 6);
const gtgtTasks = await rows("select content from tasks where content like 'Kê khai thuế GTGT%'");
assert.equal(gtgtTasks.length, 3);
assert.ok(gtgtTasks.every((t) => t.content === `Kê khai thuế GTGT Quý 4/${futureYear - 1}`));

// Generate on Mar 28 of futureYear: monthly Feb 5 (3) + monthly Mar 5 (3) + Q1 end Mar 28 (3) = 9 new tasks!
const genMar28 = await scalar('select generate_recurring_tasks($1, $2)', [`${futureYear}-03-28`, staffId]);
assert.equal(genMar28.created_count, 9);
const endQuarterTasks = await rows("select content from tasks where content like 'Đối chiếu sổ sách cuối Quý%'");
assert.equal(endQuarterTasks.length, 3);
assert.ok(endQuarterTasks.every((t) => t.content === `Đối chiếu sổ sách cuối Quý 1/${futureYear}`));

// 7. Verify Bulk Completion RPC (batch_complete_tasks) + BHXH Dossier Proof Enforcement + Audit Logs
const tNormal = await scalar(
  "insert into tasks(client_id, user_id, content, status, action_type) values($1, $2, 'Làm báo cáo tháng', 'received', 'ke_toan') returning id",
  [c1, staffId],
);
const tGpkdDossierNoProof = await scalar(
  "insert into tasks(client_id, user_id, content, status, action_type, dossier_code) values($1, $2, 'Thay đổi GPKD', 'in_progress', 'nop_ho_so', 'GPKD-2026-01') returning id",
  [c2, staffId],
);
const tBhxhReminderNoDossier = await scalar(
  "insert into tasks(client_id, user_id, content, status, action_type) values($1, $2, 'Nhắc đóng BHXH', 'received', 'bhxh') returning id",
  [c2, staffId],
);
const tBhxhDossierMissingProof = await scalar(
  "insert into tasks(client_id, user_id, content, status, action_type, dossier_code) values($1, $2, 'Báo tăng BHXH', 'in_progress', 'bhxh', 'BHXH-999') returning id",
  [c3, staffId],
);
const tBhxhDossierWithProof = await scalar(
  "insert into tasks(client_id, user_id, content, status, action_type, dossier_code, proof_file) values($1, $2, 'Báo giảm BHXH', 'in_progress', 'bhxh', 'BHXH-888', 'public/proof-888.png') returning id",
  [c3, staffId],
);

const bulkRes = await scalar('select batch_complete_tasks($1::uuid[], $2, $3, $4)', [
  [tNormal, tGpkdDossierNoProof, tBhxhReminderNoDossier, tBhxhDossierMissingProof, tBhxhDossierWithProof],
  staffId,
  'Kế toán A',
  ' Xong đợt cuối tháng ',
]);

assert.equal(bulkRes.completed_count, 4, 'Completes normal, non-BHXH dossier, BHXH non-dossier, and BHXH dossier WITH proof');
assert.equal(bulkRes.skipped_bhxh_count, 1, 'Skips BHXH dossier WITHOUT proof');

assert.equal(await scalar('select status from tasks where id = $1', [tBhxhDossierMissingProof]), 'in_progress');
assert.equal(await scalar('select status from tasks where id = $1', [tGpkdDossierNoProof]), 'completed');
assert.equal(await scalar('select status from tasks where id = $1', [tBhxhDossierWithProof]), 'completed');
assert.equal(await scalar('select resolution_note from tasks where id = $1', [tNormal]), 'Xong đợt cuối tháng');

const bulkLogsCount = await scalar(
  "select count(*)::int from task_update_logs where action = 'Hoàn thành đồng loạt'",
);
assert.equal(bulkLogsCount, 4, 'Every bulk-completed task has an audit log entry');

await db.close();
console.log('PASSED ALL CHECKS: VN number formatting, quarterly recurring schedules (start/mid/end of quarter, leap years, year rollover), multi-task x multi-company batch save, bulk task completion, BHXH dossier proof guard, and audit logs.');
