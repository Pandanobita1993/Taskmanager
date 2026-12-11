import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import { Clock, BarChart3, Settings as SettingsIcon, Menu, Bell, Shield, Building2, CalendarClock, LogOut, Megaphone } from 'lucide-react';
import { supabase } from './lib/supabase';
import { cacheProfile, defaultProfile, PROFILE_CACHE_KEY, readCachedProfile } from './lib/profile';
import { getOffice } from './lib/offices';
import type { UserProfile } from './lib/profile';
import { CUSTOM_BG_SENTINEL, loadCustomBackground } from './lib/backgroundStorage';
import { EMPLOYMENT_STATUS_META, fetchMyStaffProfile, isHrOrSysAdmin } from './lib/staffAuth';
import { ForcePasswordChangeScreen, LoginScreen } from './pages/Login';
import { CompanyAnnouncementsPanel } from './components/CompanyAnnouncementsPanel';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const NewTask = lazy(() => import('./pages/NewTask'));
const Reports = lazy(() => import('./pages/Reports'));
const MyClients = lazy(() => import('./pages/MyClients'));
const Coordination = lazy(() => import('./pages/Coordination'));
const RecurringTasks = lazy(() => import('./pages/RecurringTasks'));
const TaxCenter = lazy(() => import('./pages/TaxCenter'));
const InsuranceLedger = lazy(() => import('./pages/InsuranceLedger'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const AdminPage = lazy(() => import('./pages/Admin'));
const MascotCompanion = lazy(() => import('./components/mascot/MascotCompanion').then(m => ({ default: m.MascotCompanion })));

const ANNOUNCEMENTS_RAIL_KEY = 'taskflow_announcements_rail_open';

function Layout({ profile, onLogout, children }: { profile: UserProfile; onLogout: () => Promise<void>; children: React.ReactNode }) {
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopRailOpen, setDesktopRailOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ANNOUNCEMENTS_RAIL_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [mobileAnnouncementsOpen, setMobileAnnouncementsOpen] = useState(false);
  const [announcementCount, setAnnouncementCount] = useState(0);
  const location = useLocation();

  const toggleDesktopRail = useCallback(() => {
    setDesktopRailOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(ANNOUNCEMENTS_RAIL_KEY, String(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (profile.background === CUSTOM_BG_SENTINEL) {
      void loadCustomBackground().then(bg => setCustomBgUrl(bg));
    } else {
      setCustomBgUrl('');
    }
  }, [profile.background]);

  useEffect(() => setMobileMenuOpen(false), [location.pathname]);

  const navLinkClass = (path: string) =>
    `flex items-center gap-2 px-3 py-2 rounded-md font-medium transition ${
      location.pathname === path
        ? 'bg-blue-50 text-blue-700'
        : 'text-gray-600 hover:bg-gray-50'
    }`;

  const resolvedBg = profile.background === CUSTOM_BG_SENTINEL ? customBgUrl : (profile.background || 'bg-gray-50');
  const isCustomBg = resolvedBg.startsWith('url(');
  const bgClass = isCustomBg ? 'bg-contain bg-no-repeat bg-center' : (resolvedBg || 'bg-gray-50');
  const bgStyle = isCustomBg ? { backgroundImage: resolvedBg, backgroundColor: '#f3f4f6' } : {};

  return (
    <div className={`flex h-screen font-sans transition-colors ${bgClass}`} style={bgStyle}>
      {mobileMenuOpen && <button aria-label="Đóng menu" className="fixed inset-0 z-40 bg-black/35 md:hidden" onClick={() => setMobileMenuOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-white/95 border-r border-gray-200/80 flex flex-col shadow-xl transition-transform md:static md:w-[170px] md:translate-x-0 ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-2 border-b border-gray-200/70">
          <h2 className="text-base font-bold text-blue-600 flex items-center gap-1 justify-center">
            <BarChart3 size={16} />
            TaskFlow
          </h2>
        </div>
        <nav className="flex-1 p-2 flex flex-col gap-1 text-[13px]">
          <Link to="/" className={navLinkClass('/')} onClick={() => setMobileMenuOpen(false)}>
            <Clock size={16} />
            Bảng điều khiển
          </Link>
          <Link to="/reports" className={navLinkClass('/reports')} onClick={() => setMobileMenuOpen(false)}>
            <BarChart3 size={16} />
            Xuất báo cáo
          </Link>
          <Link to="/recurring-tasks" className={navLinkClass('/recurring-tasks')} onClick={() => setMobileMenuOpen(false)}>
            <CalendarClock size={16} /> Công việc định kỳ
          </Link>
          <Link to="/coordination" className={navLinkClass('/coordination')} onClick={() => setMobileMenuOpen(false)}>
            <Bell size={16} />
            Công nợ & yêu cầu
          </Link>
          <Link to="/insurance" className={navLinkClass('/insurance')} onClick={() => setMobileMenuOpen(false)}>
            <Shield size={16} /> Theo dõi BHXH
          </Link>
          <Link to="/tax-followups" className={navLinkClass('/tax-followups')} onClick={() => setMobileMenuOpen(false)}>
            <Bell size={16} /> Kế toán thuế
          </Link>
          <Link to="/my-clients" className={navLinkClass('/my-clients')} onClick={() => setMobileMenuOpen(false)}>
            <Building2 size={16} />
            Khách hàng
          </Link>

          <div className="mt-auto flex flex-col gap-1 border-t border-gray-100 pt-2">
            {isHrOrSysAdmin(profile.systemRole) && (
              <Link to="/admin" className={navLinkClass('/admin')} onClick={() => setMobileMenuOpen(false)}>
                <Shield size={16} />
                Quản lý
              </Link>
            )}
            <Link to="/settings" className={navLinkClass('/settings')} onClick={() => setMobileMenuOpen(false)}>
              <SettingsIcon size={16} />
              Cài đặt
            </Link>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex items-center gap-2 px-3 py-2 rounded-md font-medium text-rose-600 hover:bg-rose-50 transition text-left"
            >
              <LogOut size={16} />
              Đăng xuất
            </button>
          </div>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 flex flex-col overflow-hidden bg-white/15">
        <header className="relative z-40 bg-white/90 border-b border-gray-200/70 py-2 px-4 flex items-center justify-between md:justify-end shadow-sm">
          <button type="button" aria-label="Mở menu" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)} className="md:hidden text-gray-600 p-2 -ml-2">
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-3">
            {profile.isSetupComplete && (
              <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-white border border-gray-200/80 rounded-md text-[11px] text-gray-600 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span className="font-medium text-gray-500">Lưu trữ:</span>
                <span className="font-medium text-blue-700 max-w-[150px] truncate" title={profile.storagePath || 'Downloads'}>
                  {profile.storagePath || 'Downloads'}
                </span>
              </div>
            )}
            <div className="text-right hidden sm:block">
              <p className="text-[13px] font-medium text-gray-800 leading-tight flex items-center justify-end gap-1.5">
                {profile.employmentStatus && profile.employmentStatus !== 'official' && (
                  <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${EMPLOYMENT_STATUS_META[profile.employmentStatus].badgeClass}`}>
                    {EMPLOYMENT_STATUS_META[profile.employmentStatus].label}
                  </span>
                )}
                {profile.fullName || 'Người dùng'}
              </p>
              <p className="text-[11px] text-gray-500 leading-tight">{profile.department} · {getOffice(profile.office)}</p>
            </div>
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold uppercase text-sm shadow-2xs">
              {profile.fullName ? profile.fullName.charAt(0) : 'U'}
            </div>
            <button
              type="button"
              onClick={() => setMobileAnnouncementsOpen(true)}
              aria-label="Mở thông báo nội bộ"
              title="Thông báo nội bộ"
              className="xl:hidden relative inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-700"
            >
              <Megaphone size={15} />
              <span className="hidden sm:inline">Thông báo</span>
              {announcementCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold leading-none">
                  {announcementCount}
                </span>
              )}
            </button>
          </div>
        </header>
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="flex-1 min-w-0 overflow-auto">
            {children}
          </div>
          <CompanyAnnouncementsPanel
            profile={profile}
            desktopOpen={desktopRailOpen}
            onToggleDesktop={toggleDesktopRail}
            mobileOpen={mobileAnnouncementsOpen}
            onCloseMobile={() => setMobileAnnouncementsOpen(false)}
            onCountChange={setAnnouncementCount}
          />
        </div>
      </main>
      <Suspense fallback={null}>
        <MascotCompanion profile={profile} rightPanelOpen={desktopRailOpen} />
      </Suspense>
    </div>
  );
}

function LegacyPaymentFollowups() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('tab', 'reminders');
  return <Navigate to={`/insurance?${params.toString()}`} replace />;
}

function App() {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'force_password_change' | 'authenticated'>('loading');
  const [profile, setProfile] = useState<UserProfile>(readCachedProfile);
  const [blockedMessage, setBlockedMessage] = useState('');
  const lastProfileSyncAt = useRef(0);

  const syncSessionProfile = useCallback(async (force = true) => {
    if (!force && Date.now() - lastProfileSyncAt.current < 300000) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        setAuthState('unauthenticated');
        return;
      }

      const staff = await fetchMyStaffProfile();
      if (!staff || !staff.is_active || staff.employment_status === 'resigned') {
        await supabase.auth.signOut();
        localStorage.removeItem(PROFILE_CACHE_KEY);
        setProfile(defaultProfile);
        setBlockedMessage('Tài khoản của bạn chưa được kích hoạt hoặc đã chuyển sang trạng thái Đã nghỉ.');
        setAuthState('unauthenticated');
        return;
      }

      const previous = readCachedProfile();
      const synced: UserProfile = {
        ...previous,
        id: staff.id,
        username: staff.username || undefined,
        fullName: staff.name,
        department: staff.department || 'Kế toán',
        office: getOffice(staff.office),
        additionalRoles: staff.roles || [],
        employmentStatus: staff.employment_status,
        systemRole: staff.system_role,
        mustChangePassword: staff.must_change_password,
        canManageAnnouncements: Boolean(staff.can_manage_announcements),
        isSetupComplete: true,
      };
      cacheProfile(synced);
      lastProfileSyncAt.current = Date.now();
      setProfile(synced);
      setBlockedMessage('');
      setAuthState(staff.must_change_password ? 'force_password_change' : 'authenticated');
    } catch (error) {
      console.error('Lỗi đồng bộ phiên đăng nhập:', error);
      setAuthState('unauthenticated');
    }
  }, []);

  useEffect(() => {
    void syncSessionProfile(true);
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        lastProfileSyncAt.current = 0;
        setProfile(defaultProfile);
        setAuthState('unauthenticated');
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        void syncSessionProfile(true);
      } else if (event === 'TOKEN_REFRESHED') {
        void syncSessionProfile(false);
      }
    });
    const syncLocal = () => setProfile(readCachedProfile());
    window.addEventListener('taskflow-profile-changed', syncLocal);
    return () => {
      listener.subscription.unsubscribe();
      window.removeEventListener('taskflow-profile-changed', syncLocal);
    };
  }, [syncSessionProfile]);

  const handleLogout = useCallback(async () => {
    await supabase.auth.signOut();
    localStorage.removeItem(PROFILE_CACHE_KEY);
    setBlockedMessage('');
    setProfile(defaultProfile);
    setAuthState('unauthenticated');
  }, []);

  if (authState === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-gray-500">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return <LoginScreen blockedMessage={blockedMessage} onSuccess={syncSessionProfile} />;
  }

  if (authState === 'force_password_change') {
    return (
      <ForcePasswordChangeScreen
        staffName={profile.fullName || profile.username || 'Nhân sự'}
        onCompleted={syncSessionProfile}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <Router>
      <Layout profile={profile} onLogout={handleLogout}>
        <Suspense fallback={<div className="p-10 text-center text-gray-500">Đang tải trang...</div>}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/new-task" element={<NewTask />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/admin" element={isHrOrSysAdmin(profile.systemRole) ? <AdminPage /> : <Navigate to="/" replace />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/my-clients" element={<MyClients />} />
            <Route path="/coordination" element={<Coordination />} />
            <Route path="/recurring-tasks" element={<RecurringTasks />} />
            <Route path="/payment-followups" element={<LegacyPaymentFollowups />} />
            <Route path="/insurance" element={<InsuranceLedger />} />
            <Route path="/tax-followups" element={<TaxCenter />} />
          </Routes>
        </Suspense>
      </Layout>
    </Router>
  );
}

export default App;
