import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Settings as SettingsIcon,
  Menu,
  Shield,
  Building2,
  CalendarClock,
  LogOut,
  Megaphone,
  LayoutDashboard,
  ReceiptText,
  Wallet,
  PanelLeftClose,
  PanelLeftOpen,
  UserCog,
} from 'lucide-react';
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

const ANNOUNCEMENTS_RAIL_KEY = 'taskflow_announcements_rail_v2_open';
const SIDEBAR_COLLAPSED_KEY = 'taskflow_sidebar_collapsed';

function Layout({ profile, onLogout, children }: { profile: UserProfile; onLogout: () => Promise<void>; children: React.ReactNode }) {
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Mặc định thu gọn bảng thông báo bên phải để nhường tối đa không gian làm việc
  const [desktopRailOpen, setDesktopRailOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ANNOUNCEMENTS_RAIL_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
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

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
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
    `flex items-center ${sidebarCollapsed ? 'md:justify-center md:px-2' : 'px-2.5'} gap-2.5 py-2 rounded-lg font-medium transition ${
      location.pathname === path
        ? 'bg-blue-600 text-white shadow-2xs'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  const resolvedBg = profile.background === CUSTOM_BG_SENTINEL ? customBgUrl : (profile.background || 'bg-slate-50');
  const isCustomBg = resolvedBg.startsWith('url(');
  const bgClass = isCustomBg ? 'bg-contain bg-no-repeat bg-center' : (resolvedBg || 'bg-slate-50');
  const bgStyle = isCustomBg ? { backgroundImage: resolvedBg, backgroundColor: '#f8fafc' } : {};

  const primaryNav = [
    { to: '/', label: 'Bảng điều khiển', icon: LayoutDashboard },
    { to: '/recurring-tasks', label: 'Việc định kỳ', icon: CalendarClock },
    { to: '/my-clients', label: 'Khách hàng', icon: Building2 },
  ];

  const domainNav = [
    { to: '/insurance', label: 'Theo dõi BHXH', icon: Shield },
    { to: '/tax-followups', label: 'Kế toán thuế', icon: ReceiptText },
    { to: '/coordination', label: 'Công nợ & duyệt', icon: Wallet },
    { to: '/reports', label: 'Xuất báo cáo', icon: BarChart3 },
  ];

  return (
    <div className={`flex h-screen font-sans transition-colors ${bgClass}`} style={bgStyle}>
      {mobileMenuOpen && <button aria-label="Đóng menu" className="fixed inset-0 z-40 bg-black/35 md:hidden" onClick={() => setMobileMenuOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-white/95 backdrop-blur-xs border-r border-slate-200/80 flex flex-col shadow-xl md:shadow-none transition-all duration-200 md:static ${
          sidebarCollapsed ? 'md:w-[58px]' : 'md:w-[178px]'
        } md:translate-x-0 ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className={`h-11 px-2.5 border-b border-slate-200/70 flex items-center ${sidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}>
          <Link
            to="/"
            className={`text-sm font-bold text-blue-600 flex items-center gap-1.5 truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}
          >
            <BarChart3 size={16} className="shrink-0" />
            <span>TaskFlow</span>
          </Link>
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            aria-label={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            className="hidden md:inline-flex p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="flex-1 p-2 flex flex-col gap-0.5 text-[13px] overflow-y-auto">
          {!sidebarCollapsed && <p className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hidden md:block">Công việc</p>}
          {primaryNav.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} title={label} className={navLinkClass(to)} onClick={() => setMobileMenuOpen(false)}>
              <Icon size={16} className="shrink-0" />
              <span className={sidebarCollapsed ? 'md:hidden' : 'truncate'}>{label}</span>
            </Link>
          ))}

          <div className="my-1.5 border-t border-slate-100" />
          {!sidebarCollapsed && <p className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 hidden md:block">Nghiệp vụ</p>}
          {domainNav.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} title={label} className={navLinkClass(to)} onClick={() => setMobileMenuOpen(false)}>
              <Icon size={16} className="shrink-0" />
              <span className={sidebarCollapsed ? 'md:hidden' : 'truncate'}>{label}</span>
            </Link>
          ))}

          <div className="mt-auto flex flex-col gap-0.5 border-t border-slate-100 pt-2">
            {isHrOrSysAdmin(profile.systemRole) && (
              <Link to="/admin" title="Quản lý" className={navLinkClass('/admin')} onClick={() => setMobileMenuOpen(false)}>
                <UserCog size={16} className="shrink-0" />
                <span className={sidebarCollapsed ? 'md:hidden' : 'truncate'}>Quản lý</span>
              </Link>
            )}
            <Link to="/settings" title="Cài đặt" className={navLinkClass('/settings')} onClick={() => setMobileMenuOpen(false)}>
              <SettingsIcon size={16} className="shrink-0" />
              <span className={sidebarCollapsed ? 'md:hidden' : 'truncate'}>Cài đặt</span>
            </Link>
            <button
              type="button"
              title="Đăng xuất"
              onClick={() => void onLogout()}
              className={`flex items-center ${sidebarCollapsed ? 'md:justify-center md:px-2' : 'px-2.5'} gap-2.5 py-2 rounded-lg font-medium text-rose-600 hover:bg-rose-50 transition text-left`}
            >
              <LogOut size={16} className="shrink-0" />
              <span className={sidebarCollapsed ? 'md:hidden' : 'truncate'}>Đăng xuất</span>
            </button>
          </div>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 flex flex-col overflow-hidden bg-white/20">
        <header className="relative z-40 h-11 bg-white/95 backdrop-blur-xs border-b border-slate-200/70 px-3 sm:px-4 flex items-center justify-between md:justify-end">
          <button type="button" aria-label="Mở menu" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)} className="md:hidden text-slate-600 p-1.5 -ml-1.5">
            <Menu size={19} />
          </button>
          <div className="flex items-center gap-2.5">
            {profile.isSetupComplete && (
              <div className="hidden lg:flex items-center gap-1.5 px-2 py-0.5 bg-slate-50 border border-slate-200/80 rounded-md text-[11px] text-slate-600">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span className="text-slate-500">Lưu:</span>
                <span className="font-medium text-blue-700 max-w-[130px] truncate" title={profile.storagePath || 'Downloads'}>
                  {profile.storagePath || 'Downloads'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1280) {
                  toggleDesktopRail();
                } else {
                  setMobileAnnouncementsOpen(true);
                }
              }}
              aria-label="Thông báo nội bộ"
              title="Bật / tắt bảng thông báo nội bộ"
              className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                desktopRailOpen
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Megaphone size={14} />
              <span className="hidden sm:inline">Thông báo</span>
              {announcementCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold leading-none tabular-nums">
                  {announcementCount}
                </span>
              )}
            </button>

            <div className="h-4 w-px bg-slate-200 hidden sm:block" />

            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-slate-800 leading-tight flex items-center justify-end gap-1.5">
                {profile.employmentStatus && profile.employmentStatus !== 'official' && (
                  <span className={`px-1.5 py-0.2 text-[10px] font-semibold rounded border ${EMPLOYMENT_STATUS_META[profile.employmentStatus].badgeClass}`}>
                    {EMPLOYMENT_STATUS_META[profile.employmentStatus].label}
                  </span>
                )}
                {profile.fullName || 'Người dùng'}
              </p>
              <p className="text-[10px] text-slate-500 leading-tight">{profile.department} · {getOffice(profile.office)}</p>
            </div>
            <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold uppercase text-xs">
              {profile.fullName ? profile.fullName.charAt(0) : 'U'}
            </div>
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
