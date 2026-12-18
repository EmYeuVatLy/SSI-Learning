import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export function PasswordInput({ className = '', disabled, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  const label = visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu';

  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} disabled={disabled} className={`${className} pr-12`} />
      <button
        type="button"
        aria-label={label}
        aria-controls={props.id}
        aria-pressed={visible}
        title={label}
        disabled={disabled}
        onClick={() => setVisible((current) => !current)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[#5B6B84] hover:text-[#D7193F] focus-visible:outline-2 focus-visible:outline-[#D7193F] disabled:opacity-40"
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
