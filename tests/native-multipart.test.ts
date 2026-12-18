import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeMultipart } from '../src/services/nativeMultipart';
const path = '/api/courses/00000000-0000-0000-0000-000000000000/quizzes/import-preview';
test('native multipart preserves filename, type and exact binary bytes for the existing server parser', async () => {
  const bytes = new Uint8Array([80, 75, 3, 4, 0, 128, 255, 10, 13]);
  const form = new FormData();
  form.append(
    'file',
    new File([bytes], 'đề-kiểm-thử.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const p = await nativeMultipart(path, 'POST', form);
  const restored = await new Response(Buffer.from(p.bodyBase64, 'base64'), {
    headers: { 'Content-Type': p.contentType },
  }).formData();
  const f = restored.get('file');
  assert(f instanceof File);
  assert.equal(f.name, 'đề-kiểm-thử.xlsx');
  assert.deepEqual(new Uint8Array(await f.arrayBuffer()), bytes);
});
test('native multipart rejects unrelated routes, methods and oversized body', async () => {
  const form = new FormData();
  form.append('file', new File(['QA'], 'q.docx'));
  for (const [p, m] of [
    ['/api/auth/login', 'POST'],
    ['https://other.invalid/api/courses/x', 'POST'],
    [path, 'GET'],
    [path + '?other=1', 'POST'],
  ])
    await assert.rejects(() => nativeMultipart(p, m, form));
  const large = new FormData();
  large.append('file', new File([new Uint8Array(2 * 1024 * 1024)], 'big.xlsx'));
  await assert.rejects(() => nativeMultipart(path, 'POST', large), /2 MB/);
});

import { uploadMime } from '../shared/upload-file';
test('missing Android MIME is inferred only for known extensions and explicit types stay intact', () => {
  assert.equal(uploadMime('bài-làm.TXT', ''), 'text/plain');
  assert.equal(
    uploadMime('bài.docx', 'application/octet-stream'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  assert.equal(
    uploadMime('bài.xlsx', 'binary/octet-stream'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  assert.equal(uploadMime('renamed.pdf', 'application/x-msdownload'), 'application/x-msdownload');
  assert.equal(uploadMime('unknown.exe', ''), 'application/octet-stream');
});
