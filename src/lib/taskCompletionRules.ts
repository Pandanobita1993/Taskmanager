/**
 * Quy tắc kiểm soát bằng chứng khi hoàn thành công việc / hồ sơ:
 * - Hồ sơ BHXH điện tử (có mã hồ sơ và thuộc nghiệp vụ BHXH) bắt buộc phải có hình chụp bằng chứng mới được Hoàn thành.
 * - Mọi công việc và hồ sơ khác cho phép hoàn thành trước (kể cả hoàn thành đồng loạt) và bổ sung ghi chú / bằng chứng sau.
 */
export function isBhxhDossierTask(task: any): boolean {
  if (!task) return false;
  return task.action_type === 'bhxh' && Boolean(task.dossier_code && String(task.dossier_code).trim());
}

export function hasTaskProof(task: any): boolean {
  if (!task) return false;
  return Boolean(
    (task.proof_file && String(task.proof_file).trim()) ||
    (task.proof_image && String(task.proof_image).trim()),
  );
}

export function requiresBhxhProofToComplete(task: any): boolean {
  return isBhxhDossierTask(task) && !hasTaskProof(task);
}
