import React, { useState } from 'react';
import { BarChart3, Eye, EyeOff, KeyRound, Lock, LogIn, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { usernameToAuthEmail } from '../lib/staffAuth';

interface LoginProps {
  blockedMessage?: string;
  onSuccess: () => Promise<void> | void;
}

export function LoginScreen({ blockedMessage, onSuccess }: LoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(blockedMessage || '');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = username.trim();
    if (!cleaned || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const email = usernameToAuthEmail(cleaned);
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        if (signInError.message.toLowerCase().includes('banned') || signInError.message.toLowerCase().includes('disabled')) {
          setError('Tài khoản đã bị khóa hoặc nhân sự đã nghỉ việc.');
        } else {
          setError('Tên đăng nhập hoặc mật khẩu không chính xác.');
        }
        return;
      }
      await onSuccess();
    } catch (cause: any) {
      setError(cause?.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-indigo-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-gray-200 p-7 sm:p-8">
        <div className="flex items-center justify-center gap-2 text-blue-600 mb-2">
          <BarChart3 size={28} />
          <h1 className="text-2xl font-bold tracking-tight">TaskFlow</h1>
        </div>
        <p className="text-center text-sm text-gray-500 mb-6">
          Đăng nhập bằng tài khoản nhân sự được cấp
        </p>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-sm font-medium text-gray-700 mb-1">
              Tên đăng nhập
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              autoFocus
              required
              placeholder="Ví dụ: minhtien"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">
              Mật khẩu
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Nhập mật khẩu"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 pr-10 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
          >
            <LogIn size={18} />
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <p className="mt-5 text-xs text-center text-gray-400 flex items-center justify-center gap-1.5">
          <ShieldCheck size={14} />
          Liên hệ Quản trị nhân sự nếu bạn chưa có hoặc quên mật khẩu.
        </p>
      </div>
    </div>
  );
}

interface ForcePasswordChangeProps {
  staffName: string;
  onCompleted: () => Promise<void> | void;
  onLogout: () => Promise<void> | void;
}

export function ForcePasswordChangeScreen({ staffName, onCompleted, onLogout }: ForcePasswordChangeProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 8) {
      setError('Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (!/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError('Mật khẩu mới phải bao gồm cả chữ cái và chữ số.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      const { error: rpcError } = await supabase.rpc('complete_first_password_change');
      if (rpcError) throw rpcError;
      await onCompleted();
    } catch (cause: any) {
      setError(cause?.message || 'Không thể cập nhật mật khẩu mới.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-blue-50 to-indigo-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-gray-200 p-7 sm:p-8">
        <div className="flex items-center justify-center gap-2 text-amber-600 mb-2">
          <KeyRound size={26} />
          <h1 className="text-xl font-bold text-gray-900">Đổi mật khẩu lần đầu</h1>
        </div>
        <p className="text-center text-sm text-gray-600 mb-6">
          Xin chào <strong>{staffName}</strong>, để bảo mật tài khoản, vui lòng đổi khỏi mật khẩu mặc định trước khi vào hệ thống.
        </p>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Mật khẩu mới (tối thiểu 8 ký tự, gồm chữ và số)
            </label>
            <input
              type="password"
              required
              autoFocus
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nhập lại mật khẩu mới
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
          >
            <Lock size={17} />
            {saving ? 'Đang lưu mật khẩu...' : 'Xác nhận đổi mật khẩu'}
          </button>

          <button
            type="button"
            onClick={() => void onLogout()}
            className="w-full text-center text-xs text-gray-500 hover:text-gray-700 pt-1"
          >
            Đăng xuất để đăng nhập tài khoản khác
          </button>
        </form>
      </div>
    </div>
  );
}
