import { useState } from 'react';
import groups from 'unicode-emoji-json/data-by-group.json';

const symbols = [
  ['Tiền tệ và dấu câu', '€£¥₫¢₹₩₿₽฿₱¤§¶©®™№ªº°‰•…¿¡«»“”‘’–—†‡※'],
  ['Chữ La-tinh', 'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿĂăĐđĨĩŨũƠơƯưŒœŠšŽž'],
  ['Chữ tiếng Việt', 'ẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴỶỸạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ'],
  ['Phân số và toán học', '¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞±×÷−√∛∞∑∏∫∂∆≈≠≡≤≥∈∉∩∪⊂⊃∅∀∃∇∠⊥²³¹⁰'],
  ['Chữ Hy Lạp', 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρςστυφχψω'],
  ['Mũi tên và ký hiệu', '←↑→↓↔↕↖↗↘↙↵⇐⇑⇒⇓⇔⇕✓✗★☆○●▲▼■□◆◇♠♣♥♦♪♫'],
];
const categories = [
  'Cảm xúc',
  'Con người',
  'Động vật và thiên nhiên',
  'Đồ ăn và thức uống',
  'Du lịch và địa điểm',
  'Hoạt động',
  'Đồ vật',
  'Biểu tượng',
  'Cờ',
];
export default function DiscussionSymbols({ emoji, insert }: { emoji: boolean; insert: (s: string) => void }) {
  const [group, setGroup] = useState(0),
    [query, setQuery] = useState(''),
    [tone, setTone] = useState('');
  const search = query.trim().toLowerCase();
  const items = emoji
    ? (search
        ? groups.flatMap((g) => g.emojis).filter((x) => x.name.includes(search) || x.emoji === search)
        : groups[group].emojis
      ).map((x) => ({
        name: x.name,
        glyph:
          tone && x.skin_tone_support
            ? x.emoji.replace(/(\p{Emoji_Modifier_Base})\uFE0F?/u, '$1' + tone)
            : x.emoji,
      }))
    : Array.from(symbols[group][1], (glyph) => ({ name: glyph, glyph }));
  return (
    <div className="space-y-2 p-3 border-b text-sm">
      <div className="flex flex-wrap gap-2">
        <select
          className="p-2 border rounded-lg max-w-full"
          aria-label="Nhóm ký hiệu"
          value={group}
          onChange={(e) => {
            setGroup(Number(e.target.value));
            setQuery('');
          }}
        >
          {(emoji ? categories : symbols.map((g) => g[0])).map((name, i) => (
            <option value={i} key={name}>
              {name}
            </option>
          ))}
        </select>
        {emoji && (
          <>
            <input
              type="search"
              aria-label="Tìm emoji"
              className="p-2 border rounded-lg min-w-0 flex-1"
              placeholder="Tên tiếng Anh hoặc emoji"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="p-2 border rounded-lg"
              aria-label="Tông da"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
            >
              {['', '🏻', '🏼', '🏽', '🏾', '🏿'].map((t) => (
                <option key={t} value={t}>
                  {'👋' + t}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <div key={group + query} className="ssi-symbols max-h-48 overflow-y-auto overscroll-contain">
        {items.map(({ name, glyph }) => (
          <button
            type="button"
            key={name}
            className="rounded-lg text-xl min-h-11 hover:bg-slate-100"
            title={name}
            onClick={() => insert(glyph)}
          >
            {glyph}
          </button>
        ))}
      </div>
      {!items.length && <p>Không tìm thấy ký hiệu.</p>}
      {emoji && (
        <p className="text-xs text-slate-600">
          Trên Windows, nhấn Win + . để mở bảng emoji hệ thống. Một số biểu tượng cần phông chữ mới.
        </p>
      )}
    </div>
  );
}
