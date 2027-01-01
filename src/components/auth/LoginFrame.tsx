import { memo, type ReactNode } from 'react';
import { SsiLogoMark } from '../common/BrandArtwork';
import { StudyArtwork } from './StudyArtwork';
import './LoginFrame.css';

const LoginBackdrop = memo(function LoginBackdrop() {
  return (
    <div className="login-ambient" aria-hidden="true">
      <svg viewBox="0 0 1600 620" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient id="login-rose">
            <stop stopColor="#eb395a" stopOpacity=".45" />
            <stop offset=".35" stopColor="#f66b87" stopOpacity=".09" />
            <stop offset=".62" stopColor="#fa5f7b" stopOpacity=".06" />
            <stop offset="1" stopColor="#eb234b" stopOpacity=".42" />
          </linearGradient>
          <linearGradient id="login-blue">
            <stop stopColor="#5476a6" stopOpacity=".24" />
            <stop offset=".5" stopColor="#afc2df" stopOpacity=".02" />
            <stop offset="1" stopColor="#436ba2" stopOpacity=".25" />
          </linearGradient>
        </defs>
        <g strokeWidth="1.1" stroke="url(#login-rose)">
          {Array.from({ length: 43 }, (_, i) => {
            const t = i / 42;
            return <path key={i} d={`M-20 ${218+255*t} C300 ${170+470*t} 320 ${565-200*t} 788 ${504+88*t} S1340 ${178+470*t} 1620 ${116+195*t}`} />;
          })}
        </g>
        <g strokeWidth="1.1" stroke="url(#login-blue)">
          {Array.from({ length: 24 }, (_, i) => {
            const t = i / 23;
            return <path key={i} d={`M-20 ${370+162*t} C298 ${610-260*t} 491 ${334+280*t} 852 ${504+50*t} S1460 ${463-255*t} 1620 ${285+250*t}`} />;
          })}
        </g>
      </svg>
    </div>
  );
});

export function LoginFrame({ children }: { children: ReactNode }) {
  return (
    <main className="login-frame">
      <LoginBackdrop />
      <div className="login-brand">
        <SsiLogoMark className="size-10 sm:size-11" />
        <span><span aria-hidden="true">SSI </span>Training</span>
      </div>
      {children}
    </main>
  );
}

export function LoginStatus({ loggingOut = false }: { loggingOut?: boolean }) {
  return (
    <LoginFrame>
      <div className="login-status" role="status" aria-live="polite">
        <StudyArtwork />
        <h1>
          {loggingOut ? 'Đang đăng xuất' : 'Đang đăng nhập'}
          <span className="login-dots" aria-hidden="true"><i /><i /><i /></span>
        </h1>
        <p>{loggingOut ? 'Đang kết thúc phiên làm việc của bạn' : 'Đang chuẩn bị không gian học tập của bạn'}</p>
        <div className="login-progress" aria-hidden="true" />
      </div>
    </LoginFrame>
  );
}
