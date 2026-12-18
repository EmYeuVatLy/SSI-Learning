import type { AdminNavKey, LearnerNavKey, WorkspaceSpace } from '../types/lms';
import type { UserRole } from '../../shared/rbac';

export interface ParsedRoute {
  space: 'auth' | WorkspaceSpace;
  learnerNav: LearnerNavKey;
  adminNav: AdminNavKey;
  courseId: string | null;
  isChangePassword: boolean;
}

export function buildLearnerPath(nav: LearnerNavKey, courseId?: string | null): string {
  switch (nav) {
    case 'performance': return '/hoc-vien/hieu-suat';
    case 'overview':
      return '/hoc-vien';
    case 'courses':
      return courseId ? `/hoc-vien/khoa-hoc/${courseId}` : '/hoc-vien/khoa-hoc';
    case 'attendance':
      return '/hoc-vien/cham-cong';
    case 'calendar':
      return '/hoc-vien/lich-hoc';
    case 'results':
      return '/hoc-vien/ket-qua';
    case 'support':
      return '/hoc-vien/ho-tro';
    case 'profile':
      return '/hoc-vien/ho-so';
  }
}

export function buildAdminPath(nav: AdminNavKey,courseId?:string|null): string {
  switch (nav) {
    case 'performance': return '/quan-tri/hieu-suat';
    case 'dashboard':
      return '/quan-tri';
    case 'courses':
      return courseId?`/quan-tri/khoa-hoc/${courseId}`:'/quan-tri/khoa-hoc';
    case 'people':
      return '/quan-tri/nhan-su';
    case 'calendar':
      return '/quan-tri/lich-hoc';
    case 'attendance':
      return '/quan-tri/cham-cong';
    case 'approvals':
      return '/quan-tri/duyet';
    case 'program':
      return '/quan-tri/chuong-trinh';
    case 'reports':
      return '/quan-tri/bao-cao';
    case 'settings':
      return '/quan-tri/cau-hinh';
    case 'profile':
      return '/quan-tri/ho-so';
  }
}

export function parsePathname(pathname: string, role?: UserRole | null): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean === '/login') {
    return { space: 'auth', learnerNav: 'overview', adminNav: 'dashboard', courseId: null, isChangePassword: false };
  }
  if (clean === '/doi-mat-khau') {
    return {
      space: role === 'learner' || !role ? 'learner' : 'admin',
      learnerNav: 'profile',
      adminNav: 'profile',
      courseId: null,
      isChangePassword: true,
    };
  }

  if (clean.startsWith('/hoc-vien')) {
    const sub = clean.slice('/hoc-vien'.length);
    if (!sub) return { space: 'learner', learnerNav: 'overview', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    if (sub.startsWith('/khoa-hoc/')) {
      const courseId = sub.slice('/khoa-hoc/'.length).split('/')[0] || null;
      return { space: 'learner', learnerNav: 'courses', adminNav: 'dashboard', courseId, isChangePassword: false };
    }
    if(sub==='/hieu-suat')return {space:'learner',learnerNav:'performance',adminNav:'dashboard',courseId:null,isChangePassword:false};
    if (sub === '/khoa-hoc') return { space: 'learner', learnerNav: 'courses', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    if (sub === '/cham-cong') return { space: 'learner', learnerNav: 'attendance', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    if (sub === '/lich-hoc') return { space: 'learner', learnerNav: 'calendar', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    if (sub === '/ket-qua') return { space: 'learner', learnerNav: 'results', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    if (sub === '/ho-tro') return { space: 'learner', learnerNav: 'support', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    if (sub === '/ho-so') return { space: 'learner', learnerNav: 'profile', adminNav: 'dashboard', courseId: null, isChangePassword: false };
    return { space: 'learner', learnerNav: 'overview', adminNav: 'dashboard', courseId: null, isChangePassword: false };
  }
  if(clean==='/quan-tri/lich-hoc')return {space:'admin',learnerNav:'overview',adminNav:'calendar',courseId:null,isChangePassword:false};

  if (clean.startsWith('/quan-tri')) {
    const sub = clean.slice('/quan-tri'.length);
    if(sub.startsWith('/khoa-hoc/'))return {space:'admin',learnerNav:'overview',adminNav:'courses',courseId:sub.slice('/khoa-hoc/'.length).split('/')[0]||null,isChangePassword:false};
    let adminNav: AdminNavKey = 'dashboard';
    if (sub === '/khoa-hoc') adminNav = 'courses';
    else if(sub==='/hieu-suat')adminNav='performance';
    else if (sub === '/nhan-su') adminNav = 'people';
    else if (sub === '/cham-cong') adminNav = 'attendance';
    else if (sub === '/duyet') adminNav = 'approvals';
    else if (sub === '/chuong-trinh') adminNav = 'program';
    else if (sub === '/bao-cao') adminNav = 'reports';
    else if (sub === '/cau-hinh') adminNav = 'settings';
    else if (sub === '/ho-so') adminNav = 'profile';
    return { space: 'admin', learnerNav: 'overview', adminNav, courseId: null, isChangePassword: false };
  }

  // Root '/' defaults to the authenticated user's space
  if (role === 'admin' || role === 'mentor' || role === 'manager') {
    return { space: 'admin', learnerNav: 'overview', adminNav: 'dashboard', courseId: null, isChangePassword: false };
  }
  return { space: 'learner', learnerNav: 'overview', adminNav: 'dashboard', courseId: null, isChangePassword: false };
}

export function navigateToUrl(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === path) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function buildQuizRoomPath(courseId: string, quizId: string, attemptId?: string | null, receipt = false): string {
  const room = `${buildLearnerPath('courses', courseId)}/kiem-tra/${quizId}`;
  return attemptId ? `${room}/luot/${attemptId}${receipt ? '/bien-nhan' : ''}` : room;
}

export function parseQuizRoomPath(pathname: string) {
  const match = /^\/hoc-vien\/khoa-hoc\/([^/]+)\/kiem-tra\/([^/]+)(?:\/luot\/([^/]+)(?:\/bien-nhan)?)?\/?$/.exec(pathname);
  return match ? { courseId: match[1], quizId: match[2], attemptId: match[3] ?? null } : null;
}
