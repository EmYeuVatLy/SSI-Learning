import type { CourseQuiz, QuizAttempt } from '../../types/lms';
import { StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

const formatScore = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

function formatElapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes > 0 ? `${minutes} phút ${remainder} giây` : `${remainder} giây`;
}

interface QuizAttemptCardsProps {
  quiz: CourseQuiz;
  attempts: QuizAttempt[];
  visibleReviewId: string | null;
  checkingReviewId: string | null;
  onReview: (attempt: QuizAttempt) => void;
}

export function QuizAttemptCards({ quiz, attempts, visibleReviewId, checkingReviewId, onReview }: QuizAttemptCardsProps) {
  const finished = attempts.filter(attempt => attempt.status !== 'Đang làm').sort((a, b) => a.attemptNumber - b.attemptNumber);
  if (!finished.length) return null;
  return (
    <section aria-label="Kết quả từng lượt" className="space-y-3">
      <h2 className="text-lg font-bold text-[#182F4A]">Kết quả từng lượt</h2>
      <div className="ssi-quiz-attempts">
        {finished.map(attempt => (
          <article key={attempt.id} className="ssi-quiz-attempt" aria-labelledby={`quiz-attempt-title-${attempt.id}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 id={`quiz-attempt-title-${attempt.id}`}>Lượt {attempt.attemptNumber}</h3>
              <StatusTag label={attempt.status} tone={mapWorkflowTone(attempt.status)} />
            </div>
            <p className="ssi-quiz-attempt-score">
              <span>Điểm</span>
              {quiz.isHiddenScore ? <strong>Chưa công bố</strong> : attempt.score == null
                ? <strong>Chờ chấm bài</strong>
                : <strong>{formatScore.format(attempt.score)}/{formatScore.format(quiz.maxScore)}</strong>}
            </p>
            <dl>
              <div><dt>Bắt đầu</dt><dd>{attempt.startedAt}</dd></div>
              {attempt.submittedAt && <div><dt>Nộp bài</dt><dd>{attempt.submittedAt}</dd></div>}
              {attempt.elapsedSeconds != null && <div><dt>Thời gian làm bài</dt><dd>{formatElapsed(attempt.elapsedSeconds)}</dd></div>}
            </dl>
            {!quiz.isHiddenScore && attempt.score!=null && attempt.feedback && (
              <p className="whitespace-pre-wrap break-words"><strong>Nhận xét chung</strong> · {attempt.feedback}</p>
            )}
            <div className="ssi-quiz-attempt-action">
              {attempt.canReview && !quiz.isHiddenScore ? (
                <button type="button" aria-expanded={visibleReviewId === attempt.id}
                  disabled={!!checkingReviewId} onClick={() => onReview(attempt)}>
                  {checkingReviewId === attempt.id ? 'Đang kiểm tra quyền…' :
                    visibleReviewId === attempt.id ? 'Đóng xem lại' : 'Xem lại'}
                </button>
              ) : <span>Không được xem lại</span>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
