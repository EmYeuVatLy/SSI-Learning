import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SlidersHorizontal,
  User as UserIcon,
  Users,
} from 'lucide-react';
import {
  AdminNavKey,
  AppNotification,
  LearnerNavKey,
  LmsStoreState,
  UserProfile,
  WorkspaceSpace,
} from '../../types/lms';
import { SsiLogoMark } from '../common/BrandArtwork';
import { buildAdminPath, buildLearnerPath } from '../../utils/router';

interface AppShellProps {
  state: LmsStoreState;
  actor: UserProfile;
  space: WorkspaceSpace;
  learnerNav: LearnerNavKey;
  adminNav: AdminNavKey;
  breadcrumbs: string[];
  onSelectLearnerNav: (nav: LearnerNavKey) => void;
  onSelectAdminNav: (nav: AdminNavKey) => void;
  onSelectBreadcrumb: (index: number) => void;
  onOpenCourse: (courseId: string) => void;
  onMarkNotificationRead: (notiId: string) => void;
  onMarkAllRead: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const LEARNER_MENU: Array<{
  key: LearnerNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'courses', label: 'Khóa học & thực tập', icon: BookOpen },
  { key: 'attendance', label: 'Chấm công', icon: Clock },
  { key: 'calendar', label: 'Lịch học', icon: CalendarDays },
  { key: 'results', label: 'Kết quả học tập', icon: Award },
  { key: 'support', label: 'Hỗ trợ', icon: LifeBuoy },
];

const ADMIN_MENU: Array<{
  key: AdminNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'dashboard', label: 'Tổng quan quản trị', icon: LayoutDashboard },
  { key: 'courses', label: 'Khóa học & đợt', icon: BookOpen },
  { key: 'people', label: 'Nhân sự & ghi danh', icon: Users },
  { key: 'calendar', label: 'Lịch học & hoạt động', icon: CalendarDays },
  { key: 'attendance', label: 'Bảng công & xác nhận', icon: Clock },
  { key: 'approvals', label: 'Nhật ký/KPI chờ duyệt', icon: ClipboardCheck },
  { key: 'program', label: 'Chương trình', icon: SlidersHorizontal },
  { key: 'reports', label: 'Báo cáo', icon: FileSpreadsheet },
  { key: 'settings', label: 'Cấu hình & Audit', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  state,
  actor,
  space,
  learnerNav,
  adminNav,
  breadcrumbs,
  onSelectLearnerNav,
  onSelectAdminNav,
  onSelectBreadcrumb,
  onOpenCourse,
  onMarkNotificationRead,
  onMarkAllRead,
  onOpenProfile,
  onLogout,
  children,
}) => {
  const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>localStorage.getItem('ssi-sidebar-collapsed')==='true');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  const bellRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (bellRef.current && !bellRef.current.contains(target)) setBellOpen(false);
      if (avatarRef.current && !avatarRef.current.contains(target)) setAvatarOpen(false);
      if (searchRef.current && !searchRef.current.contains(target)) setSearchFocused(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const visibleAdminMenu = useMemo(() => {
    if (actor.role === 'manager') {
      return ADMIN_MENU.filter((m) => m.key === 'dashboard' || m.key === 'reports');
    }
    if (actor.role === 'mentor') {
      return ADMIN_MENU.filter((m) => m.key !== 'program' && m.key !== 'settings');
    }
    return ADMIN_MENU;
  }, [actor.role]);

  const spaceNotifications = useMemo(
    () => state.notifications.filter((n) => n.targetSpace === space),
    [state.notifications, space]
  );
  const unreadCount = useMemo(
    () => spaceNotifications.filter((n) => !n.read).length,
    [spaceNotifications]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const items: Array<{ id: string; category: string; label: string; sub: string; action: () => void }> = [];

    for (const c of state.courses) {
      if (space === 'learner' && !c.enrolledUserIds.includes(actor.id)) continue;
      if (c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)) {
        items.push({
          id: `sr-c-${c.id}`,
          category: 'Khóa học',
          label: c.name,
          sub: `${c.code} · ${c.cohortName}`,
          action: () => {
            if (space === 'learner') {
              onOpenCourse(c.id);
            } else if (actor.role !== 'manager') {
              onSelectAdminNav('courses');
            }
          },
        });
      }
    }

    if (space === 'admin' && actor.role !== 'manager') {
      for (const u of state.users) {
        if (u.role !== 'learner') continue;
        if (actor.role === 'mentor' && !(actor.assignedCohortIds || []).includes(u.cohortId)) {
          continue;
        }
        if (
          u.name.toLowerCase().includes(q) ||
          u.code.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        ) {
          items.push({
            id: `sr-u-${u.id}`,
            category: 'Nhân sự',
            label: u.name,
            sub: `${u.code} · ${u.cohortName}`,
            action: () => onSelectAdminNav('people'),
          });
        }
      }
    }

    return items.slice(0, 6);
  }, [searchQuery, state.courses, state.users, space, actor, onOpenCourse, onSelectAdminNav]);

  const handleNotificationClick = (noti: AppNotification) => {
    onMarkNotificationRead(noti.id);
    setBellOpen(false);
    if (noti.linkTo) {
      if (noti.linkTo.space === 'learner') {
        if (noti.linkTo.courseId) {
          onOpenCourse(noti.linkTo.courseId);
        } else {
          onSelectLearnerNav(noti.linkTo.nav as LearnerNavKey);
        }
      } else {
        onSelectAdminNav(noti.linkTo.nav as AdminNavKey);
      }
      return;
    }
    if (noti.linkPath && typeof window !== 'undefined') {
      window.history.pushState({}, '', noti.linkPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const initials = actor.name
    .split(' ')
    .slice(-2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div className="lms-shell min-h-screen bg-[#F4F5F7] text-[#24334B]">
        <header className="h-[68px] bg-white border-b border-[#DEE3EA] px-6 flex items-center justify-between gap-6 sticky top-0 z-40 lms-topbar">
          <div className="flex items-center gap-8 min-w-0">
            <a className="lms-brand flex items-center gap-3 shrink-0" href={space==='learner'?buildLearnerPath('overview'):buildAdminPath('dashboard')} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();onSelectBreadcrumb(0);}}>
              <SsiLogoMark className="w-10 h-10"/>
              <div><div className="text-[18px] font-bold tracking-tight text-[#24334B]">SSI Training</div><div className="text-[11px] text-[#6B7280]">Cổng đào tạo & thực tập</div></div>
            </a>
            <nav aria-label="Điều hướng nhanh" className="hidden xl:flex h-[68px] items-stretch gap-6 text-sm">
              <button type="button" onClick={()=>space==='learner'?onSelectLearnerNav('overview'):onSelectAdminNav('dashboard')} className="border-b-2 border-transparent hover:border-[#D7193F] hover:text-[#D7193F]">Trang chính</button>
              <button type="button" onClick={()=>space==='learner'?onSelectLearnerNav('courses'):onSelectAdminNav('courses')} className="border-b-2 border-transparent hover:border-[#D7193F] hover:text-[#D7193F]">{space==='learner'?'Khóa học của tôi':'Quản lý khóa học'}</button>
            </nav>
          </div>


          <div className="flex items-center gap-3 shrink-0">
            <div ref={searchRef} className="relative w-72">
              <Search className="w-4 h-4 text-[#7A889E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                aria-label={
                  space === 'learner' ? 'Tìm khóa học, mã môn' : 'Tìm khóa học, nhân sự, mã'
                }
                placeholder={
                  space === 'learner' ? 'Tìm khóa học, mã môn...' : 'Tìm khóa học, nhân sự, mã...'
                }
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#E4E8F0] bg-[#F5F6FA] focus:bg-white text-sm text-[#24334B] placeholder:text-[#7A889E] transition-colors"
              />
              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E4E8F0] rounded-xl shadow-lg py-1.5 z-40">
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-2.5 text-xs text-[#5B6B84]">
                      Không tìm thấy kết quả phù hợp &quot;{searchQuery}&quot;.
                    </div>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => {
                          res.action();
                          setSearchFocused(false);
                          setSearchQuery('');
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-[#F5F6FA] flex flex-col gap-0.5"
                      >
                        <span className="text-[11px] font-medium text-[#D7193F]">{res.category}</span>
                        <span className="text-xs font-semibold text-[#24334B] truncate">
                          {res.label}
                        </span>
                        <span className="text-[11px] text-[#5B6B84] truncate">{res.sub}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setBellOpen((o) => !o);
                  setAvatarOpen(false);
                }}
                className="relative p-2 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] hover:bg-[#F5F6FA] transition-colors"
                aria-label="Thông báo"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D7193F] text-white text-[10px] font-mono-num font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-96 bg-white border border-[#E4E8F0] rounded-2xl shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#E4E8F0] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#24334B]">
                      Thông báo ({space === 'learner' ? 'Người học' : 'Quản trị'})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="text-xs font-medium text-[#D7193F] hover:underline"
                      >
                        Đánh dấu đã đọc hết
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#EEF1F6]">
                    {spaceNotifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#5B6B84]">
                        Chưa có thông báo nào trong không gian này.
                      </div>
                    ) : (
                      spaceNotifications.map((noti) => (
                        <button
                          key={noti.id}
                          type="button"
                          onClick={() => handleNotificationClick(noti)}
                          className={`w-full text-left px-4 py-3 hover:bg-[#F5F6FA] transition-colors ${
                            noti.read ? 'bg-white' : 'bg-[#FDF2F4]/45'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[#24334B]">
                              {noti.title}
                            </span>
                            {!noti.read && (
                              <span className="text-[10px] font-semibold text-[#D7193F] shrink-0">
                                Mới
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5B6B84] mt-0.5 leading-snug">{noti.detail}</p>
                          <div className="text-[11px] font-mono-num text-[#7A889E] mt-1">
                            {noti.createdAt}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div ref={avatarRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAvatarOpen((o) => !o);
                  setBellOpen(false);
                }}
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-xl border border-[#E4E8F0] bg-white hover:bg-[#F5F6FA] transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-[#24334B] text-white text-xs font-semibold flex items-center justify-center">
                  {initials}
                </div>
                <div className="text-left hidden xl:block">
                  <div className="text-xs font-semibold text-[#24334B] leading-tight whitespace-nowrap">
                    {actor.name}
                  </div>
                  <div className="text-[11px] text-[#5B6B84] leading-tight whitespace-nowrap">
                    {actor.code}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[#5B6B84]" />
              </button>

              {avatarOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-[#E4E8F0] rounded-2xl shadow-xl py-2 z-40">
                  <div className="px-4 py-2.5 border-b border-[#E4E8F0]">
                    <div className="text-sm font-semibold text-[#24334B]">{actor.name}</div>
                    <div className="text-xs text-[#5B6B84]">{actor.roleLabel}</div>
                    <div className="text-[11px] font-mono-num text-[#7A889E] mt-0.5">
                      {actor.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarOpen(false);
                      onOpenProfile();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#24334B] hover:bg-[#F5F6FA] flex items-center gap-2.5"
                  >
                    <UserIcon className="w-4 h-4 text-[#5B6B84]" />
                    Hồ sơ cá nhân &amp; Đổi mật khẩu
                  </button>
                  <div className="my-1 border-t border-[#E4E8F0]" />
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarOpen(false);
                      onLogout();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-[#D7193F] hover:bg-[#FDF2F4] flex items-center gap-2.5 font-medium"
                  >
                    <LogOut className="w-4 h-4" />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      <div className="flex items-start">
      <aside className={`${sidebarCollapsed?'w-[76px]':'w-[248px]'} transition-[width] duration-200 shrink-0 bg-[#F8F9FB] border-r border-[#E4E8F0] flex flex-col sticky top-[68px] h-[calc(100vh-68px)]`}>
        {!sidebarCollapsed&&<div className="px-5 pt-6 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#7A8495]">Không gian làm việc</div>}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Điều hướng chính">
          {space === 'learner'
            ? LEARNER_MENU.map((item) => {
                const Icon = item.icon;
                const active = learnerNav === item.key;
                return (
                  <a
                    key={item.key}
                    href={buildLearnerPath(item.key)}
                    role="button"
                    aria-label={item.label}
                    title={sidebarCollapsed?item.label:undefined}
                    onClick={(event) => {
                      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onSelectLearnerNav(item.key);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#FDF2F4] text-[#D7193F] font-semibold'
                        : 'text-[#5B6B84] hover:text-[#24334B] hover:bg-[#F5F6FA]'
                    }`}
                  >
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#D7193F]' : ''}`} />
                    <span className={`truncate ${sidebarCollapsed?'hidden':''}`}>{item.label}</span>
                  </a>
                );
              })
            : visibleAdminMenu.map((item) => {
                const Icon = item.icon;
                const active = adminNav === item.key;
                let badgeCount = 0;
                if (item.key === 'attendance') {
                  badgeCount = state.attendance.filter(
                    (a) =>
                      !a.archived &&
                      (a.checkInStatus === 'Chờ duyệt' || a.checkOutStatus === 'Chờ duyệt')
                  ).length;
                } else if (item.key === 'approvals') {
                  badgeCount = state.approvals.filter(
                    (a) => a.status === 'Chờ duyệt' || a.status === 'Đã gửi'
                  ).length;
                }

                return (
                  <a
                    key={item.key}
                    href={buildAdminPath(item.key)}
                    role="button"
                    aria-label={item.label}
                    title={sidebarCollapsed?item.label:undefined}
                    onClick={(event) => {
                      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onSelectAdminNav(item.key);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[14px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#FDF2F4] text-[#D7193F] font-semibold'
                        : 'text-[#5B6B84] hover:text-[#24334B] hover:bg-[#F5F6FA]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#D7193F]' : ''}`}
                      />
                      <span className={`truncate ${sidebarCollapsed?'hidden':''}`}>{item.label}</span>
                    </span>
                    {badgeCount > 0 && !sidebarCollapsed && (
                      <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#24334B]/10 text-[#24334B]">
                        {badgeCount}
                      </span>
                    )}
                  </a>
                );
              })}
        </nav>

        <div className="p-3 border-t border-[#E4E8F0]">
          <button type="button" aria-label={sidebarCollapsed?'Mở rộng thanh bên':'Thu gọn thanh bên'} aria-expanded={!sidebarCollapsed} onClick={()=>setSidebarCollapsed(value=>{localStorage.setItem('ssi-sidebar-collapsed',String(!value));return !value;})} className="w-full flex items-center justify-center gap-2 rounded-xl border p-2 text-xs text-[#5B6B84] hover:text-[#D7193F]">
            {sidebarCollapsed?<PanelLeftOpen className="w-5 h-5"/>:<><PanelLeftClose className="w-5 h-5"/>Thu gọn thanh bên</>}
          </button>
        </div>
      </aside>
        <div className="flex-1 min-w-0 flex flex-col min-h-[calc(100vh-68px)]">
          <main className="flex-1 px-5 lg:px-8 py-5 max-w-[1500px] w-full mx-auto">
            <div className="mb-5">          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              const canNavigate = !isLast && !actor.mustChangePassword;
              return (
                <React.Fragment key={`${crumb}-${idx}`}>
                  {idx > 0 && <ChevronRight className="w-4 h-4 text-[#9AA6B8] shrink-0" />}
                  {canNavigate ? (
                    <button
                      type="button"
                      onClick={() => onSelectBreadcrumb(idx)}
                      className="truncate text-left text-[#5B6B84] hover:text-[#D7193F] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7193F] rounded-sm"
                      title={`Quay về ${crumb}`}
                    >
                      {crumb}
                    </button>
                  ) : (
                    <span className={`truncate ${isLast ? 'font-semibold text-[#24334B]' : 'text-[#5B6B84]'}`} aria-current={isLast ? 'page' : undefined}>
                      {crumb}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </nav></div>
            {children}
          </main>
          <footer className="border-t border-[#E3E6EB] bg-white px-8 py-4 text-xs text-[#737C8C] flex flex-wrap justify-between gap-2"><span>SSI Training · Học tập và phát triển</span><span>{space==='learner'?'Không gian người học':'Không gian quản trị & mentor'}</span></footer>
        </div>
      </div>
    </div>
  );
};
