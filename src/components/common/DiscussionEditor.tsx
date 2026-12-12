import React, { useRef } from "react";
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Link as LinkIcon,
} from "lucide-react";

export function DiscussionEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const insert = (before: string, after = "", placeholder = "Nội dung") => {
    const el = input.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    onChange(
      value.slice(0, start) + before + selected + after + value.slice(end),
    );
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        start + before.length,
        start + before.length + selected.length,
      );
    });
  };
  return (
    <div className="rounded-xl border border-[#E4E8F0] overflow-hidden bg-white">
      <div
        className="flex gap-1 p-2 border-b bg-[#F5F6FA]"
        role="toolbar"
        aria-label="Định dạng bài viết"
      >
        {[
          { label: "In đậm", icon: Bold, before: "**", after: "**" },
          { label: "In nghiêng", icon: Italic, before: "_", after: "_" },
          { label: "Gạch chân", icon: Underline, before: "__", after: "__" },
          { label: "Danh sách", icon: List, before: "\n- ", after: "" },
          {
            label: "Danh sách đánh số",
            icon: ListOrdered,
            before: "\n1. ",
            after: "",
          },
          {
            label: "Chèn liên kết",
            icon: LinkIcon,
            before: "[",
            after: "](https://example.com)",
          },
        ].map((tool) => (
          <button
            key={tool.label}
            type="button"
            aria-label={tool.label}
            title={tool.label}
            onClick={() => insert(tool.before, tool.after)}
            className="p-2 rounded-lg hover:bg-white text-[#24334B]"
          >
            <tool.icon className="w-4 h-4" />
          </button>
        ))}
      </div>
      <textarea
        ref={input}
        aria-label="Nội dung diễn đàn"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={8}
        className="w-full p-3 text-sm outline-none resize-y"
        placeholder="Nội dung chi tiết..."
      />
      {value && (
        <div className="p-3 border-t">
          <div className="text-xs text-[#5B6B84] mb-2">Xem trước</div>
          <DiscussionContent text={value} />
        </div>
      )}
    </div>
  );
}
function inline(text: string): React.ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|__[^_]+__|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^)]+\))/g)
    .map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**"))
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      if (part.startsWith("__") && part.endsWith("__"))
        return <u key={i}>{part.slice(2, -2)}</u>;
      if (part.startsWith("_") && part.endsWith("_"))
        return <em key={i}>{part.slice(1, -1)}</em>;
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (link)
        return (
          <a
            key={i}
            href={link[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#D7193F] underline"
          >
            {link[1]}
          </a>
        );
      return part;
    });
}
export function DiscussionContent({ text }: { text: string }) {
  return (
    <div className="text-sm space-y-1 break-words">
      {text.split("\n").map((line, i) => (
        <p key={i} className={/^(?:- |\d+\. )/.test(line) ? "pl-4" : ""}>
          {inline(line) || "\u00a0"}
        </p>
      ))}
    </div>
  );
}
