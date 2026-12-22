import React, { useState, useEffect } from 'react';
import { Users, FileSpreadsheet, Building2, HardDriveDownload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { ReportSettings, Client, UserFormData } from '../components/admin/adminTypes';
import { defaultReportSettings, defaultClientForm } from '../components/admin/adminTypes';
import { AdminOverviewTab } from '../components/admin/AdminOverviewTab';
import { AdminReportsTab } from '../components/admin/AdminReportsTab';
import { AdminClientsTab } from '../components/admin/AdminClientsTab';
import { AdminUsersTab } from '../components/admin/AdminUsersTab';
import { AdminBackupTab } from '../components/admin/AdminBackupTab';
import { DEFAULT_OFFICE, getOffice } from '../lib/offices';
import { dedupeInternalCompanyClients } from '../components/newTask/newTaskConstants';
import { readCachedProfile } from '../lib/profile';
import {
  callManageStaffAuth,
  fetchMyStaffProfile,
  generateDefaultUsername,
  isHrOrSysAdmin,
  type SystemRole,
} from '../lib/staffAuth';

const emptyUserForm: UserFormData = {
  id: '',
  name: '',
  username: '',
  birth_date: '',
  department: 'Kế toán',
  office: DEFAULT_OFFICE,
  roles: [],
  employment_status: 'probation',
  system_role: 'staff',
  status_note: '',
  has_auth: false,
  usernameManuallyEdited: false,
};

export default function AdminPage() {
  const [currentSystemRole, setCurrentSystemRole] = useState<SystemRole>(
    () => readCachedProfile().systemRole || 'staff'
  );
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'clients' | 'reports' | 'backup'>('users');
  const [loading, setLoading] = useState(false);

  // --- Data States ---
  const [reportSettings, setReportSettings] = useState<ReportSettings>(defaultReportSettings);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [userActionBusy, setUserActionBusy] = useState(false);
  const [credentialNotice, setCredentialNotice] = useState('');

  // Form add client
  const [showClientForm, setShowClientForm] = useState(false);
  const [clientForm, setClientForm] = useState<Client>(defaultClientForm);

  // Form add user
  const [showUserForm, setShowUserForm] = useState(false);
  const [userForm, setUserForm] = useState<UserFormData>(emptyUserForm);

  useEffect(() => {
    fetchMyStaffProfile()
      .then((staff) => {
        if (staff?.system_role) setCurrentSystemRole(staff.system_role);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const isAuthorized = isHrOrSysAdmin(currentSystemRole);

  useEffect(() => {
    if (authChecked && isAuthorized) fetchData();
  }, [authChecked, isAuthorized]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, clientsRes, reportRes, tasksRes, logsRes] = await Promise.all([
        supabase.from('app_users').select('*').order('name'),
        supabase.from('clients').select('*').is('archived_at', null).order('created_at', { ascending: false }),
        supabase.from('report_settings').select('*').limit(1),
        supabase.from('tasks')
          .select('id,type,client_id,user_id,content,status,is_urgent,task_category,action_type,dossier_code,created_at,completed_at,clients(name,contact_name,contact_phone)')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase.from('staff_audit_logs').select('*').order('created_at', { ascending: false }).limit(30),
      ]);
      
      if (usersRes.data) setUsers(usersRes.data);
      if (logsRes.data) setAuditLogs(logsRes.data);
      if (clientsRes.data) {
        // Parse người phụ trách Rà soát và Đầu tư được mã hóa trong services (VD: 'Rà soát:Tên người')
        const formattedClients = clientsRes.data.map((c: any) => {
          let review_person = c.review_person || '';
          let investment_person = c.investment_person || '';
          const cleanedServices: string[] = [];

          (c.services || []).forEach((s: string) => {
            if (s.startsWith('Rà soát:')) {
              review_person = s.replace('Rà soát:', '');
              cleanedServices.push('Rà soát');
            } else if (s.startsWith('Đầu tư:')) {
              investment_person = s.replace('Đầu tư:', '');
              cleanedServices.push('Đầu tư');
            } else {
              cleanedServices.push(s);
            }
          });

          return {
            ...c,
            services: Array.from(new Set(cleanedServices)),
            review_person,
            investment_person
          };
        });
        setClients(dedupeInternalCompanyClients(formattedClients));
      }
      if (reportRes.data && reportRes.data.length > 0) {
        setReportSettings(reportRes.data[0]);
      }
      if (tasksRes.data) setTasks(tasksRes.data);
    } catch (err) {
      console.error("Lỗi tải dữ liệu admin:", err);
    } finally {
      setLoading(false);
    }
  };

  const saveReportSettings = async () => {
    try {
      if (reportSettings.id) {
        await supabase.from('report_settings').update(reportSettings).eq('id', reportSettings.id);
      } else {
        const { data } = await supabase.from('report_settings').insert([reportSettings]).select();
        if (data && data[0]) setReportSettings(data[0]);
      }
      alert('Đã lưu cấu hình báo cáo!');
    } catch (err) {
      console.error(err);
      alert('Lỗi khi lưu báo cáo');
    }
  };

  const toggleUserSelection = (userId: string) => {
    setSelectedUsers(prev => 
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const exportManager = async () => {
    const { exportManagerExcel } = await import('../components/admin/adminExcelExport');
    await exportManagerExcel(selectedUsers, users, reportSettings);
  };

  const handleClientFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setClientForm(prev => ({ ...prev, [name]: value }));
  };

  const toggleClientService = (service: string) => {
    setClientForm(prev => {
      const exists = prev.services.includes(service);
      let newServices = exists ? prev.services.filter(s => s !== service) : [...prev.services, service];
      if (newServices.length === 0) newServices = [service]; // bắt buộc chọn ít nhất 1
      return { ...prev, services: newServices };
    });
  };

  const saveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientForm.name.trim() || !clientForm.tax_code.trim()) return;
    
    try {
      // Chuẩn hóa mảng services kèm theo người phụ trách tương ứng
      const finalServices: string[] = [];
      (clientForm.services || []).forEach(s => {
        if (s === 'Rà soát') {
          finalServices.push(clientForm.review_person ? `Rà soát:${clientForm.review_person}` : 'Rà soát');
        } else if (s === 'Đầu tư') {
          finalServices.push(clientForm.investment_person ? `Đầu tư:${clientForm.investment_person}` : 'Đầu tư');
        } else {
          finalServices.push(s);
        }
      });

      // Chỉ gửi các cột thực sự tồn tại trong cơ sở dữ liệu Supabase
      const clientPayload: any = {
        tax_code: clientForm.tax_code.trim(),
        name: clientForm.name.trim(),
        contact_name: clientForm.contact_name || null,
        contact_phone: clientForm.contact_phone || null,
        accounting_person: clientForm.accounting_person || null,
        insurance_person: clientForm.insurance_person || null,
        services: finalServices,
        intake_date: clientForm.intake_date ? clientForm.intake_date : null
      };

      if (clientForm.id) {
        // Edit
        const { error } = await supabase.from('clients').update(clientPayload).eq('id', clientForm.id);
        if (error) throw error;
      } else {
        // Add
        const { error } = await supabase.from('clients').insert([clientPayload]);
        if (error) throw error;
      }
      setShowClientForm(false);
      setClientForm(defaultClientForm);
      fetchData();
      alert("Đã lưu thông tin khách hàng thành công!");
    } catch (err: any) {
      console.error("Chi tiết lỗi lưu khách hàng:", err);
      alert('Lỗi lưu khách hàng: ' + (err?.message || err?.error_description || JSON.stringify(err)));
    }
  };

  const editClient = (c: Client) => {
    setClientForm(c);
    setShowClientForm(true);
  };

  const deleteClient = async (id: string) => {
    if (window.confirm("Lưu trữ khách hàng này? Lịch sử công việc vẫn được giữ nguyên.")) {
      const { error } = await supabase.from('clients').update({ archived_at: new Date().toISOString() }).eq('id', id);
      if (error) return alert(`Không thể lưu trữ khách hàng: ${error.message}`);
      fetchData();
    }
  };

  const toggleUserRole = (role: string) => {
    setUserForm(prev => ({
      ...prev,
      roles: prev.roles.includes(role) ? prev.roles.filter(r => r !== role) : [...prev.roles, role]
    }));
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userForm.name.trim() || userActionBusy) return;

    setUserActionBusy(true);
    setCredentialNotice('');
    try {
      if (userForm.id) {
        await callManageStaffAuth({
          action: 'update_staff',
          target_user_id: userForm.id,
          name: userForm.name.trim(),
          birth_date: userForm.birth_date || null,
          department: userForm.department,
          office: userForm.office,
          roles: userForm.roles,
          employment_status: userForm.employment_status,
          system_role: userForm.system_role,
          status_note: userForm.status_note,
        });
        setCredentialNotice(`Đã cập nhật hồ sơ nhân sự "${userForm.name.trim()}".`);
      } else {
        const res = await callManageStaffAuth<{ username: string; temporary_password: string }>({
          action: 'create_staff',
          name: userForm.name.trim(),
          username: userForm.username || generateDefaultUsername(userForm.name),
          birth_date: userForm.birth_date || null,
          department: userForm.department,
          office: userForm.office,
          roles: userForm.roles,
          employment_status: userForm.employment_status,
          system_role: userForm.system_role,
          status_note: userForm.status_note,
        });
        setCredentialNotice(
          `Đã tạo tài khoản "${res.username}" với mật khẩu mặc định "${res.temporary_password}". Nhân sự sẽ được yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên.`
        );
      }
      setShowUserForm(false);
      setUserForm(emptyUserForm);
      fetchData();
    } catch (err: any) {
      console.error(err);
      alert(err?.message || 'Lỗi lưu nhân sự');
    } finally {
      setUserActionBusy(false);
    }
  };

  const editUser = (u: any) => {
    setUserForm({
      id: u.id,
      name: u.name,
      username: u.username || generateDefaultUsername(u.name || ''),
      birth_date: u.birth_date || '',
      department: u.department || 'Kế toán',
      office: getOffice(u.office),
      roles: u.roles || [],
      employment_status: u.employment_status || (u.is_active === false ? 'resigned' : 'official'),
      system_role: u.system_role || 'staff',
      status_note: u.status_note || '',
      has_auth: Boolean(u.auth_user_id),
      usernameManuallyEdited: Boolean(u.username),
    });
    setShowUserForm(true);
  };

  const deleteUser = async (u: any) => {
    const note = window.prompt(
      `Chuyển "${u.name}" sang trạng thái Đã nghỉ và khóa tài khoản đăng nhập?\nNhập lý do / ghi chú (không bắt buộc):`,
      'Nghỉ việc'
    );
    if (note === null) return;
    setUserActionBusy(true);
    try {
      await callManageStaffAuth({
        action: 'update_staff',
        target_user_id: u.id,
        employment_status: 'resigned',
        status_note: note.trim() || 'Đã nghỉ việc',
      });
      setCredentialNotice(`Đã chuyển "${u.name}" sang trạng thái Đã nghỉ và khóa quyền đăng nhập.`);
      fetchData();
    } catch (err: any) {
      alert(err?.message || 'Không thể cập nhật trạng thái nhân sự');
    } finally {
      setUserActionBusy(false);
    }
  };

  const provisionAuthForUser = async (u: any) => {
    const suggested = u.username || generateDefaultUsername(u.name || '');
    const username = window.prompt(`Cấp tài khoản đăng nhập cho "${u.name}".\nTên đăng nhập:`, suggested);
    if (!username || !username.trim()) return;
    setUserActionBusy(true);
    setCredentialNotice('');
    try {
      const res = await callManageStaffAuth<{ username: string; temporary_password: string }>({
        action: 'provision_auth',
        target_user_id: u.id,
        username: username.trim(),
        birth_date: u.birth_date || null,
      });
      setCredentialNotice(
        `Đã cấp tài khoản cho "${u.name}": Tên đăng nhập "${res.username}" · Mật khẩu mặc định "${res.temporary_password}".`
      );
      fetchData();
    } catch (err: any) {
      alert(err?.message || 'Không thể cấp tài khoản đăng nhập');
    } finally {
      setUserActionBusy(false);
    }
  };

  const resetUserPassword = async (u: any) => {
    if (!window.confirm(`Đặt lại mật khẩu mặc định cho "${u.name}"? Nhân sự sẽ phải đổi mật khẩu mới khi đăng nhập lại.`)) return;
    setUserActionBusy(true);
    setCredentialNotice('');
    try {
      const res = await callManageStaffAuth<{ temporary_password: string }>({
        action: 'reset_password',
        target_user_id: u.id,
      });
      setCredentialNotice(`Đã đặt lại mật khẩu của "${u.name}" (@${u.username}): "${res.temporary_password}".`);
    } catch (err: any) {
      alert(err?.message || 'Không thể đặt lại mật khẩu');
    } finally {
      setUserActionBusy(false);
    }
  };

  if (!authChecked) {
    return <div className="p-10 text-center text-gray-500">Đang kiểm tra quyền quản trị...</div>;
  }

  if (!isAuthorized) {
    return (
      <div className="p-10 max-w-lg mx-auto text-center">
        <div className="bg-white rounded-xl border border-rose-200 p-6 shadow-sm">
          <h2 className="text-lg font-bold text-rose-700 mb-2">Không có quyền truy cập</h2>
          <p className="text-sm text-gray-600">
            Chỉ Quản trị nhân sự hoặc Quản trị bảo trì hệ thống mới được phép truy cập khu vực này.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Quản trị nhân sự & hệ thống</h1>
          <p className="text-gray-500 mt-1">Quản lý tài khoản nhân sự, trạng thái làm việc, khách hàng và thiết lập báo cáo</p>
        </div>
      </div>

      <div className="flex gap-4 border-b border-gray-200 mb-6">
        {[
          { id: 'overview', icon: <Building2 size={18} />, label: 'Tổng quan' },
          { id: 'users', icon: <Users size={18} />, label: 'Nhân sự' },
          { id: 'clients', icon: <Building2 size={18} />, label: 'Khách hàng' },
          { id: 'reports', icon: <FileSpreadsheet size={18} />, label: 'Thiết lập báo cáo' },
          { id: 'backup', icon: <HardDriveDownload size={18} />, label: 'Sao lưu dữ liệu' }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 px-4 py-3 font-medium transition-colors border-b-2 -mb-[1px] ${
              activeTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto">
        {loading && <div className="text-center py-10">Đang tải dữ liệu từ Supabase...</div>}
        
        {!loading && activeTab === 'overview' && (
          <AdminOverviewTab
            userCount={users.length}
            clientCount={clients.length}
          />
        )}

        {!loading && activeTab === 'reports' && (
          <AdminReportsTab
            reportSettings={reportSettings}
            setReportSettings={setReportSettings}
            onSaveReportSettings={saveReportSettings}
            users={users}
            selectedUsers={selectedUsers}
            toggleUserSelection={toggleUserSelection}
            onSelectAllUsers={setSelectedUsers}
            onClearUserSelection={() => setSelectedUsers([])}
            onExportManager={exportManager}
          />
        )}

        {!loading && activeTab === 'clients' && (
          <AdminClientsTab
            clients={clients}
            users={users}
            showClientForm={showClientForm}
            clientForm={clientForm}
            onOpenAddClient={() => { setClientForm(defaultClientForm); setShowClientForm(true); }}
            onCloseClientForm={() => setShowClientForm(false)}
            onSaveClient={saveClient}
            onClientFormChange={handleClientFormChange}
            onToggleClientService={toggleClientService}
            onEditClient={editClient}
            onDeleteClient={deleteClient}
          />
        )}

        {!loading && activeTab === 'users' && (
          <AdminUsersTab
            users={users}
            auditLogs={auditLogs}
            currentSystemRole={currentSystemRole}
            userActionBusy={userActionBusy}
            credentialNotice={credentialNotice}
            showUserForm={showUserForm}
            userForm={userForm}
            setUserForm={setUserForm}
            onOpenAddUser={() => { setUserForm(emptyUserForm); setShowUserForm(true); }}
            onCloseUserForm={() => setShowUserForm(false)}
            onSaveUser={saveUser}
            onToggleUserRole={toggleUserRole}
            onEditUser={editUser}
            onDeleteUser={deleteUser}
            onProvisionAuth={provisionAuthForUser}
            onResetPassword={resetUserPassword}
          />
        )}
        {!loading && activeTab === 'backup' && (
          <AdminBackupTab />
        )}
      </div>
    </div>
  );
}
