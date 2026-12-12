import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { BackendHealthStatus } from '../../types/lms';
import { ApiError, apiClient } from '../../services/apiClient';
import { SsiLogoMark } from '../common/BrandArtwork';
import { Panel } from '../common/UiPrimitives';

interface LoginPageProps {
  health: BackendHealthStatus | null;
  onLoggedIn: () => Promise<void>;
}

const OAUTH_ERROR_LABELS: Record<string, string> = {
  invalid_state:'Phiên xác thực Google đã hết hạn hoặc không khớp. Vui lòng thử lại.',
  missing_code:'Google chưa trả mã xác thực. Vui lòng thử lại.',
  token_exchange_failed:'Không thể xác thực với Google. Vui lòng thử lại.',
  unverified_identity:'Danh tính Google chưa được xác minh.',
  not_allowlisted:'Gmail chưa được admin liên kết và phê duyệt cho tài khoản SSI Training.',
  session_issue_failed:'Chưa tạo được phiên đăng nhập. Vui lòng liên hệ quản trị.',
  session_verify_failed:'Không xác minh được phiên đăng nhập.',
  GOOGLE_OAUTH_NOT_CONFIGURED: 'Đăng nhập Google chưa được cấu hình trên máy chủ.',
  GOOGLE_TOKEN_EXCHANGE_FAILED: 'Không thể xác thực mã phản hồi từ Google. Vui lòng thử lại.',
  GOOGLE_IDENTITY_UNVERIFIED: 'Email Google chưa được xác minh từ Google.',
  GOOGLE_NOT_ALLOWLISTED: 'Email Google chưa được liên kết hoặc chưa được quản trị viên phê duyệt (allowlist).',
  ACCOUNT_LOCKED: 'Tài khoản của bạn hiện đang bị khóa. Vui lòng liên hệ Quản trị đào tạo.',
  OAUTH_STATE_INVALID: 'Phiên xác thực Google đã hết hạn hoặc không khớp CSRF state. Vui lòng thử lại.',
};

export const LoginPage: React.FC<LoginPageProps> = ({ health, onLoggedIn }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const oauthError = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('oauth_error');
    if (!code) return null;
    return OAUTH_ERROR_LABELS[code] || `Đăng nhập Google không thành công (${code}).`;
  }, []);

  const configured = Boolean(health?.configured);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configured || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await apiClient.login(username.trim(), password);
      await onLoggedIn();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Không thể kết nối máy chủ xác thực. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F6FA] flex items-center justify-center p-6 text-[#24334B]">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-center gap-3">
          <SsiLogoMark className="w-10 h-10 shrink-0" />
          <div>
            <div className="text-xl font-bold tracking-tight text-[#24334B]">SSI Training</div>
            <div className="text-xs text-[#5B6B84]">
              Hệ thống Đào tạo &amp; Quản lý Thực tập Chi nhánh
            </div>
          </div>
        </div>

        <Panel className="p-7 space-y-5">
          <div>
            <h1 className="text-xl font-bold text-[#24334B]">Đăng nhập hệ thống</h1>
            <p className="text-xs text-[#5B6B84] mt-1">
              Sử dụng tài khoản nội bộ được Quản trị đào tạo chi nhánh cấp phát.
            </p>
          </div>

          {!configured && (
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-950 space-y-2">
              <div className="flex items-start gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>Máy chủ backend chưa cấu hình kết nối Supabase</span>
              </div>
              <p className="leading-relaxed">
                Hệ thống không tự fallback về dữ liệu giả trong trình duyệt. Vui lòng cấu hình đầy đủ các biến môi trường sau trước khi đăng nhập:
              </p>
              {health?.missingVars && health.missingVars.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {health.missingVars.map((v) => (
                    <code
                      key={v}
                      className="px-2 py-0.5 rounded bg-white border border-amber-200 font-mono-num text-[11px]"
                    >
                      {v}
                    </code>
                  ))}
                </div>
              )}
            </div>
          )}

          {(errorMsg || oauthError) && (
            <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800 font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg || oauthError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-semibold text-[#24334B] mb-1.5">
                Tên đăng nhập hoặc Email nội bộ
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                required
                disabled={!configured || submitting}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="vd: kiennt.intern@ssi"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E8F0] text-sm focus:border-[#D7193F] focus:outline-none disabled:bg-[#F5F6FA]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#24334B] mb-1.5">
                Mật khẩu
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                disabled={!configured || submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu được cấp"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E8F0] text-sm focus:border-[#D7193F] focus:outline-none disabled:bg-[#F5F6FA]"
              />
            </div>

            <button
              type="submit"
              disabled={!configured || submitting || !username.trim() || !password}
              className="w-full py-2.5 px-4 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:bg-[#E4E8F0] disabled:text-[#7A889E] transition-colors inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-[#E4E8F0] space-y-2.5">
            {health?.googleOAuthConfigured && configured ? (
              <button
                type="button"
                onClick={() => window.location.assign('/api/auth/google/start')}
                className="w-full py-2.5 px-4 rounded-xl border border-[#E4E8F0] bg-white hover:bg-[#F5F6FA] text-sm font-medium text-[#24334B] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-[#D7193F]" />
                Đăng nhập với Google / Gmail
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] text-xs text-[#5B6B84] flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#7A889E] shrink-0 mt-0.5" />
                <span>
                  Đăng nhập Google chưa bật trên máy chủ và chỉ chấp nhận email đã được quản trị viên liên kết trước trong allowlist.
                </span>
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
};
