import { useLayoutEffect, useRef, useState } from 'react';
import katex from 'katex';

export function renderEquation(el: HTMLElement, tex: string) {
  try {
    katex.render(tex, el, {
      output: 'mathml',
      throwOnError: true,
      trust: false,
      strict: 'error',
      maxExpand: 200,
      maxSize: 8,
    });
    return true;
  } catch {
    el.textContent = tex;
    return false;
  }
}

const library: Record<string, string[][]> = {
  'Toán tử': Array.from('+−±×÷=≠≈≡<≤>≥∞∂∇∈∉∅∩∪⊂⊆∧∨∀∃∝⊥°').map((c) => [
    c,
    c === '∅' ? '\\emptyset ' : c === '⊥' ? '\\perp ' : c,
  ]),
  'Mũi tên': Array.from('←→↑↓↔↕⇐⇒⇑⇓⇔↦↗↘↙↖').map((c) => [c, c]),
  'Chữ Hy Lạp': Array.from('αβγδεζηθικλμνξοπρςστυφχψωΓΔΘΛΞΠΣΥΦΨΩ').map((c) => [c, c]),
  'Nâng cao': [
    ['∑', '\\sum_{i=1}^{n} x_i'],
    ['∏', '\\prod_{i=1}^{n} x_i'],
    ['√', '\\sqrt{x}'],
    ['ⁿ√', '\\sqrt[n]{x}'],
    ['∫', '\\int_a^b f(x)\\,dx'],
    ['∬', '\\iint_D f\\,dA'],
    ['∭', '\\iiint_V f\\,dV'],
    ['∮', '\\oint_C f\\,dz'],
    ['( )', '\\left(x\\right)'],
    ['[ ]', '\\left[x\\right]'],
    ['{ }', '\\left\\{x\\right\\}'],
    ['Ma trận', '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}'],
    ['a/b', '\\frac{a}{b}'],
    ['x̄', '\\overline{x}'],
    ['Tổ hợp', '\\binom{n}{k}'],
    ['x²', 'x^{2}'],
    ['xₙ', 'x_{n}'],
  ],
};

export default function DiscussionMath({ insert, cancel }: { insert: (tex: string) => void; cancel: () => void }) {
  const [tab, setTab] = useState('Toán tử'),
    [tex, setTex] = useState(''),
    [valid, setValid] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null),
    preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = preview.current!;
    if (!tex.trim()) {
      el.textContent = 'Xem trước công thức';
      setValid(false);
      return;
    }
    const ok = renderEquation(el, tex);
    if (!ok) el.textContent = 'Kiểm tra cú pháp công thức.';
    setValid(ok);
  }, [tex]);
  function add(token: string) {
    const el = input.current!;
    if (el.value.length + token.length - (el.selectionEnd - el.selectionStart) > 500) return;
    el.setRangeText(token, el.selectionStart, el.selectionEnd, 'end');
    setTex(el.value);
    el.focus();
  }
  return (
    <fieldset className="p-3 space-y-2 border-b min-w-0 text-sm">
      <legend className="font-semibold">Soạn công thức</legend>
      <div className="flex flex-wrap gap-1">
        {Object.keys(library).map((title) => (
          <button
            type="button"
            key={title}
            aria-pressed={tab === title}
            onClick={() => setTab(title)}
            className="p-2 rounded-lg aria-pressed:bg-rose-50 aria-pressed:text-rose-800"
          >
            {title}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {library[tab].map(([label, value]) => (
          <button
            type="button"
            key={label}
            title={value}
            className="min-w-10 min-h-10 p-1 border rounded-lg text-lg hover:bg-slate-50"
            onClick={() => add(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="block">
        Công thức TeX
        <textarea
          ref={input}
          autoFocus
          rows={2}
          maxLength={500}
          value={tex}
          onChange={(e) => setTex(e.target.value)}
          className="w-full block rounded-xl border p-2 font-mono"
          placeholder="x^2 + y^2 = z^2"
        />
      </label>
      <div
        ref={preview}
        aria-live="polite"
        className="p-3 text-center bg-slate-50 rounded-xl overflow-auto max-h-44 text-base"
      />
      <button
        type="button"
        disabled={!valid}
        className="px-3 py-2 rounded-lg bg-[#D7193F] disabled:bg-slate-500 text-white"
        onClick={() => insert(tex.trim())}
      >
        Lưu công thức
      </button>
      <button type="button" className="px-3 py-2" onClick={cancel}>
        Hủy
      </button>
    </fieldset>
  );
}
