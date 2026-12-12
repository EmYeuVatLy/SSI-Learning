import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { BackendHealthStatus } from '../../types/lms';
import { ApiError, apiClient } from '../../services/apiClient';
import { Panel } from '../common/UiPrimitives';
import { PasswordInput } from '../common/PasswordInput';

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
    <main className="min-h-screen bg-[#c8102e] flex items-center justify-center p-4 sm:p-7 text-[#24334B]">
      <div className="w-full max-w-6xl grid lg:grid-cols-[1.05fr_0.95fr] overflow-hidden rounded-[28px] bg-white shadow-[0_24px_80px_rgba(70,0,17,0.32)]">
        <div className="relative min-h-48 lg:min-h-[680px] bg-[#df1427] overflow-hidden" aria-label="SSI Training">
          <img src="/ssi-login-hero.png" alt="Logo SSI" className="absolute inset-0 w-full h-full object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#8f0d29]/80 via-transparent to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-9 text-white">
            <div className="text-xs font-bold uppercase tracking-[0.3em] text-white/80">SSI Training</div>
            <h2 className="mt-2 text-xl sm:text-2xl font-bold leading-tight">Không gian đào tạo và thực tập</h2>
            <p className="mt-2 text-sm text-white/85">Học tập, theo dõi tiến độ và phối hợp cùng người hướng dẫn trên nhiều thiết bị.</p>
          </div>
        </div>

        <Panel className="p-6 sm:p-10 lg:p-12 space-y-5 border-0 rounded-none shadow-none flex flex-col justify-center">
          <div>
            <div className="text-sm font-extrabold tracking-[0.16em] text-[#D7193F] mb-5">SSI TRAINING</div>
            <h1 className="text-2xl sm:text-[30px] font-bold tracking-tight text-[#24334B]">Chào mừng trở lại</h1>
            <p className="text-sm text-[#5B6B84] mt-2">
              Đăng nhập bằng tài khoản được Quản trị đào tạo cấp.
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
              <PasswordInput
                id="login-password"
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
    </main>
  );
};
