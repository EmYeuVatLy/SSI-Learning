import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import type { LmsStoreState, UserProfile } from '../../types/lms';
import { ApiError, apiClient } from '../../services/apiClient';
import { formatVnDate } from '../../utils/lmsHelpers';
import { Modal } from './UiPrimitives';
import { PasswordInput } from './PasswordInput';
import './ProfileSettingsView.css';

interface PasswordProps {
  onPasswordChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  preview: boolean;
}

type AccountPage = 'menu' | 'profile' | 'password';
interface AccountProps extends PasswordProps {
  actor: UserProfile;
  state: LmsStoreState;
  initialPage: AccountPage;
  close: () => void;
  logout: () => void;
}

export function accountInitials(actor: UserProfile) {
  return (actor.name.trim() || actor.username).split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase();
}

function Identity({ actor, profile }: { actor: UserProfile; profile: boolean }) {
  const labels = profile ? [actor.code, actor.roleLabel] : [actor.roleLabel, actor.code];
  return <div className="account-identity">
    <span aria-hidden="true">{accountInitials(actor)}</span>
    <div><strong>{actor.name}</strong><p>{labels.filter(Boolean).join(' · ')}</p></div>
  </div>;
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return <div><dt>{label}</dt><dd>{value || 'Chưa cập nhật'}</dd></div>;
}

function ProfileDetails({ actor, state }: Pick<AccountProps, 'actor' | 'state'>) {
  const learner = actor.role === 'learner';
  const assigned = new Set([
    ...(actor.assignedCohortIds || []),
    ...(state.managerScopes || []).filter(s => s.managerId === actor.id && s.isActive).map(s => s.intakeId),
  ]);
  const scopes = state.cohorts.filter(c => assigned.has(c.id) || c.mentorIds.includes(actor.id));
  const cohort = state.cohorts.find(c => c.id === actor.cohortId);
  const otherCohorts = state.cohorts.filter(c => c.id !== actor.cohortId && actor.cohortIds?.includes(c.id));
  return <>
    <h3>Thông tin cá nhân</h3>
    <dl>
      <Field label="Email" value={actor.email}/>
      <Field label="Tên đăng nhập" value={actor.username}/>
      <Field label="Bộ phận" value={actor.department}/>
    </dl>
    {learner ? <>
      <h3>Thông tin thực tập</h3>
      <dl>
        <Field label="Đợt thực tập" value={cohort?.name || actor.cohortName || 'Chưa xếp đợt'}/>
        {otherCohorts.length > 0 && <Field label="Đợt khác đang tham gia" value={otherCohorts.map(c => c.name).join(' · ')}/>}
        {actor.membershipId && <>
          <Field label="Trạng thái" value={actor.lifecycleStatus}/>
          <Field label="Mentor" value={actor.mentorName}/>
          <Field label="Ngày nhận việc" value={formatVnDate(actor.joinDate)}/>
          <Field label="Bắt đầu đào tạo" value={formatVnDate(actor.trainingStartDate)}/>
          <Field label="Bắt đầu lộ trình" value={formatVnDate(actor.roadmapStartDate)}/>
          <Field label="Ngày kết thúc dự kiến" value={formatVnDate(actor.endDate)}/>
        </>}
      </dl>
    </> : <>
      <h3>Thông tin công tác</h3>
      <dl>
        <Field label="Trạng thái tài khoản" value={actor.accountStatus === 'active' ? 'Đang hoạt động' : 'Đã khóa'}/>
        <Field label="Phạm vi phụ trách" value={actor.role === 'admin' ? 'Tất cả đợt đào tạo' :
          scopes.map(c => c.name).join(' · ') || 'Chưa phân công đợt'}/>
      </dl>
    </>}
  </>;
}

function BackButton({ onBack, disabled }: { onBack: () => void; disabled?: boolean }) {
  return <button type="button" className="account-button" onClick={onBack} disabled={disabled}>
    <ArrowLeft size={16} aria-hidden="true"/>Quay lại
  </button>;
}

function PasswordForm({ preview, onNotify, onPasswordChanged, back, busy, setBusy }: PasswordProps & {
  back?: () => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const fail = (message: string) => {
    setError(message);
    onNotify('error', message);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !current || !next || !confirm) return;
    if (next.length < 8) return fail('Mật khẩu mới phải có ít nhất 8 ký tự.');
    if (next !== confirm) return fail('Mật khẩu nhập lại phải giống nhau!');
    setError('');
    if (preview) {
      onNotify('success', 'Đã thử đổi mật khẩu. Mật khẩu đăng nhập vẫn được giữ nguyên.');
      back?.();
      return;
    }
    setBusy(true);
    try {
      await apiClient.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      await onPasswordChanged();
    } catch (err) {
      fail(err instanceof ApiError ? err.message : 'Không thể đổi mật khẩu. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return <form onSubmit={save} className="account-form" autoComplete={preview ? 'off' : undefined}>
    <div className="account-body">
      <p className="account-hint">{preview
        ? 'Chỉ dùng ký tự thử nghiệm, không nhập mật khẩu thật.'
        : 'Mật khẩu mới cần ít nhất 8 ký tự. Sau khi lưu, bạn sẽ cần đăng nhập lại.'}</p>
      {error && <p className="account-error">{error}</p>}
      <label htmlFor="pwd-current">Mật khẩu hiện tại</label>
      <PasswordInput id="pwd-current" required autoComplete={preview ? 'off' : 'current-password'}
        disabled={busy} value={current} onChange={e => setCurrent(e.target.value)}/>
      <label htmlFor="pwd-new">Mật khẩu mới</label>
      <PasswordInput id="pwd-new" required minLength={8} autoComplete={preview ? 'off' : 'new-password'}
        disabled={busy} value={next} onChange={e => setNext(e.target.value)}/>
      <label htmlFor="pwd-confirm">Xác nhận mật khẩu</label>
      <PasswordInput id="pwd-confirm" required minLength={8} autoComplete={preview ? 'off' : 'new-password'}
        disabled={busy} value={confirm} onChange={e => setConfirm(e.target.value)}/>
    </div>
    <footer className="account-footer">
      {back && <BackButton onBack={back} disabled={busy}/>}
      <button type="submit" className="account-button account-save" disabled={busy || !current || !next || !confirm}>
        <Check size={16} aria-hidden="true"/>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}
      </button>
    </footer>
  </form>;
}

export function RequiredPasswordChange(props: PasswordProps) {
  const [busy, setBusy] = useState(false);
  return <section className="account-required">
    <h1>Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên</h1>
    <PasswordForm {...props} busy={busy} setBusy={setBusy}/>
  </section>;
}

export function AccountDialog(props: AccountProps) {
  const { actor, state, preview, initialPage, close, logout, onNotify, onPasswordChanged } = props;
  const [page, setPage] = useState<AccountPage>(initialPage);
  const [busy, setBusy] = useState(false);
  const choices = useRef<HTMLDivElement>(null);
  const previousPage = useRef(page);
  useEffect(() => {
    if (page === 'menu' && previousPage.current !== 'menu') {
      const index = previousPage.current === 'profile' ? 0 : 1;
      choices.current?.querySelectorAll('button')[index]?.focus({preventScroll:true});
    }
    previousPage.current = page;
  }, [page]);
  const back = () => setPage('menu');
  const title = page === 'menu' ? 'Tài khoản' : page === 'profile' ? 'Hồ sơ cá nhân' :
    preview ? 'Đổi mật khẩu (mô phỏng)' : 'Đổi mật khẩu';

  return <Modal key={page} open title={title} maxWidth="account-sheet" onClose={() => { if (!busy) close(); }}>
    {page === 'password' ? (
      <PasswordForm preview={preview} onPasswordChanged={onPasswordChanged} onNotify={onNotify}
        busy={busy} setBusy={setBusy} back={back}/>
    ) : <>
      <div className="account-body">
        <Identity actor={actor} profile={page === 'profile'}/>
        {page === 'menu' ? (
          <div className="account-choices" ref={choices}>
            <button type="button" onClick={() => setPage('profile')}><UserRound/>Hồ sơ cá nhân</button>
            <button type="button" onClick={() => actor.mustChangePassword ? close() : setPage('password')}>
              <ShieldCheck/>Đổi mật khẩu
            </button>
            <button type="button" onClick={() => {
              close();
              if (preview) onNotify('info', 'Đã mô phỏng đăng xuất. Phiên xem thử vẫn hoạt động.');
              else logout();
            }}><LogOut/>{preview ? 'Đăng xuất (mô phỏng)' : 'Đăng xuất'}</button>
          </div>
        ) : <ProfileDetails actor={actor} state={state}/>}
      </div>
      {page === 'profile' && <footer className="account-footer"><BackButton onBack={back}/></footer>}
    </>}
  </Modal>;
}
