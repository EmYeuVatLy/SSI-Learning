interface QuizReviewOptionsProps {
  enabled: boolean;
  attempts: number[];
  maxAttempts: number;
  hiddenScore: boolean;
  onToggle: (enabled: boolean) => void;
  onAttemptsChange: (attempts: number[]) => void;
}

export function QuizReviewOptions({
  enabled, attempts, maxAttempts, hiddenScore, onToggle, onAttemptsChange,
}: QuizReviewOptionsProps) {
  return (
    <fieldset className="space-y-2 text-sm">
      <legend className="mb-2 font-semibold">Quyền xem lại</legend>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" disabled={hiddenScore} checked={enabled && !hiddenScore}
          onChange={event => onToggle(event.target.checked)} />
        Cho phép thực tập sinh xem lại bài
      </label>
      {hiddenScore && <p className="text-xs text-[#5B6B84]">Điểm và chi tiết bài làm đều đang ẩn.</p>}
      {enabled && !hiddenScore && (
        <>
          <div role="group" aria-label="Lượt được xem lại" className="flex flex-wrap gap-x-4 gap-y-2">
            {Array.from({ length: Math.min(10, maxAttempts) }, (_, index) => index + 1).map(number => (
              <label key={number} className="flex items-center gap-1.5">
                <input type="checkbox" checked={attempts.includes(number)}
                  onChange={event => onAttemptsChange(event.target.checked
                    ? [...attempts, number] : attempts.filter(attempt => attempt !== number))} />
                Lượt {number}
              </label>
            ))}
          </div>
          <p className="text-xs text-[#5B6B84]">Lượt được chọn sẽ mở chi tiết và đáp án sau khi có điểm.</p>
          {attempts.some(number => number < maxAttempts) &&
            <p className="text-xs text-amber-900">Học viên có thể xem đáp án trước khi bắt đầu lượt tiếp theo.</p>}
        </>
      )}
    </fieldset>
  );
}
