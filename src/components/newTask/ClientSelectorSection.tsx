import React from 'react';
import { Building2, Check, Plus } from 'lucide-react';
import ClientSelect from '../ClientSelect';
import { isInternalCompanyClient } from './newTaskConstants';

interface ClientSelectorSectionProps {
  filteredClients: any[];
  selectedClientId: string;
  internalClientId?: string;
  loadingClients: boolean;
  showQuickAddClient: boolean;
  newClientName: string;
  newClientTax: string;
  quickAddBusy?: boolean;
  onSelectClient: (clientId: string) => void;
  onToggleQuickAdd: () => void;
  onNewClientNameChange: (val: string) => void;
  onNewClientTaxChange: (val: string) => void;
  onQuickAddSubmit: (e: React.FormEvent) => void;
}

export const ClientSelectorSection: React.FC<ClientSelectorSectionProps> = ({
  filteredClients,
  selectedClientId,
  internalClientId,
  loadingClients,
  showQuickAddClient,
  newClientName,
  newClientTax,
  quickAddBusy = false,
  onSelectClient,
  onToggleQuickAdd,
  onNewClientNameChange,
  onNewClientTaxChange,
  onQuickAddSubmit,
}) => {
  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-2">
        <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
          <Building2 size={18} className="text-blue-600" />
          2. Thông tin Doanh nghiệp / Khách hàng
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {internalClientId && (
            <button
              type="button"
              onClick={() => onSelectClient(internalClientId)}
              className={`text-xs px-2.5 py-1 rounded-full border font-semibold flex items-center gap-1 transition ${
                selectedClientId === internalClientId
                  ? 'bg-amber-100 border-amber-400 text-amber-900'
                  : 'bg-amber-50/80 border-amber-200 text-amber-800 hover:bg-amber-100'
              }`}
              title="Chọn nhanh Công ty TNHH Dịch vụ Kế toán An An cho các việc BHXH, Thuế, Kế toán nội bộ"
            >
              {selectedClientId === internalClientId ? <Check size={13} /> : <Building2 size={13} />}
              {selectedClientId === internalClientId ? 'Đang chọn: Nội bộ An An' : 'Chọn nhanh: Nội bộ An An'}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleQuickAdd}
            className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1"
          >
            <Plus size={14} /> {showQuickAddClient ? 'Đóng thêm nhanh' : 'Thêm nhanh Cty mới'}
          </button>
        </div>
      </div>

      {/* Khung thêm nhanh Cty */}
      {showQuickAddClient && (
        <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3">
          <h4 className="font-bold text-blue-900 text-xs uppercase">Tạo nhanh khách hàng mới vào hệ thống</h4>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Tên doanh nghiệp đầy đủ..."
              value={newClientName}
              onChange={(e) => onNewClientNameChange(e.target.value)}
              className="flex-1 px-3 py-2 border border-blue-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="text"
              placeholder="Mã số thuế..."
              value={newClientTax}
              onChange={(e) => onNewClientTaxChange(e.target.value)}
              className="sm:w-1/3 px-3 py-2 border border-blue-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={quickAddBusy || !newClientName.trim() || !newClientTax.trim()}
              onClick={onQuickAddSubmit}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700 whitespace-nowrap disabled:opacity-50"
            >
              {quickAddBusy ? 'Đang lưu...' : 'Lưu nhanh'}
            </button>
          </div>
        </div>
      )}

      {/* Combobox tìm & chọn khách hàng */}
      {loadingClients ? (
        <div className="p-3 bg-gray-50 text-gray-600 border border-gray-200 rounded-lg text-sm">
          Đang tải danh sách khách hàng...
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="p-3 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-sm">
          Chưa có khách hàng nào thuộc mảng dịch vụ này theo phân công hiện tại.
        </div>
      ) : (
        <ClientSelect
          required
          aria-label="khách hàng"
          value={selectedClientId}
          onChange={(e) => onSelectClient(e.target.value)}
          className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 font-medium text-sm bg-white mt-1.5 first:mt-0"
        >
          <option value="">-- Chọn khách hàng ({filteredClients.length} công ty khả dụng) --</option>
          {filteredClients.map((c) => {
            const isInternal = isInternalCompanyClient(c);
            const displayLabel = isInternal && !String(c.name || '').includes('Nội bộ')
              ? `[Nội bộ] ${c.name} (MST: ${c.tax_code})`
              : `${c.name} (MST: ${c.tax_code})`;
            return (
              <option
                key={c.id}
                value={c.id}
                data-search={isInternal ? `${c.tax_code || ''} noi bo an an` : c.tax_code}
              >
                {displayLabel}
              </option>
            );
          })}
        </ClientSelect>
      )}
    </div>
  );
};
