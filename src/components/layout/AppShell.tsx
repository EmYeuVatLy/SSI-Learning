import {usePhoneAlerts} from './usePhoneAlerts';
import { needsAttendanceReview } from '../../utils/attendance';
import { NavigationRail } from './NavigationRail';
import { SystemSearch, type SearchTarget } from './SystemSearch';
import { AccountDialog, accountInitials } from '../common/ProfileSettingsView';
import { NotificationPanel } from './NotificationPanel';
import { inboxState } from '../common/InboxActions';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  CircleHelp,
  Search,
  Settings,
  SlidersHorizontal,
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
import { buildAdminPath, buildLearnerPath, navigateToUrl } from '../../utils/router';

interface AppShellProps {
  installControl: React.ReactNode;
  state: LmsStoreState;
  actor: UserProfile;
  space: WorkspaceSpace;
  learnerNav: LearnerNavKey;
  adminNav: AdminNavKey;
  breadcrumbs: string[];
  onSelectLearnerNav: (nav: LearnerNavKey) => void;
  onSelectAdminNav: (nav: AdminNavKey) => void;
  onSelectBreadcrumb: (index: number) => void;
  onOpenNotification: (notice: AppNotification) => void;
  onSearchTarget: (target: SearchTarget) => void;
  onMarkAllRead: () => void;
  onRunInboxMutation: (fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>;
  preview: boolean;
  onPasswordChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const LEARNER_MENU: Array<{
  key: LearnerNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {key:'performance',label:'Dashboard hiệu suất',icon:ChartNoAxesCombined},
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { key: 'courses', label: 'Khóa học & thực tập', icon: BookOpen },
  { key: 'attendance', label: 'Chấm công', icon: Clock },
  { key: 'calendar', label: 'Lịch học', icon: CalendarDays },
  { key: 'results', label: 'Kết quả học tập', icon: Award },
  { key: 'support', label: 'Hỗ trợ', icon: CircleHelp },
];

const ADMIN_MENU: Array<{
  key: AdminNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {key:'performance',label:'Dashboard hiệu suất',icon:ChartNoAxesCombined},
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
  installControl,
  state,
  actor,
  space,
  learnerNav,
  adminNav,
  breadcrumbs,
  onSelectLearnerNav,
  onSelectAdminNav,
  onSelectBreadcrumb,
  onOpenNotification,
  onSearchTarget,
  onMarkAllRead,
  onRunInboxMutation,
  preview,
  onPasswordChanged,
  onNotify,
  onLogout,
  children,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => setSearchOpen(false), [learnerNav, adminNav]);
  const [bellOpen, setBellOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  const bellRef = useRef<HTMLDivElement>(null);
  const profileRoute = !actor.mustChangePassword && (space === 'learner' ? learnerNav : adminNav) === 'profile';
  const closeAccount = () => {
    setAvatarOpen(false);
    if (profileRoute) navigateToUrl(space === 'learner' ? buildLearnerPath('overview') : buildAdminPath('dashboard'), true);
  };
  const showSearch = () => {
    setAvatarOpen(false);
    setBellOpen(false);
    setSearchOpen(true);
  };
  const contentRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const openSearch=(event:KeyboardEvent)=>{
      if (!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='k'||document.querySelector('.ssi-exam-room, [role="dialog"], dialog[open]'))return;
      event.preventDefault();
      showSearch();
    };
    window.addEventListener('keydown',openSearch);
    return()=>window.removeEventListener('keydown',openSearch);
  },[]);
  useEffect(()=>{
    const root=contentRef.current;if(!root)return;
    const labelRegions=()=>root.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach(el=>{if(!el.hasAttribute('tabindex'))el.tabIndex=0;if(!el.hasAttribute('role'))el.setAttribute('role','region');if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label','Bảng dữ liệu cuộn ngang');});
    labelRegions();const observer=new MutationObserver(labelRegions);observer.observe(root,{subtree:true,childList:true});return()=>observer.disconnect();
  },[]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (bellRef.current && !bellRef.current.contains(target)) setBellOpen(false);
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

  const openPhoneInbox=React.useCallback(()=>{
    setSearchOpen(false);
    setAvatarOpen(false);
    setBellOpen(true);
  },[]);
  const phone=usePhoneAlerts(actor,state,openPhoneInbox);
  const notices = useMemo(() => state.notifications
    .filter(n => n.targetSpace === space)
    .map(n => ({ ...n, folder: inboxState(state, 'notification', n.id) })),
    [state.notifications, state.inboxStates, space]);
  const unreadCount = notices.filter(n => !n.read && n.folder === 'active').length;
  const closeBell = () => {
    setBellOpen(false);
    bellRef.current?.querySelector('button')?.focus();
  };

  const pendingCount = (item: typeof ADMIN_MENU[number]) => {
    let badgeCount = 0;
    if (item.key === 'attendance') {
      badgeCount = state.attendance.filter(
        (a) =>
          !a.archived &&
          needsAttendanceReview(a)
      ).length + (state.workSchedules || []).filter(r => r.status === 'pending').length
        + (state.workExceptions || []).filter(r => r.status === 'pending').length;
    } else if (item.key === 'approvals') {
      badgeCount = state.approvals.filter(
        (a) => inboxState(state,a.sourceKind,a.id)==="active" && (a.status === "Chờ duyệt" || a.status === "Đã gửi")
      ).length;
    }
    return badgeCount;
  };

  const navigationLinks = space === 'learner'
    ? LEARNER_MENU.map(item => ({
        ...item, open: () => onSelectLearnerNav(item.key), href: buildLearnerPath(item.key),
        active: learnerNav === item.key, divider: item.key === 'courses' || item.key === 'support',
      }))
    : visibleAdminMenu.map(item => ({
        ...item, open: () => onSelectAdminNav(item.key), href: buildAdminPath(item.key),
        active: adminNav === item.key, divider: item.key === 'courses' || item.key === 'program',
        count: pendingCount(item),
      }));

  const handleNotificationClick = (noti: AppNotification) => {
    setBellOpen(false);
    onOpenNotification(noti);
  };

  const initials = accountInitials(actor);

  return (
    <div className="ssi-shell ssi-v4 min-h-screen flex bg-[#F5F6FA] text-[#24334B]">
      <NavigationRail links={navigationLinks} inboxOpen={bellOpen} />
      <div className="ssi-workspace flex-1 min-w-0 flex flex-col">
        <header className="ssi-topbar h-16 bg-white border-b border-[#E4E8F0] px-7 flex items-center justify-between gap-6 sticky top-0 z-30">
          <SsiLogoMark className="hidden lg:block w-9 h-9 shrink-0" />
          <span className="ssi-mobile-title font-semibold text-sm">SSI Training</span>
          <nav aria-label="Breadcrumb" className="ssi-breadcrumb flex items-center gap-2 text-sm min-w-0">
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
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button type="button" className="ssi-mobile-toggle p-2 rounded-xl border" aria-label="Tìm kiếm trên điện thoại"
              aria-haspopup="dialog" aria-expanded={searchOpen} onClick={showSearch}><Search size={20}/></button>
            <button type="button" className="ssi-search-trigger" aria-haspopup="dialog" aria-expanded={searchOpen}
              aria-keyshortcuts="Control+k Meta+k" onClick={showSearch}>
              <Search size={16}/>Tìm kiếm<kbd className="ssi-v4-search-shortcut" aria-hidden="true">Ctrl K</kbd>
            </button>

            {installControl}
            <div ref={bellRef} className="relative" onKeyDown={e => { if (bellOpen && e.key === 'Escape') closeBell(); }}>
              <button
                type="button"
                onClick={() => {
                  setBellOpen((o) => !o);
                  setAvatarOpen(false);
                }}
                className="relative p-2 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] hover:bg-[#F5F6FA] transition-colors"
                aria-label="Thông báo" aria-expanded={bellOpen} aria-controls={bellOpen ? "ssi-notifications" : undefined}
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D7193F] text-white text-[10px] font-mono-num font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <NotificationPanel settings={phone.settings}
                  notices={notices} today={state.serverVnNow.date} unreadCount={unreadCount}
                  onClose={closeBell} onOpen={handleNotificationClick}
                  onMarkAll={onMarkAllRead} run={onRunInboxMutation}
                />
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAvatarOpen(true);
                  setBellOpen(false);
                }}
                aria-label="Tài khoản"
                aria-haspopup="dialog"
                aria-expanded={avatarOpen || profileRoute}
                className="ssi-v4-account flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-xl border border-[#E4E8F0] bg-white hover:bg-[#F5F6FA] transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-[#24334B] text-white text-xs font-semibold flex items-center justify-center">
                  {initials}
                </div>
                <div className="text-left hidden xl:block">
                  <div className="text-xs font-semibold text-[#24334B] leading-tight whitespace-nowrap">
                    {actor.name}
                  </div>
                  <div className="text-[11px] text-[#5B6B84] leading-tight whitespace-nowrap">
                    {actor.roleLabel}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[#5B6B84]" />
              </button>
            </div>
          </div>
        </header>

        {(avatarOpen || profileRoute) && <AccountDialog key={actor.id} actor={actor} state={state}
          preview={preview} onPasswordChanged={onPasswordChanged} onNotify={onNotify}
          initialPage={profileRoute ? 'profile' : 'menu'} close={closeAccount} logout={onLogout}/>}
        {searchOpen && <SystemSearch state={state} actor={actor} links={navigationLinks}
          navigate={onSearchTarget} close={() => setSearchOpen(false)}/>}
        <main ref={contentRef} className="ssi-main flex-1 px-7 py-6 max-w-[1660px] w-full mx-auto">{phone.prompt}{children}</main>
      </div>
    </div>
  );
};
