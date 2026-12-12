import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, ShieldCheck, User as UserIcon } from 'lucide-react';
import type { UserProfile } from '../../types/lms';
import { ApiError, apiClient } from '../../services/apiClient';
import { formatVnDate } from '../../utils/lmsHelpers';
import { Panel, StatusTag, mapWorkflowTone } from './UiPrimitives';
import { PasswordInput } from './PasswordInput';

interface ProfileSettingsViewProps {
  actor: UserProfile;
  onPasswordChanged: () => Promise<void>;
  onNotify:(type:'success'|'error'|'info',message:string)=>void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  actor,
  onPasswordChanged,
  onNotify,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 8) {
      setErrorMsg('Mật khẩu mới phải có ít nhất 8 ký tự.');
      onNotify('error','Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Mật khẩu nhập lại phải giống nhau!');
      onNotify('error','Mật khẩu nhập lại phải giống nhau!');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await onPasswordChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Không thể đổi mật khẩu. Vui lòng thử lại.');
      }
      onNotify('error',err instanceof ApiError?err.message:'Không thể đổi mật khẩu. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
          Hồ sơ cá nhân &amp; Đổi mật khẩu
        </h1>
        <p className="text-sm text-[#5B6B84] mt-1">
          Thông tin tài khoản nội bộ, 4 mốc thời gian thực tập và thiết lập mật khẩu đăng nhập.
        </p>
      </div>

      {actor.mustChangePassword && (
        <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50 flex items-start gap-3 text-sm text-amber-950">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên</div>
            <p className="text-xs mt-1 leading-relaxed">
              Vui lòng cập nhật mật khẩu mới bên dưới để tiếp tục sử dụng đầy đủ các tính năng của SSI Training.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-12 gap-6 items-start">
        <Panel className="col-span-7 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <UserIcon className="w-5 h-5 text-[#D7193F]" />
              <h2 className="text-base font-semibold text-[#24334B]">Thông tin tài khoản</h2>
            </div>
            <StatusTag label={actor.lifecycleStatus} tone={mapWorkflowTone(actor.lifecycleStatus)} />
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
              <div className="text-xs text-[#5B6B84]">Họ và tên</div>
              <div className="font-semibold text-[#24334B] mt-0.5">{actor.name}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
              <div className="text-xs text-[#5B6B84]">Mã nhân sự</div>
              <div className="font-mono-num font-semibold text-[#24334B] mt-0.5">{actor.code}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
              <div className="text-xs text-[#5B6B84]">Tên đăng nhập</div>
              <div className="font-mono-num font-medium text-[#24334B] mt-0.5">{actor.username}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
              <div className="text-xs text-[#5B6B84]">Vai trò &amp; Bộ phận</div>
              <div className="font-medium text-[#24334B] mt-0.5">
                {actor.roleLabel} · {actor.department}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] col-span-2">
              <div className="text-xs text-[#5B6B84]">Đợt / Phạm vi phụ trách</div>
              <div className="font-medium text-[#24334B] mt-0.5">{actor.cohortName || '—'}</div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#5B6B84] mb-2.5">
              4 mốc thời gian hồ sơ thực tập
            </h3>
            <div className="grid grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-[#E4E8F0]">
                <div className="text-[#5B6B84]">Ngày nhận việc</div>
                <div className="font-mono-num font-semibold text-[#24334B] mt-1">
                  {formatVnDate(actor.joinDate)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-[#E4E8F0]">
                <div className="text-[#5B6B84]">Bắt đầu đào tạo</div>
                <div className="font-mono-num font-semibold text-[#24334B] mt-1">
                  {formatVnDate(actor.trainingStartDate)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-[#E4E8F0]">
                <div className="text-[#5B6B84]">Bắt đầu lộ trình</div>
                <div className="font-mono-num font-semibold text-[#24334B] mt-1">
                  {formatVnDate(actor.roadmapStartDate)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-[#E4E8F0]">
                <div className="text-[#5B6B84]">Ngày kết thúc</div>
                <div className="font-mono-num font-semibold text-[#24334B] mt-1">
                  {formatVnDate(actor.endDate)}
                </div>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="col-span-5 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#D7193F]" />
            <h2 className="text-base font-semibold text-[#24334B]">Đổi mật khẩu đăng nhập</h2>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3.5">
            <div>
              <label htmlFor="pwd-current" className="block text-xs font-semibold text-[#24334B] mb-1">
                Mật khẩu hiện tại
              </label>
              <PasswordInput
                id="pwd-current"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div>
              <label htmlFor="pwd-new" className="block text-xs font-semibold text-[#24334B] mb-1">
                Mật khẩu mới (tối thiểu 8 ký tự)
              </label>
              <PasswordInput
                id="pwd-new"
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div>
              <label htmlFor="pwd-confirm" className="block text-xs font-semibold text-[#24334B] mb-1">
                Xác nhận mật khẩu mới
              </label>
              <PasswordInput
                id="pwd-confirm"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
            </button>
          </form>
        </Panel>
      </div>
    </div>
  );
};
