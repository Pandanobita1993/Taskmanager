import React, { useState } from 'react';
import { FileText, Sparkles, Calculator, Calendar, ChevronDown, ChevronRight } from 'lucide-react';
import { WorkNoteEditor } from '../WorkNote';
import { localDateKey } from '../../lib/date';
import type { BusinessDomain } from './newTaskConstants';
import {
  QUICK_ACCOUNTING_TASKS,
  QUICK_BHXH_TASKS,
  QUICK_SETUP_TASKS,
  QUICK_RA_SOAT_TASKS,
  QUICK_DAU_TU_TASKS,
  QUICK_AGENCIES
} from './newTaskConstants';

interface TaskDetailsFormProps {
  businessDomain: BusinessDomain;
  isUrgent: boolean;
  setIsUrgent: (val: boolean) => void;
  dueDate: string;
  setDueDate: (val: string) => void;
  selectedTaskCategory: string;
  setSelectedTaskCategory: (val: string) => void;
  inputWhat: string;
  setInputWhat: React.Dispatch<React.SetStateAction<string>>;
  inputPeriod: string;
  setInputPeriod: (val: string) => void;
  content: string;
  setContent: React.Dispatch<React.SetStateAction<string>>;
  dossierCode: string;
  setDossierCode: (val: string) => void;
  authorityAgency: string;
  setAuthorityAgency: (val: string) => void;
  paperDossier: string;
  setPaperDossier: (val: string) => void;
  contactPerson: string;
  setContactPerson: (val: string) => void;
  infoProvided: string;
  setInfoProvided: (val: string) => void;
  infoPending: string;
  setInfoPending: (val: string) => void;
  notes: string;
  setNotes: (val: string) => void;
  onNoteBusyChange?: (busy: boolean) => void;
}

export const TaskDetailsForm: React.FC<TaskDetailsFormProps> = ({
  businessDomain,
  isUrgent,
  setIsUrgent,
  dueDate,
  setDueDate,
  selectedTaskCategory,
  setSelectedTaskCategory,
  inputWhat,
  setInputWhat,
  inputPeriod,
  setInputPeriod,
  content,
  setContent,
  dossierCode,
  setDossierCode,
  authorityAgency,
  setAuthorityAgency,
  paperDossier,
  setPaperDossier,
  contactPerson,
  setContactPerson,
  infoProvided,
  setInfoProvided,
  infoPending,
  setInfoPending,
  notes,
  setNotes,
  onNoteBusyChange
}) => {
  const handleSelectQuickTask = (taskText: string) => {
    if (!content) {
      setContent(taskText);
    } else if (!content.includes(taskText)) {
      setContent(prev => `${prev}\n• ${taskText}`);
    }
  };

  const hasExtraDetails = Boolean(
    paperDossier.trim() ||
    contactPerson.trim() ||
    infoProvided.trim() ||
    infoPending.trim() ||
    notes.trim()
  );
  const [showExtraDetails, setShowExtraDetails] = useState(hasExtraDetails);

  const [datePresets] = useState(() => {
    const now = new Date();
    const yr = now.getFullYear();
    const today = localDateKey(now);
    const tomorrowDate = new Date(now);
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrow = localDateKey(tomorrowDate);
    const day = now.getDay();
    const diffToFriday = day <= 5 ? 5 - day : 7 - day + 5;
    const fridayDate = new Date(now);
    fridayDate.setDate(fridayDate.getDate() + diffToFriday);
    const friday = localDateKey(fridayDate);
    return { currentYear: yr, today, tomorrow, friday };
  });

  const { currentYear, today: todayKey, tomorrow: tomorrowKey, friday: fridayKey } = datePresets;
  const quickPeriods = [
    `Hết tháng 1/${currentYear}`,
    `Hết tháng 2/${currentYear}`,
    `Hết tháng 3/${currentYear}`,
    `Hết Quý 1/${currentYear}`,
    `Hết Quý 2/${currentYear}`,
    `Đến hết năm ${currentYear - 1}`,
  ];

  const currentQuickTasks = (
    businessDomain === 'ke_toan' 
      ? ['Nhập liệu chứng từ hóa đơn', ...QUICK_ACCOUNTING_TASKS]
      : (businessDomain === 'bhxh' 
          ? QUICK_BHXH_TASKS 
          : (businessDomain === 'setup' 
              ? QUICK_SETUP_TASKS 
              : (businessDomain === 'ra_soat' ? ['Nhập liệu rà soát sổ sách', ...QUICK_RA_SOAT_TASKS] : QUICK_DAU_TU_TASKS)))
  );

  return (
    <div className="space-y-4 pt-2">
      <div className="border-b pb-2 flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
          <FileText size={18} className="text-blue-600" />
          3. Chi tiết công việc
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 text-xs">
            <Calendar size={14} className="text-gray-500" />
            <span className="text-gray-600 font-medium hidden sm:inline">Hạn:</span>
            <button
              type="button"
              onClick={() => setDueDate(todayKey)}
              className={`px-1.5 py-0.5 rounded ${dueDate === todayKey ? 'bg-blue-600 text-white font-semibold' : 'text-gray-600 hover:bg-gray-200'}`}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => setDueDate(tomorrowKey)}
              className={`px-1.5 py-0.5 rounded ${dueDate === tomorrowKey ? 'bg-blue-600 text-white font-semibold' : 'text-gray-600 hover:bg-gray-200'}`}
            >
              Ngày mai
            </button>
            <button
              type="button"
              onClick={() => setDueDate(fridayKey)}
              className={`px-1.5 py-0.5 rounded ${dueDate === fridayKey ? 'bg-blue-600 text-white font-semibold' : 'text-gray-600 hover:bg-gray-200'}`}
            >
              Cuối tuần
            </button>
            <input
              type="date"
              aria-label="Hạn hoàn thành"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              className="bg-transparent text-xs text-gray-700 outline-none border-l border-gray-200 pl-1.5"
            />
            {dueDate && (
              <button
                type="button"
                onClick={() => setDueDate('')}
                className="text-gray-400 hover:text-gray-700 px-1"
                title="Xóa hạn"
              >
                ×
              </button>
            )}
          </div>
          <label className="flex items-center gap-2 cursor-pointer bg-red-50 text-red-700 px-3 py-1 rounded-lg border border-red-200 text-xs font-bold hover:bg-red-100 transition">
            <input 
              type="checkbox" 
              checked={isUrgent}
              onChange={e => setIsUrgent(e.target.checked)}
              className="w-4 h-4 text-red-600 rounded" 
            />
            <span>Đánh dấu việc GẤP!</span>
          </label>
        </div>
      </div>

      {/* Lựa chọn loại công việc (Đặc biệt cho Kế toán & Rà soát: có lựa chọn Nhập liệu) */}
      {(businessDomain === 'ke_toan' || businessDomain === 'ra_soat') && (
        <div className="flex gap-2 p-1.5 bg-gray-100 rounded-xl max-w-md">
          <button
            type="button"
            onClick={() => setSelectedTaskCategory('')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition ${
              selectedTaskCategory !== 'nhap_lieu'
                ? 'bg-white text-gray-800 shadow-xs'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            Công việc thông thường
          </button>
          <button
            type="button"
            onClick={() => setSelectedTaskCategory('nhap_lieu')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              selectedTaskCategory === 'nhap_lieu'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>⚡ Nhập liệu</span>
          </button>
        </div>
      )}

      {/* Giao diện khi chọn Nhập liệu (Kế toán & Rà soát) */}
      {(businessDomain === 'ke_toan' || businessDomain === 'ra_soat') && selectedTaskCategory === 'nhap_lieu' ? (
        <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-4 animate-in fade-in">
          <div className="font-semibold text-sm text-blue-900 flex items-center gap-2">
            <Calculator size={16} className="text-blue-600" />
            Chi tiết công việc Nhập liệu:
          </div>

          {/* Nhập gì */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-700">
              1. Nhập gì? (chọn nhanh hoặc nhập cụ thể) *
            </label>
            <div className="flex flex-wrap gap-1.5">
              {['Hóa đơn mua vào', 'Hóa đơn bán ra', 'Sổ phụ ngân hàng', 'Bảng lương', 'Toàn bộ chứng từ phát sinh'].map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    if (!inputWhat) {
                      setInputWhat(tag);
                    } else if (!inputWhat.includes(tag)) {
                      setInputWhat(prev => `${prev}, ${tag}`);
                    }
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-md text-xs font-medium transition"
                >
                  + {tag}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              placeholder="VD: Hóa đơn mua vào, Sổ phụ ngân hàng Vietcombank..."
              value={inputWhat}
              onChange={e => setInputWhat(e.target.value)}
              className="w-full px-3 py-2 border border-blue-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Nhập đến đâu */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-700">
              2. Nhập đến đâu? (Kỳ / mốc thời gian hoàn thành) *
            </label>
            <div className="flex flex-wrap gap-1.5">
              {quickPeriods.map(period => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setInputPeriod(period)}
                  className="px-2.5 py-1 bg-white hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-md text-xs font-medium transition"
                >
                  {period}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              placeholder="VD: Hết tháng 2/2026, Quý 1/2026, Đến ngày 15/04..."
              value={inputPeriod}
              onChange={e => setInputPeriod(e.target.value)}
              className="w-full px-3 py-2 border border-blue-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      ) : (
        <>
          {/* Gợi ý công việc nhanh theo Nghiệp vụ đang chọn */}
          <div className="bg-gray-50/70 p-3 rounded-xl border border-gray-200/70 space-y-2">
            <div className="text-xs font-semibold text-gray-600 flex items-center gap-1">
              <Sparkles size={14} className="text-amber-500" />
              Gợi ý công việc thực tế phổ biến (Nhấn để chèn nhanh):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {currentQuickTasks.map(taskText => (
                <button
                  key={taskText}
                  type="button"
                  onClick={() => {
                    if (taskText.includes('Nhập liệu')) {
                      setSelectedTaskCategory('nhap_lieu');
                    } else {
                      handleSelectQuickTask(taskText);
                    }
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-blue-50 hover:text-blue-700 border border-gray-200 rounded-md text-xs font-medium text-gray-700 transition"
                >
                  + {taskText}
                </button>
              ))}
            </div>
          </div>

          {/* Nội dung công việc chính */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              Nội dung công việc thực tế *
            </label>
            <textarea 
              required 
              value={content} 
              onChange={e => setContent(e.target.value)} 
              rows={3} 
              placeholder="Ghi rõ nội dung việc tiếp nhận, yêu cầu của khách hàng..."
              className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
          </div>
        </>
      )}

      {/* Các trường chuyên biệt bắt buộc theo mảng: Mã hồ sơ & Cơ quan sở tại */}
      {(businessDomain === 'bhxh' || businessDomain === 'setup' || businessDomain === 'dau_tu') && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Mã hồ sơ điện tử {businessDomain === 'bhxh' ? '(BHXH)' : (businessDomain === 'dau_tu' ? '(Dự án đầu tư / IRC)' : '(GPKD / Thuế)')}
            </label>
            <input 
              type="text" 
              value={dossierCode}
              onChange={e => setDossierCode(e.target.value)}
              placeholder={`VD: 12345/${currentYear}/07101 (để tra cứu kết quả)`} 
              className="w-full px-3 py-2 border border-blue-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-400 text-sm font-mono bg-blue-50/20" 
            />
          </div>

          {(businessDomain === 'setup' || businessDomain === 'dau_tu') && (
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Cơ quan sở tại xử lý
              </label>
              <input 
                type="text"
                list="quick-agencies-list"
                value={authorityAgency}
                onChange={e => setAuthorityAgency(e.target.value)}
                placeholder="Gõ hoặc chọn cơ quan xử lý..." 
                className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-400 text-sm" 
              />
              <datalist id="quick-agencies-list">
                {QUICK_AGENCIES.map(a => <option key={a} value={a} />)}
              </datalist>
            </div>
          )}
        </div>
      )}

      {/* Nhóm thông tin bàn giao & ghi chú thêm (thu gọn mặc định để form gọn nhẹ) */}
      <div className="border border-gray-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowExtraDetails(prev => !prev)}
          className="w-full px-4 py-2.5 bg-gray-50 hover:bg-gray-100/80 flex items-center justify-between text-xs font-semibold text-gray-700 transition"
        >
          <span className="flex items-center gap-1.5">
            {showExtraDetails ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            Thông tin bàn giao & ghi chú thêm (tùy chọn)
            {hasExtraDetails && (
              <span className="ml-1 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px]">
                Đã nhập
              </span>
            )}
          </span>
          <span className="text-gray-400 font-normal">
            {showExtraDetails ? 'Thu gọn' : 'Mở rộng'}
          </span>
        </button>

        {showExtraDetails && (
          <div className="p-4 space-y-4 bg-white border-t border-gray-100">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Chứng từ bản giấy bàn giao (nếu có)
                </label>
                <input 
                  type="text" 
                  value={paperDossier}
                  onChange={e => setPaperDossier(e.target.value)}
                  placeholder="VD: Nhận 1 bộ tờ khai có đóng dấu, Sổ phụ giấy..." 
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-400 text-sm" 
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Người liên hệ giao việc
                </label>
                <input 
                  type="text" 
                  value={contactPerson}
                  onChange={e => setContactPerson(e.target.value)}
                  placeholder="Để trống mặc định theo người liên hệ bên công ty" 
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-400 text-sm" 
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Thông tin đã được khách cung cấp</label>
                <textarea 
                  value={infoProvided} 
                  onChange={e => setInfoProvided(e.target.value)} 
                  rows={2} 
                  placeholder="VD: Đã nhận CCCD, Hóa đơn mua vào quý 1..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-400 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Thông tin / chứng từ chờ bổ sung thêm</label>
                <textarea 
                  value={infoPending} 
                  onChange={e => setInfoPending(e.target.value)} 
                  rows={2} 
                  placeholder="VD: Đang chờ khách gửi sao kê tháng 3..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-400 text-sm"
                />
              </div>
            </div>

            <WorkNoteEditor label="Ghi chú lưu ý thêm" value={notes} onChange={setNotes} onBusyChange={onNoteBusyChange} />
          </div>
        )}
      </div>
    </div>
  );
};
