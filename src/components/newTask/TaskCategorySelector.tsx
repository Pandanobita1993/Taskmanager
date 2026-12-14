import React from 'react';
import { Sparkles, UserCheck, Users, UserPlus } from 'lucide-react';

export type AssignmentMode = 'main' | 'support' | 'assign';

interface TaskCategorySelectorProps {
  assignmentMode: AssignmentMode;
  setAssignmentMode: (val: AssignmentMode) => void;
  targetUserId: string;
  setTargetUserId: (val: string) => void;
  users: any[];
  currentUserName?: string;
  onResetSelectedClient: () => void;
}

export const TaskCategorySelector: React.FC<TaskCategorySelectorProps> = ({
  assignmentMode,
  setAssignmentMode,
  targetUserId,
  setTargetUserId,
  users,
  currentUserName,
  onResetSelectedClient,
}) => {
  const otherUsers = users.filter((u) => u.name !== currentUserName);

  const handleModeChange = (mode: AssignmentMode) => {
    setAssignmentMode(mode);
    if (mode === 'main') {
      setTargetUserId('');
    }
    onResetSelectedClient();
  };

  return (
    <div className="bg-gray-50/80 p-4 rounded-xl border border-gray-200/80 space-y-3">
      <label className="block text-sm font-semibold text-gray-700">Hình thức tiếp nhận / giao việc:</label>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <label
          className={`flex items-center gap-2 cursor-pointer px-3.5 py-2.5 rounded-lg border text-sm font-medium transition ${
            assignmentMode === 'main'
              ? 'bg-white border-blue-500 text-blue-700 shadow-xs ring-1 ring-blue-400'
              : 'bg-white/80 border-gray-200 text-gray-600 hover:border-gray-300'
          }`}
        >
          <input
            type="radio"
            name="assignmentMode"
            value="main"
            checked={assignmentMode === 'main'}
            onChange={() => handleModeChange('main')}
            className="sr-only"
          />
          <UserCheck size={16} className={assignmentMode === 'main' ? 'text-blue-600' : 'text-gray-400'} />
          <span>Việc của tôi</span>
        </label>

        <label
          className={`flex items-center gap-2 cursor-pointer px-3.5 py-2.5 rounded-lg border text-sm font-medium transition ${
            assignmentMode === 'assign'
              ? 'bg-white border-emerald-500 text-emerald-700 shadow-xs ring-1 ring-emerald-400'
              : 'bg-white/80 border-gray-200 text-gray-600 hover:border-gray-300'
          }`}
        >
          <input
            type="radio"
            name="assignmentMode"
            value="assign"
            checked={assignmentMode === 'assign'}
            onChange={() => handleModeChange('assign')}
            className="sr-only"
          />
          <UserPlus size={16} className={assignmentMode === 'assign' ? 'text-emerald-600' : 'text-gray-400'} />
          <span>Giao cho đồng nghiệp</span>
        </label>

        <label
          className={`flex items-center gap-2 cursor-pointer px-3.5 py-2.5 rounded-lg border text-sm font-medium transition ${
            assignmentMode === 'support'
              ? 'bg-white border-purple-500 text-purple-700 shadow-xs ring-1 ring-purple-400'
              : 'bg-white/80 border-gray-200 text-gray-600 hover:border-gray-300'
          }`}
        >
          <input
            type="radio"
            name="assignmentMode"
            value="support"
            checked={assignmentMode === 'support'}
            onChange={() => handleModeChange('support')}
            className="sr-only"
          />
          <Users size={16} className={assignmentMode === 'support' ? 'text-purple-600' : 'text-gray-400'} />
          <span>Tôi hỗ trợ đồng nghiệp</span>
        </label>
      </div>

      {assignmentMode !== 'main' && (
        <div className="pt-3 border-t border-gray-200/70">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {assignmentMode === 'assign'
              ? 'Chọn nhân sự nhận việc *'
              : 'Chọn nhân sự bạn đang làm hỗ trợ *'}
          </label>
          <select
            required
            value={targetUserId}
            onChange={(e) => {
              setTargetUserId(e.target.value);
              onResetSelectedClient();
            }}
            className={`w-full px-3 py-2 border rounded-lg outline-none focus:ring-2 bg-white text-sm ${
              assignmentMode === 'assign'
                ? 'border-emerald-200 focus:ring-emerald-400'
                : 'border-purple-200 focus:ring-purple-400'
            }`}
          >
            <option value="">
              {assignmentMode === 'assign' ? '-- Chọn nhân viên nhận việc --' : '-- Chọn nhân viên được hỗ trợ --'}
            </option>
            {otherUsers.map((u) => (
              <option key={u.id} value={u.name}>
                {u.name} ({u.department})
              </option>
            ))}
          </select>
          {targetUserId && (
            <p
              className={`text-xs mt-1.5 flex items-center gap-1 ${
                assignmentMode === 'assign' ? 'text-emerald-700' : 'text-purple-700'
              }`}
            >
              <Sparkles size={13} />
              {assignmentMode === 'assign' ? (
                <>
                  Công việc sẽ được giao thẳng vào bảng việc của <strong>{targetUserId}</strong>.
                </>
              ) : (
                <>
                  Danh sách khách hàng bên dưới đang lọc theo các công ty do <strong>{targetUserId}</strong> phụ trách.
                </>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
