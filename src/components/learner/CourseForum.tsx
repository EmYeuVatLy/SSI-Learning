import {ask} from '../common/Feedback';
import React, { useState } from 'react';
import { ArrowLeft, MessageSquare, Star, X } from 'lucide-react';
import { DiscussionEditor, DiscussionContent } from '../common/DiscussionEditor';
import { Panel, Modal } from '../common/UiPrimitives';
import { apiClient } from '../../services/apiClient';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import type { LmsStoreState, Course, DiscussionPostRow as Post } from '../../types/lms';

const primary = 'px-4 py-2 rounded-xl text-white bg-[#D7193F] font-semibold text-sm disabled:bg-slate-500';
const secondary = 'px-3 py-2 rounded-xl text-sm border font-medium hover:bg-slate-50';
type Props = {
  state: LmsStoreState;
  course: Course;
  onRunMutation: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
  download: (id?: string | null, name?: string) => Promise<void>;
};
function author(p?: Post) {
  return p?.authorName || 'Thành viên khóa học';
}
function Byline({ post }: { post?: Post }) {
  const name = author(post);
  return (
    <div className="flex gap-2 items-center min-w-0">
      <span
        aria-hidden="true"
        className="inline-grid place-items-center bg-indigo-50 text-indigo-800 w-8 h-8 rounded-full font-semibold shrink-0"
      >
        {name.trim().split(' ').at(-1)?.[0]}
      </span>
      <div className="text-sm break-words min-w-0">
        <strong>{name}</strong>
        <div className="text-xs text-slate-600">{post && formatVnDateTime(post.createdAt)}</div>
      </div>
    </div>
  );
}
export function CourseForum({ state, course, onRunMutation, download }: Props) {
  const [selected, select] = useState(''),
    [parentId, reply] = useState(''),
    [quick, setQuick] = useState('');
  const [threadTitle, setThreadTitle] = useState(''),
    [threadBody, setThreadBody] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null),
    [posting, setPosting] = useState(false),
    [forumOpen, setForumOpen] = useState(false);
  const threads = state.discussionThreads
    .filter((t) => t.courseId === course.id)
    .sort((a, b) => Number(b.starred) - Number(a.starred));
  const grouped = new Map<string, Post[]>();
  for (const p of state.discussionPosts) {
    if (!grouped.has(p.threadId)) grouped.set(p.threadId, []);
    grouped.get(p.threadId)!.push(p);
  }
  const topic = threads.find((t) => t.id === selected);
  const posts = grouped.get(selected) ?? [],
    parent = posts.find((p) => p.id === parentId);
  function reset() {
    setThreadTitle('');
    setThreadBody('');
    setQuick('');
    setAttachment(null);
    setForumOpen(false);
    reply('');
  }
  function cancel() {
    if (!posting) reset();
  }
  function confirmLeave() {
    return (
      (!quick.trim() && !threadBody.trim() && !attachment && !threadTitle.trim()) ||
      ask({title:'Bỏ phản hồi này?',message:'Nội dung bạn đang viết sẽ bị mất và chưa được đăng lên thảo luận.',cancelLabel:'Tiếp tục viết',confirmLabel:'Bỏ phản hồi'})
    );
  }
  async function send(advanced: boolean) {
    if (posting || (parentId && !parent)) return;
    const body = (advanced ? threadBody : quick).trim();
    if (!body || body.length > 4000) return;
    setPosting(true);
    try {
      const ok = await onRunMutation(
        async () => {
          const uploaded =
            advanced && attachment
              ? await apiClient.uploadPrivateFile(attachment, {
                  entityType: 'discussion',
                  entityId: course.id,
                  courseId: course.id,
                })
              : null;
          const attachmentId = uploaded?.fileId;
          if (parent && topic)
            await apiClient.replyDiscussion(topic.id, body, {
              parentId: parent.id,
              title: threadTitle.trim() || undefined,
              attachmentId,
            });
          else
            await apiClient.createDiscussion({
              courseId: course.id,
              title: threadTitle.trim(),
              body,
              attachmentId,
            });
        },
        parent ? 'Đã gửi phản hồi.' : 'Đã đăng chủ đề thảo luận mới.',
      );
      if (ok) reset();
    } finally {
      setPosting(false);
    }
  }
  const positions = new Map(posts.map((p, i) => [p.id, i + 1]));
  const root = posts[0];
  const children = new Map<string, Post[]>();
  for (const p of posts.slice(1)) {
    const id = p.parentId || root.id;
    if (!children.has(id)) children.set(id, []);
    children.get(id)!.push(p);
  }
  const rows: { post: Post; depth: number; to?: Post }[] = [];
  const stack = root ? [{ post: root, depth: 0, to: undefined as Post | undefined }] : [];
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    for (const child of [...(children.get(row.post.id) ?? [])].reverse())
      stack.push({ post: child, depth: row.depth + 1, to: row.post });
  }
  return (
    <Panel className="p-5 space-y-4 min-w-0">
      <div className="flex items-center justify-between flex-wrap gap-2">
        {topic ? (
          <button
            type="button"
            className={secondary + ' flex gap-2 items-center'}
            disabled={posting}
            onClick={async () => {
              if (await confirmLeave()) {
                reset();
                select('');
              }
            }}
          >
            <ArrowLeft size={16} />
            Tất cả thảo luận
          </button>
        ) : (
          <>
            <h2 className="flex gap-2 items-center text-lg font-semibold">
              <MessageSquare size={20} />
              Thảo luận &amp; Hỏi đáp trong khóa ({threads.length})
            </h2>
            <button type="button" onClick={() => setForumOpen(true)} className={primary}>
              <span aria-hidden="true">+</span> Tạo diễn đàn
            </button>
          </>
        )}
      </div>
      <Modal open={forumOpen} onClose={cancel} title={parent ? 'Nâng cao' : 'Tạo diễn đàn'} maxWidth="max-w-3xl">
        <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] space-y-2.5">
          <input
            type="text"
            value={threadTitle}
            onChange={(e) => setThreadTitle(e.target.value)}
            aria-label={parent ? 'Tiêu đề phản hồi' : 'Tiêu đề thảo luận'}
            maxLength={160}
            placeholder={parent ? 'Tiêu đề phản hồi' : 'Tiêu đề câu hỏi hoặc chủ đề thảo luận...'}
            className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
          />
          <DiscussionEditor value={threadBody} onChange={setThreadBody} />
          <fieldset className="text-xs space-y-2" disabled={posting}>
            <legend>Đính kèm một tệp cho thành viên khóa học · tối đa 15 MB</legend>
            <div className="flex flex-wrap gap-2">
              {[
                ['Ảnh', 'image/jpeg,image/png'],
                ['Tài liệu', '.pdf,.doc,.docx,.xlsx,.txt,.csv'],
                ['Âm thanh', 'audio/mpeg,audio/mp4,audio/wav,audio/webm,audio/ogg,audio/x-m4a'],
                ['Video', 'video/mp4,video/webm,video/quicktime'],
                ['Ghi âm', 'audio/*'],
                ['Quay video', 'video/*'],
              ].map(([name, accept]) => (
                <label key={name} className="cursor-pointer p-3 border rounded-lg bg-white focus-within:ring-2">
                  {name}
                  <input
                    className="sr-only"
                    type="file"
                    accept={accept}
                    capture={name === 'Ghi âm' ? 'user' : name === 'Quay video' ? 'environment' : undefined}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setAttachment(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="text-[#5B6B84]">
              Ghi âm và quay video tùy thiết bị. Có thể chọn tệp MP3, M4A, WAV, WebM, MP4 hoặc MOV có sẵn.
            </p>
            {attachment && (
              <div className="flex gap-3 items-center justify-between rounded-xl p-2 border bg-white">
                <span className="break-all">{attachment.name}</span>{' '}
                <button
                  type="button"
                  aria-label="Bỏ tệp đính kèm"
                  className="text-[#B91335] p-2 shrink-0 rounded-lg hover:bg-rose-50"
                  onClick={() => setAttachment(null)}
                >
                  <X size={18} />
                </button>
                {(attachment.size > 15728640 || !attachment.size) && (
                  <p role="alert">Chọn tệp có dữ liệu và dung lượng tối đa 15 MB.</p>
                )}
              </div>
            )}
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondary} disabled={posting} onClick={cancel}>
              Hủy bỏ
            </button>
            <button
              type="button"
              className={primary}
              disabled={
                posting ||
                (!parent && threadTitle.trim().length < 3) ||
                !threadBody.trim() ||
                threadBody.length > 4000 ||
                (!!attachment && (!attachment.size || attachment.size > 15728640))
              }
              onClick={() => void send(true)}
            >
              {parent ? 'Gửi phản hồi' : 'Gửi bài viết lên diễn đàn'}
            </button>
          </div>
        </div>
      </Modal>
      {!topic ? (
        <div className="divide-y divide-slate-200">
          <div className="hidden lg:grid grid-cols-[minmax(0,2fr)_1fr_1fr_5rem] gap-4 p-3 text-xs font-semibold text-slate-600">
            <span>Thảo luận</span>
            <span>Người khởi tạo</span>
            <span>Bài viết gần nhất</span>
            <span>Phản hồi</span>
          </div>
          {!threads.length && <p className="text-sm text-slate-600 py-4">Chưa có chủ đề thảo luận.</p>}
          {threads.map((t) => {
            const list = grouped.get(t.id) ?? [];
            return (
              <div
                key={t.id}
                className="grid lg:grid-cols-[minmax(0,2fr)_1fr_1fr_5rem] gap-3 lg:gap-4 items-center py-4 lg:px-3"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    className="p-2"
                    aria-pressed={!!t.starred}
                    aria-label={'Đánh dấu ' + t.title}
                    onClick={() => void onRunMutation(() => apiClient.starDiscussion(t.id, !t.starred))}
                  >
                    <Star size={17} fill={t.starred ? '#fbbf24' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className="font-semibold text-left text-[#B91335] hover:underline break-words min-w-0"
                    onClick={() => select(t.id)}
                  >
                    {t.title}
                  </button>
                </div>
                <div>
                  <p className="lg:hidden text-xs text-slate-600">Người khởi tạo</p>
                  <Byline post={list[0]} />
                </div>
                <div>
                  <p className="lg:hidden text-xs text-slate-600">Bài viết gần nhất</p>
                  <Byline post={list.at(-1)} />
                </div>
                <span className="text-sm font-semibold">
                  {Math.max(0, list.length - 1)}
                  <span className="lg:hidden"> phản hồi</span>
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <section aria-label="Chi tiết thảo luận">
          <h2 className="font-semibold text-xl mb-4 break-words">{topic.title}</h2>
          {rows.map(({ post: p, to, depth }) => (
            <article
              key={p.id}
              id={'post-' + p.id}
              tabIndex={-1}
              className={
                'relative mb-3 p-3 border rounded-xl bg-white min-w-0 ' +
                (depth ? 'border-l-4 border-l-indigo-200' : '')
              }
              style={{ marginInlineStart: Math.min(depth, 5) * 3 + '%' }}
            >
              <div className="flex justify-between gap-2">
                <Byline post={p} />
                <span className="text-xs text-slate-500">#{positions.get(p.id)}</span>
              </div>
              {to && (
                <button
                  type="button"
                  className="text-xs text-indigo-800 mt-2 hover:underline"
                  onClick={() => {
                    const el = document.getElementById('post-' + to.id);
                    el?.focus();
                    el?.scrollIntoView({ block: 'center' });
                  }}
                >
                  ↳ Phản hồi {author(to)} · #{positions.get(to.id)}
                </button>
              )}
              {p.title && <h3 className="font-semibold break-words mt-3">{p.title}</h3>}
              <div className="my-3">
                <DiscussionContent text={p.body} />
              </div>
              {p.attachmentId && (
                <button
                  type="button"
                  className="text-sm underline text-[#B91335] break-all"
                  onClick={() => void download(p.attachmentId)}
                >
                  Tải tệp ·{' '}
                  {state.fileObjects.find((f) => f.id === p.attachmentId)?.originalName || 'Tệp thảo luận'}
                </button>
              )}
              {parentId !== p.id ? (
                <div className="text-right">
                  <button
                    type="button"
                    disabled={posting}
                    className={secondary}
                    onClick={async () => {
                      if (await confirmLeave()) {
                        reset();
                        reply(p.id);
                      }
                    }}
                  >
                    Phản hồi
                  </button>
                </div>
              ) : (
                !forumOpen && (
                  <div className="space-y-2">
                    <textarea
                      autoFocus
                      aria-label="Nội dung phản hồi"
                      placeholder="Viết câu trả lời của bạn…"
                      rows={3}
                      className="border rounded-xl p-3 w-full"
                      value={quick}
                      maxLength={4000}
                      onChange={(e) => setQuick(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={primary}
                        onClick={() => void send(false)}
                        disabled={!quick.trim() || posting}
                      >
                        Gửi phản hồi
                      </button>
                      <button type="button" className={secondary} disabled={posting} onClick={cancel}>
                        Hủy bỏ
                      </button>
                      <button
                        type="button"
                        className="ml-auto p-2 text-sm font-semibold text-indigo-800"
                        disabled={posting}
                        onClick={() => {
                          setThreadBody(quick);
                          setForumOpen(true);
                        }}
                      >
                        Nâng cao
                      </button>
                    </div>
                  </div>
                )
              )}
            </article>
          ))}
        </section>
      )}
    </Panel>
  );
}
