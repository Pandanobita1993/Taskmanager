import { useEffect, useState } from 'react';
import { FolderOpen, HardDrive, KeyRound, Save, Upload, UserRound } from 'lucide-react';
import { chooseReportsDirectory, getSavedDirectoryName } from '../lib/fileStorage';
import { cacheProfile, readCachedProfile } from '../lib/profile';
import type { UserProfile } from '../lib/profile';
import { supabase } from '../lib/supabase';
import { getOffice } from '../lib/offices';
import { CUSTOM_BG_SENTINEL, loadCustomBackground, saveCustomBackground } from '../lib/backgroundStorage';
import { EMPLOYMENT_STATUS_META, SYSTEM_ROLE_META } from '../lib/staffAuth';
import ClientFolderSettings from '../components/settings/ClientFolderSettings';

const BACKGROUNDS = [
  { id: 'bg-gray-50', label: 'Xám', className: 'bg-gray-50' },
  { id: 'bg-gradient-to-r from-cyan-100 to-blue-200', label: 'Xanh dịu', className: 'bg-gradient-to-r from-cyan-100 to-blue-200' },
  { id: 'url(https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1400&q=80)', label: 'Bãi biển', className: 'bg-cover bg-center' },
  { id: 'url(https://images.unsplash.com/photo-1518098268026-4e89f1a2cd8e?auto=format&fit=crop&w=1400&q=80)', label: 'Thiên nhiên', className: 'bg-cover bg-center' },
];

export default function Settings() {
  const [profile, setProfile] = useState<UserProfile>(readCachedProfile);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [uploadingBackground, setUploadingBackground] = useState(false);
  const [backgroundError, setBackgroundError] = useState('');
  const [customBackground, setCustomBackground] = useState(() => {
    const background = readCachedProfile().background || '';
    return background.startsWith('url(') && !BACKGROUNDS.some(item => item.id === background) ? background : '';
  });

  // Đổi mật khẩu cá nhân
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    const sync = () => setProfile(readCachedProfile());
    window.addEventListener('taskflow-profile-changed', sync);
    return () => window.removeEventListener('taskflow-profile-changed', sync);
  }, []);

  useEffect(() => {
    if (readCachedProfile().background === CUSTOM_BG_SENTINEL) {
      void loadCustomBackground().then(bg => { if (bg) setCustomBackground(bg); });
    }
    getSavedDirectoryName()
      .then(directory => {
        if (directory) setProfile(current => ({ ...current, storagePath: directory }));
      })
      .finally(() => setLoading(false));
  }, []);

  const chooseDirectory = async () => {
    try {
      const directory = await chooseReportsDirectory();
      setProfile((current) => ({ ...current, storagePath: directory }));
      setMessage(`Đã chọn thư mục ${directory}.`);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setMessage(error instanceof Error ? error.message : 'Không thể chọn thư mục');
    }
  };

  const uploadBackground = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBackgroundError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setBackgroundError('Vui lòng chọn ảnh JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setBackgroundError('Vui lòng chọn ảnh không quá 10 MB.');
      return;
    }
    setUploadingBackground(true);
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Không thể xử lý ảnh.');
      context.fillStyle = '#f3f4f6';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const background = `url(${canvas.toDataURL('image/jpeg', 0.82)})`;
      await saveCustomBackground(background);
      setCustomBackground(background);
      setProfile(current => ({ ...current, background: CUSTOM_BG_SENTINEL }));
      setMessage('Đã chọn ảnh. Nhấn Lưu thiết lập để áp dụng.');
    } catch {
      setBackgroundError('Không thể đọc ảnh này. Vui lòng chọn ảnh khác.');
    } finally {
      URL.revokeObjectURL(objectUrl);
      setUploadingBackground(false);
    }
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile.id || uploadingBackground) return;
    const updated = { ...readCachedProfile(), background: profile.background, storagePath: profile.storagePath };
    try {
      cacheProfile(updated);
      setProfile(updated);
      setMessage('Đã lưu thiết lập giao diện và thư mục trên thiết bị này.');
    } catch {
      setMessage('Không thể lưu thiết lập vì bộ nhớ trình duyệt đã đầy. Vui lòng chọn ảnh nhỏ hơn hoặc ảnh mẫu.');
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordMessage('');
    if (newPassword.length < 8) {
      setPasswordError('Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (!/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setPasswordError('Mật khẩu mới phải bao gồm cả chữ cái và chữ số.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setPasswordBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Đã cập nhật mật khẩu thành công.');
    } catch (cause: any) {
      setPasswordError(cause?.message || 'Không thể đổi mật khẩu.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const statusMeta = profile.employmentStatus ? EMPLOYMENT_STATUS_META[profile.employmentStatus] : null;
  const roleMeta = profile.systemRole ? SYSTEM_ROLE_META[profile.systemRole] : null;

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Thiết lập tài khoản cá nhân</h1>
        <p className="text-gray-500 mt-1">Thông tin nhân sự được đồng bộ từ tài khoản đăng nhập. Bạn có thể đổi mật khẩu và tùy chỉnh giao diện tại đây.</p>
      </div>

      <form onSubmit={save} className="bg-white/90 p-5 sm:p-8 rounded-xl shadow-sm border border-gray-100 space-y-8">
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2 mb-4">
            <h2 className="text-lg font-semibold text-blue-700 flex items-center gap-2"><UserRound size={19} /> Hồ sơ nhân sự</h2>
            <div className="flex flex-wrap items-center gap-2">
              {statusMeta && (
                <span className={`inline-flex items-center text-xs font-semibold border rounded-full px-3 py-1 ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
              )}
              {roleMeta && (
                <span className={`inline-flex items-center text-xs font-semibold border rounded-full px-3 py-1 ${roleMeta.badgeClass}`}>
                  {roleMeta.label}
                </span>
              )}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="text-sm font-medium text-gray-700">
              Họ và tên nhân viên
              <div className="mt-2 px-4 py-3 rounded-lg bg-gray-50 border font-semibold text-gray-900">{profile.fullName || '-'}</div>
            </div>
            <div className="text-sm font-medium text-gray-700">
              Tên đăng nhập
              <div className="mt-2 px-4 py-3 rounded-lg bg-gray-50 border font-mono text-gray-800">{profile.username || '-'}</div>
            </div>
            <div className="text-sm font-medium text-gray-700">
              Nghiệp vụ chính
              <div className="mt-2 px-4 py-3 rounded-lg bg-gray-50 border text-gray-700">{profile.department}</div>
            </div>
            <div className="text-sm font-medium text-gray-700">
              Văn phòng
              <div className="mt-2 px-4 py-3 rounded-lg bg-blue-50 border border-blue-100 text-blue-800">{getOffice(profile.office)}</div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-blue-700 border-b pb-2 mb-4">Nghiệp vụ kiêm nhiệm</h2>
          <div className="flex flex-wrap gap-2">
            {profile.additionalRoles.length ? profile.additionalRoles.map((role) => <span key={role} className="px-3 py-1 bg-blue-50 text-blue-700 border border-blue-100 rounded-full text-sm">{role}</span>) : <span className="text-sm text-gray-400 italic">Không có</span>}
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-blue-700 border-b pb-2 mb-4 flex items-center gap-2"><HardDrive size={19} /> Thư mục báo cáo</h2>
          <div className="rounded-xl bg-blue-50 border border-blue-100 p-4">
            <p className="text-sm text-gray-700 mb-3">
              Thư mục gốc chung — khi chọn, hệ thống tự tạo sẵn thư mục con <strong>Báo cáo công việc</strong> để lưu báo cáo công việc. Khách hàng chưa gán thư mục riêng (mục bên dưới) cũng sẽ tự tạo thư mục con trong đây. Nếu chưa chọn, file sẽ tải về Downloads.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
              <div className="flex-1 bg-white border rounded-lg px-4 py-2.5 text-sm font-medium text-gray-700">{profile.storagePath || 'Chưa chọn thư mục'}</div>
              <button type="button" onClick={chooseDirectory} className="px-4 py-2.5 bg-white border rounded-lg hover:bg-gray-50 inline-flex items-center justify-center gap-2 text-sm font-semibold"><FolderOpen size={17} className="text-amber-600" /> Chọn thư mục</button>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-blue-700 border-b pb-2 mb-4">Giao diện</h2>
          <p className="text-sm text-gray-500 mb-4">Chọn màu nền, một trong 2 ảnh mẫu hoặc ảnh từ thiết bị của bạn.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {BACKGROUNDS.map((background) => (
              <label key={background.id} className="cursor-pointer">
                <div className={`h-20 rounded-lg border-2 ${profile.background === background.id ? 'border-blue-600 ring-2 ring-blue-100' : 'border-gray-200'} ${background.className}`} style={background.id.startsWith('url(') ? { backgroundImage: background.id } : undefined} />
                <span className="mt-2 flex items-center gap-2 text-sm"><input type="radio" name="background" checked={profile.background === background.id} onChange={() => setProfile((current) => ({ ...current, background: background.id }))} /> {background.label}</span>
              </label>
            ))}
            <div className="space-y-2">
              <label htmlFor="custom-background-upload" className={`h-20 rounded-lg border-2 border-dashed flex items-center justify-center gap-2 cursor-pointer bg-cover bg-center ${customBackground && (profile.background === customBackground || profile.background === CUSTOM_BG_SENTINEL) ? 'border-blue-600 ring-2 ring-blue-100' : 'border-gray-300 bg-gray-50 hover:border-blue-400'}`}
                style={customBackground ? { backgroundImage: customBackground } : undefined}>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/90 px-2 py-1 text-sm font-medium text-gray-700"><Upload size={16} /> {uploadingBackground ? 'Đang xử lý...' : 'Tải ảnh lên'}</span>
              </label>
              <input id="custom-background-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadBackground} disabled={loading || uploadingBackground} className="sr-only" />
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="radio" name="background" checked={!!customBackground && (profile.background === customBackground || profile.background === CUSTOM_BG_SENTINEL)} disabled={!customBackground || uploadingBackground}
                  onChange={() => setProfile(current => ({ ...current, background: CUSTOM_BG_SENTINEL }))} /> Ảnh tùy chọn
              </label>
            </div>
          </div>
          <p className="text-xs text-gray-500 mt-3">Ảnh JPG, PNG hoặc WebP, tối đa 10 MB. Ảnh tùy chọn được lưu trên thiết bị này.</p>
          {backgroundError && <p role="alert" className="text-sm text-red-700 mt-2">{backgroundError}</p>}
        </section>

        {message && <p role="status" className="text-sm bg-blue-50 text-blue-800 border border-blue-200 rounded-lg p-3">{message}</p>}

        <div className="flex justify-end border-t pt-5">
          <button type="submit" disabled={loading || uploadingBackground || !profile.id} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 py-2.5 rounded-lg inline-flex items-center gap-2 font-semibold"><Save size={18} /> Lưu thiết lập</button>
        </div>
      </form>

      <div className="bg-white/90 p-5 sm:p-8 rounded-xl shadow-sm border border-gray-100">
        <ClientFolderSettings />
      </div>

      <form onSubmit={handleChangePassword} className="bg-white/90 p-5 sm:p-8 rounded-xl shadow-sm border border-gray-100 space-y-4">
        <h2 className="text-lg font-semibold text-blue-700 border-b pb-2 flex items-center gap-2">
          <KeyRound size={19} /> Đổi mật khẩu đăng nhập
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Mật khẩu mới (≥ 8 ký tự, gồm chữ và số)</label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2 border rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Xác nhận mật khẩu mới</label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3.5 py-2 border rounded-lg text-sm"
            />
          </div>
        </div>
        {passwordError && <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">{passwordError}</p>}
        {passwordMessage && <p role="status" className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">{passwordMessage}</p>}
        <div className="flex justify-end">
          <button type="submit" disabled={passwordBusy} className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white px-5 py-2 rounded-lg text-sm font-semibold">
            {passwordBusy ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
          </button>
        </div>
      </form>
    </div>
  );
}
