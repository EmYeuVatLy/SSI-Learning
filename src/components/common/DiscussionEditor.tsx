import React, { useRef, useState, useLayoutEffect } from 'react';
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Link as LinkIcon,
  Unlink,
  Strikethrough,
  Subscript,
  Superscript,
  IndentIncrease,
  IndentDecrease,
  Undo2,
  Redo2,
  Eraser,
  Highlighter,
  Type,
  ChevronDown,
  Smile,
  Palette,
  AlignLeft,
  AlignRight,
  AlignCenter,
  Radical,
  SquarePen,
} from 'lucide-react';

const SymbolsPanel = React.lazy(() => import('./DiscussionSymbols'));
const EquationPanel = React.lazy(() => import('./DiscussionMath'));
const prefix = 'SSI-RT1:';
const colors = ['#24334b', '#b91335', '#166534', '#1e40af', '#854d0e'];
const tags = new Set([
  'b',
  'strong',
  'i',
  'em',
  's',
  'strike',
  'u',
  'sub',
  'sup',
  'ol',
  'ul',
  'li',
  'a',
  'br',
  'div',
  'p',
  'blockquote',
  'h2',
  'mark',
  'span',
]);
const highlights = ['#ffffff', '#b91335', '#fef08a', '#bbf7d0', '#bfdbfe', '#111827'];
const blocks = ['h1', 'h2', 'h3', 'pre', 'p'];
const alignment = ['left', 'center', 'right'];
type Piece =
  string | [string, Piece[], string?, boolean?, { align?: string; bg?: string; block?: string; math?: boolean }?];

function colorCode(value: string) {
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
  return rgb
    ? '#' +
        rgb
          .slice(1)
          .map((n) => Number(n).toString(16).padStart(2, '0'))
          .join('')
    : value.toLowerCase();
}
function drawMath(el: HTMLElement, tex: string) {
  el.contentEditable = 'false';
  el.dataset.tex = tex;
  el.textContent = tex;
  el.title = tex;
  void import('./DiscussionMath')
    .then(({ renderEquation }) => {
      if (el.dataset.tex === tex) renderEquation(el, tex);
    })
    .catch(() => {
      /* The original formula stays readable if the chunk is unavailable. */
    });
}
function safeUrl(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : '';
  } catch {
    return '';
  }
}
// Reconstruct only permitted elements and link attributes. Never render user HTML.
function encode(parent: Node, depth = 0): Piece[] {
  if (depth > 24) return [parent.textContent || ''];
  return Array.from(parent.childNodes).map((node): Piece => {
    if (!(node instanceof HTMLElement)) return node.textContent || '';
    let tag = node.tagName.toLowerCase();
    if (tag === 'b') tag = 'strong';
    const tex = node.dataset.tex;
    if (tex && tex.length <= 500) return ['span', [tex], undefined, undefined, { math: true }];
    const children = encode(node, depth + 1);
    const color = colorCode(node.getAttribute('color') || node.style.color);
    const bg = colorCode(node.style.backgroundColor);
    const align = node.style.textAlign || node.getAttribute('align') || '';
    const block = blocks.includes(tag) && !tags.has(tag) ? tag : undefined;
    const piece: Exclude<Piece, string> = [block ? 'div' : tags.has(tag) ? tag : 'span', children];
    if (tag === 'a') {
      piece[2] = safeUrl(node.getAttribute('href') || '');
      piece[3] = node.getAttribute('target') === '_self';
    } else if (colors.includes(color)) piece[2] = color;
    if (block || highlights.includes(bg) || alignment.includes(align)) {
      piece[4] = {
        block,
        bg: highlights.includes(bg) ? bg : undefined,
        align: alignment.includes(align) ? align : undefined,
      };
    }
    return piece;
  });
}
function decode(value: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  function add(parent: Node, items: Piece[], depth: number) {
    if (depth > 25 || !Array.isArray(items)) throw Error();
    for (const item of items) {
      if (typeof item === 'string') {
        parent.appendChild(document.createTextNode(item));
        continue;
      }
      if (!Array.isArray(item) || !tags.has(item[0])) throw Error();
      const extra = item[4];
      const el = document.createElement(extra?.block && blocks.includes(extra.block) ? extra.block : item[0]);
      if (extra?.math && item[0] === 'span' && typeof item[1]?.[0] === 'string' && item[1][0].length <= 500) {
        drawMath(el, item[1][0]);
        parent.appendChild(el);
        continue;
      }
      if (extra?.align && alignment.includes(extra.align)) el.style.textAlign = extra.align;
      if (extra?.bg && highlights.includes(extra.bg)) el.style.backgroundColor = extra.bg;
      if (item[0] !== 'a' && typeof item[2] === 'string' && colors.includes(item[2])) el.style.color = item[2];
      if (el instanceof HTMLAnchorElement && typeof item[2] === 'string' && safeUrl(item[2])) {
        el.href = safeUrl(item[2]);
        el.rel = 'noopener noreferrer';
        el.target = item[3] === true ? '_self' : '_blank';
      }
      add(el, item[1], depth + 1);
      parent.appendChild(el);
    }
  }
  try {
    add(frag, JSON.parse(value.slice(prefix.length)), 0);
  } catch {
    frag.replaceChildren(document.createTextNode(value));
  }
  return frag;
}
function RichPost({ text }: { text: string }) {
  const post = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    post.current?.replaceChildren(decode(text));
  }, [text]);
  return <div ref={post} className="ssi-rich text-sm" />;
}
const tools = [
  ['In đậm', Bold, 'bold'],
  ['In nghiêng', Italic, 'italic'],
  ['Gạch chân', Underline, 'underline'],
  ['Gạch ngang', Strikethrough, 'strikeThrough'],
  ['Chỉ số dưới', Subscript, 'subscript'],
  ['Chỉ số trên', Superscript, 'superscript'],
  ['Màu chữ', Palette, 'palette'],
  ['Định dạng đoạn', Type, 'block'],
  ['Tô sáng', Highlighter, 'highlight'],
  ['Căn trái', AlignLeft, 'justifyLeft'],
  ['Căn giữa', AlignCenter, 'justifyCenter'],
  ['Căn phải', AlignRight, 'justifyRight'],
  ['Danh sách', List, 'insertUnorderedList'],
  ['Danh sách đánh số', ListOrdered, 'insertOrderedList'],
  ['Giảm thụt lề', IndentDecrease, 'outdent'],
  ['Tăng thụt lề', IndentIncrease, 'indent'],
  ['Chèn liên kết', LinkIcon, 'link'],
  ['Bỏ liên kết', Unlink, 'unlink'],
  ['Biểu tượng cảm xúc', Smile, 'emoji'],
  ['Chèn công thức', Radical, 'math'],
  ['Ký tự đặc biệt', SquarePen, 'symbols'],
  ['Xóa định dạng', Eraser, 'removeFormat'],
  ['Hoàn tác', Undo2, 'undo'],
  ['Làm lại', Redo2, 'redo'],
] as const;
export function DiscussionEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLDivElement>(null),
    saved = useRef<Range | null>(null),
    last = useRef<string | null>(null);
  const [panel, setPanel] = useState('');
  const [script, setScript] = useState('');
  const link = panel === 'link';
  const setLink = (open: boolean) => setPanel(open ? 'link' : '');
  const [newWindow, setNewWindow] = useState(true);
  const [label, setLabel] = useState(''),
    [url, setUrl] = useState('');
  useLayoutEffect(() => {
    if (last.current === value || !input.current) return;
    input.current.replaceChildren(value.startsWith(prefix) ? decode(value) : document.createTextNode(value));
    last.current = value;
  }, [value]);
  function sync() {
    const el = input.current!;
    last.current = el.textContent?.trim() ? prefix + JSON.stringify(encode(el)) : '';
    onChange(last.current);
  }
  function remember() {
    const selection = window.getSelection();
    if (selection?.rangeCount && input.current?.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      saved.current = selection.getRangeAt(0).cloneRange();
      setScript(['subscript', 'superscript'].find((cmd) => document.queryCommandState(cmd)) || '');
    }
  }
  function restore() {
    const el = input.current!;
    if (document.activeElement === el && el.contains(window.getSelection()?.anchorNode ?? null)) return;
    el.focus();
    const sel = window.getSelection()!;
    if (saved.current && el.contains(saved.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(saved.current);
    }
  }
  function command(cmd: string, arg?: string) {
    restore();
    document.execCommand(cmd, false, arg);
    sync();
    remember();
    setPanel('');
  }
  function insertMath(tex: string) {
    restore();
    const span = document.createElement('span');
    span.contentEditable = 'false';
    span.dataset.tex = tex;
    span.textContent = tex;
    document.execCommand('insertHTML', false, span.outerHTML + '&#8203;');
    input.current?.querySelectorAll<HTMLElement>('[data-tex]').forEach((el) => {
      if (!el.querySelector('math')) drawMath(el, el.dataset.tex!);
    });
    sync();
    remember();
    setPanel('');
  }
  function insertLink() {
    const href = safeUrl(url.trim());
    if (!href) return;
    restore();
    const a = document.createElement('a');
    a.href = href;
    a.target = newWindow ? '_blank' : '_self';
    a.rel = 'noopener noreferrer';
    a.textContent = label.trim() || href;
    // This fragment is created solely from a checked URL and a text node.
    document.execCommand('insertHTML', false, a.outerHTML);
    sync();
    remember();
    setLink(false);
  }
  return (
    <div
      className="rounded-xl border bg-white min-w-0"
      onKeyDown={(e) => {
        if (panel && e.key === 'Escape') {
          e.stopPropagation();
          setPanel('');
          restore();
        }
      }}
    >
      <div
        role="toolbar"
        aria-label="Định dạng bài viết"
        className="flex flex-wrap gap-1 p-2 bg-[#F5F6FA] border-b"
      >
        {tools.map(([name, Icon, cmd]) => {
          const menu = ['block', 'highlight', 'palette', 'symbols', 'emoji', 'math', 'link'].includes(cmd);
          return (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              aria-expanded={menu ? panel === cmd : undefined}
              aria-pressed={cmd === 'subscript' || cmd === 'superscript' ? script === cmd : undefined}
              className="flex items-center p-2 hover:bg-white aria-expanded:bg-white aria-pressed:bg-rose-100 aria-pressed:text-rose-800 rounded-lg"
              onMouseDown={(e) => {
                remember();
                e.preventDefault();
              }}
              onClick={() => {
                if (!menu) {
                  command(cmd);
                  return;
                }
                if (cmd === 'link') {
                  setLabel(saved.current?.toString() || '');
                  setUrl('');
                }
                setPanel(panel === cmd ? '' : cmd);
              }}
            >
              <Icon className="w-4 h-4" />
              {['block', 'highlight', 'palette'].includes(cmd) && <ChevronDown size={12} />}
            </button>
          );
        })}
      </div>
      {panel === 'block' && (
        <div className="flex flex-col items-start p-2 border-b">
          {blocks.map((block, i) => (
            <button
              type="button"
              key={block}
              className={
                'px-3 py-1 hover:bg-slate-100 rounded-lg ' +
                ['font-bold text-xl', 'font-bold text-lg', 'font-bold', 'font-mono', ''][i]
              }
              onClick={() => command('formatBlock', block)}
            >
              {['Tiêu đề lớn', 'Tiêu đề vừa', 'Tiêu đề nhỏ', 'Định dạng sẵn', 'Đoạn văn'][i]}
            </button>
          ))}
        </div>
      )}
      {(panel === 'palette' || panel === 'highlight') && (
        <div className="flex flex-wrap p-2 gap-2">
          {(panel === 'palette' ? colors : highlights).map((color, i) => {
            const label =
              panel === 'palette'
                ? ['Xanh đậm', 'Đỏ', 'Xanh lá', 'Xanh dương', 'Nâu'][i]
                : 'Nền ' + ['trắng', 'đỏ', 'vàng', 'xanh lá', 'xanh dương', 'đen'][i];
            return (
              <button
                type="button"
                key={color}
                title={label}
                aria-label={label}
                className="rounded-lg border w-9 h-9"
                style={{ backgroundColor: color }}
                onClick={() => command(panel === 'palette' ? 'foreColor' : 'hiliteColor', color)}
              />
            );
          })}
        </div>
      )}
      <React.Suspense fallback={<p className="p-3 text-sm">Đang mở công cụ…</p>}>
        {(panel === 'emoji' || panel === 'symbols') && (
          <SymbolsPanel key={panel} emoji={panel === 'emoji'} insert={(s) => command('insertText', s)} />
        )}
        {panel === 'math' && (
          <EquationPanel
            insert={insertMath}
            cancel={() => {
              setPanel('');
              restore();
            }}
          />
        )}
      </React.Suspense>
      {link && (
        <fieldset
          className="grid gap-2 p-3 text-sm bg-slate-50"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setLink(false);
              restore();
            }
          }}
        >
          <legend>Chèn liên kết</legend>
          <label>
            Văn bản hiển thị
            <input
              autoFocus
              className="block border p-2 w-full rounded-lg"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label>
            Địa chỉ HTTPS
            <input
              type="url"
              className="block border p-2 w-full rounded-lg"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <label className="flex gap-2 items-center">
            <input type="checkbox" checked={newWindow} onChange={(e) => setNewWindow(e.target.checked)} />
            Mở trong cửa sổ mới
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!safeUrl(url.trim())}
              onClick={insertLink}
              className="rounded-lg px-3 py-2 text-white bg-[#D7193F] disabled:bg-slate-500"
            >
              Tạo liên kết
            </button>
            <button
              type="button"
              onClick={() => {
                setLink(false);
                restore();
              }}
            >
              Hủy
            </button>
          </div>
        </fieldset>
      )}
      <div
        ref={input}
        role="textbox"
        aria-multiline="true"
        aria-label="Nội dung diễn đàn"
        tabIndex={0}
        contentEditable
        onInput={sync}
        onKeyUp={remember}
        onMouseUp={remember}
        onBlur={remember}
        onDrop={(e) => e.preventDefault()}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        className="ssi-rich min-h-44 p-3 text-base"
      />
      {value.length > 4000 && (
        <p role="alert" className="p-2 text-[#B91335]">
          Bài vượt giới hạn 4.000 ký tự gồm định dạng. Hãy rút ngắn hoặc bỏ bớt định dạng.
        </p>
      )}
    </div>
  );
}
function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|__[^_]+__|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^)]+\))/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('__') && part.endsWith('__')) return <u key={i}>{part.slice(2, -2)}</u>;
    if (part.startsWith('_') && part.endsWith('_')) return <em key={i}>{part.slice(1, -1)}</em>;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (link)
      return (
        <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="text-[#D7193F] underline">
          {link[1]}
        </a>
      );
    return part;
  });
}
export function DiscussionContent({ text }: { text: string }) {
  if (text.startsWith(prefix)) return <RichPost text={text} />;
  return (
    <div className="text-sm space-y-1 break-words">
      {text.split('\n').map((line, i) => (
        <p key={i} className={/^(?:- |\d+\. )/.test(line) ? 'pl-4' : ''}>
          {inline(line) || '\u00a0'}
        </p>
      ))}
    </div>
  );
}
