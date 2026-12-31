import { supabase } from './supabase';
import type { UserProfile } from './profile';
import { hasTaskProof, isBhxhDossierTask, requiresBhxhProofToComplete } from './taskCompletionRules';

export { hasTaskProof, isBhxhDossierTask, requiresBhxhProofToComplete };

export interface TaskUpdateLog {
  id: string;
  task_id: string;
  changed_by_id?: string | null;
  changed_by_name: string;
  action: string;
  changes: Record<string, { old: unknown; new: unknown }>;
  created_at: string;
}

export const TASK_FIELD_LABELS: Record<string, string> = {
  content: 'Nội dung công việc',
  contact_person: 'Người liên hệ',
  info_provided: 'Thông tin đã cung cấp',
  info_pending: 'Thông tin còn thiếu',
  notes: 'Ghi chú',
  dossier_code: 'Mã hồ sơ điện tử',
  dossier_progress: 'Tiến độ hồ sơ',
  is_urgent: 'Đánh dấu việc gấp',
  status: 'Trạng thái',
  resolution_note: 'Kết quả / lý do',
  completed_at: 'Thời điểm hoàn thành',
  proof_file: 'Ảnh bằng chứng',
  proof_image: 'Ảnh bằng chứng cũ',
};

export async function updateTaskWithLog(
  taskId: string,
  changes: Record<string, unknown>,
  profile: UserProfile | null,
  action: string,
) {
  const { data, error } = await supabase.rpc('update_task_with_log', {
    p_task_id: taskId,
    p_changes: changes,
    p_changed_by_id: profile?.id || null,
    p_changed_by_name: profile?.fullName || 'Hệ thống',
    p_action: action,
  });

  if (error) throw error;
  return data;
}

export interface BatchCompleteResult {
  completedCount: number;
  skippedBhxhCount: number;
  completedIds: string[];
}

/**
 * Hoàn thành đồng loạt danh sách công việc (1 công ty hoặc nhiều công ty).
 * - Không bắt buộc nhập ghi chú kết quả hay bằng chứng (cho phép bổ sung sau ở Lịch sử).
 * - Tự động giữ nguyên và bỏ qua các Hồ sơ BHXH chưa có ảnh bằng chứng.
 * - Tự động fallback sang update_task_with_log nếu DB chưa chạy migration batch_complete_tasks.
 */
export async function batchCompleteTasks(
  tasksToComplete: any[],
  profile: UserProfile | null,
  resolutionNote = '',
): Promise<BatchCompleteResult> {
  const eligible = tasksToComplete.filter((t) => !requiresBhxhProofToComplete(t));
  const skippedBhxhCount = tasksToComplete.length - eligible.length;

  if (eligible.length === 0) {
    return { completedCount: 0, skippedBhxhCount, completedIds: [] };
  }

  const eligibleIds = eligible.map((t) => String(t.id));
  const trimmedNote = resolutionNote.trim();

  const { data, error } = await supabase.rpc('batch_complete_tasks', {
    p_task_ids: eligibleIds,
    p_changed_by_id: profile?.id || null,
    p_changed_by_name: profile?.fullName || 'Hệ thống',
    p_resolution_note: trimmedNote,
  });

  if (!error && data) {
    const completedIds: string[] = Array.isArray(data.completed_ids) ? data.completed_ids : eligibleIds;
    return {
      completedCount: Number(data.completed_count ?? completedIds.length),
      skippedBhxhCount: skippedBhxhCount + Number(data.skipped_bhxh_count ?? 0),
      completedIds,
    };
  }

  // Fallback tương thích ngược nếu Supabase chưa chạy file supabase-ui-bulk-quarterly-migration.sql
  if (error && error.code === 'PGRST202') {
    const nowIso = new Date().toISOString();
    const chunkSize = 10;
    const completedIds: string[] = [];

    for (let i = 0; i < eligible.length; i += chunkSize) {
      const chunk = eligible.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (task) => {
          const payload: Record<string, unknown> = {
            status: 'completed',
            completed_at: nowIso,
          };
          if (trimmedNote) {
            payload.resolution_note = trimmedNote;
          }
          await updateTaskWithLog(task.id, payload, profile, 'Hoàn thành đồng loạt');
          completedIds.push(String(task.id));
        }),
      );
    }

    return {
      completedCount: completedIds.length,
      skippedBhxhCount,
      completedIds,
    };
  }

  throw error;
}

export async function fetchTaskUpdateLogs(taskId: string): Promise<TaskUpdateLog[]> {
  const { data, error } = await supabase
    .from('task_update_logs')
    .select('*')
    .eq('task_id', taskId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []) as TaskUpdateLog[];
}
