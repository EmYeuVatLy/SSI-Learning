import { test, expect } from '@playwright/test';
import { createFixture } from '../helpers/qa.ts';
import { api } from '../helpers/qa.ts';
import { pwaServer } from '../helpers/pwa-server.ts';
test('PWA caches only static assets, opens an offline shell and retains no workspace across accounts', async ({
  browser,
}) => {
  const context = await browser.newContext(),
    page = await context.newPage();
  const f = await createFixture();
  try {
    await page.goto('/login');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(page.getByRole('status', { name: 'Cập nhật ứng dụng' })).toHaveCount(0);
    const manifest = await (await context.request.get('/manifest.webmanifest')).json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons).toHaveLength(2);
    await page.locator('#login-username').fill(f.learner.username);
    await page.locator('#login-password').fill(f.learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    const full = await context.request.get('/api/workspace');
    expect(full.status()).toBe(200);
    const cached = await page.evaluate(async () => {
      const rows: string[] = [];
      for (const name of await caches.keys())
        for (const req of await (await caches.open(name)).keys()) rows.push(new URL(req.url).pathname);
      return rows;
    });
    expect(cached).toContain('/index.html');
    expect(cached.some((p) => p.startsWith('/api/') || p.includes('/storage/'))).toBe(false);
    await context.setOffline(true);
    await page.goto('/login');
    await expect(page.getByText(/Không thể kết nối|Kết nối bị gián đoạn/).first()).toBeVisible();
    expect(await page.locator('.ssi-shell').count()).toBe(0);
    await context.setOffline(false);
    await page.reload();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    const csrf = (await context.cookies()).find((c) => c.name === 'ssi_csrf')!.value;
    expect(
      (
        await context.request.post('/api/auth/logout', {
          headers: { origin: 'http://localhost:3000', 'x-csrf-token': csrf },
        })
      ).status(),
    ).toBe(200);
    await page.goto('/login');
    await expect(page.locator('#login-username')).toBeVisible();
    await page.locator('#login-username').fill(f.peer.username);
    await page.locator('#login-password').fill(f.peer.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    const next = await (await context.request.get('/api/workspace')).json();
    expect(next.currentUser.id).toBe(f.peer.id);
    expect(next.users.every((u: { id: string }) => u.id === f.peer.id)).toBe(true);
  } finally {
    await context.close();
    await f.cleanup();
  }
});

test('waiting update respects a quiz in another tab and activates only after the saved attempt finishes', async ({
  browser,
}) => {
  const f = await createFixture(),
    server = await pwaServer(),
    context = await browser.newContext(),
    quiz = await context.newPage();
  try {
    const made = await api(f.admin, `/courses/${f.courseId}/quizzes`, 'POST', {
      title: 'QA update during quiz',
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      durationMinutes: 15,
      maxAttempts: 1,
      questions: [
        {
          questionType: 'single_choice',
          prompt: 'Đáp án A',
          options: ['A', 'B'],
          correctIndices: [0],
          points: 1,
        },
      ],
    });
    expect(made.status).toBe(201);
    await quiz.goto(server.origin + '/login');
    await quiz.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => quiz.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await quiz.locator('#login-username').fill(f.learner.username);
    await quiz.locator('#login-password').fill(f.learner.password);
    await quiz.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(quiz.locator('.ssi-shell')).toBeVisible();
    await quiz.goto(server.origin + `/hoc-vien/khoa-hoc/${f.courseId}`);
    await quiz.getByRole('tab', { name: 'Kỳ kiểm tra', exact: true }).click();
    await quiz.getByRole('button', { name: 'Mở bài kiểm tra', exact: true }).click();
    await quiz.getByRole('checkbox', { name: /Tôi đã đọc/ }).check();
    await quiz.getByRole('button', { name: /Bắt đầu làm bài/ }).click();
    await expect(
      quiz.getByRole('dialog').getByRole('button', { name: 'Nộp bài kiểm tra', exact: true }),
    ).toBeEnabled();
    const other = await context.newPage();
    await other.goto(server.origin + '/hoc-vien');
    await expect(other.locator('.ssi-shell')).toBeVisible();
    server.update();
    await other.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())!.update();
    });
    await expect
      .poll(() => other.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting))
      .toBe(true);
    await expect(other.getByRole('status', { name: 'Cập nhật ứng dụng' })).toHaveCount(0);
    await expect(
      quiz.getByRole('dialog').getByRole('button', { name: 'Nộp bài kiểm tra', exact: true }),
    ).toBeVisible();

    await quiz.getByRole('dialog').getByRole('radio', { name: 'A', exact: true }).check();
    await quiz.getByRole('dialog').getByRole('button', { name: 'Nộp bài kiểm tra', exact: true }).click();
    await quiz.getByRole('dialog').getByRole('button', { name: 'Xác nhận nộp bài', exact: true }).click();
    await expect(quiz.getByText('100/100', { exact: true })).toBeVisible();
    await quiz.getByRole('dialog').getByRole('button', { name: 'Về kỳ kiểm tra', exact: true }).click();
    await expect
      .poll(() => other.locator('meta[name="ssi-build"]').getAttribute('content'))
      .toBe('qa-generation-1');
    await expect
      .poll(() => quiz.locator('meta[name="ssi-build"]').getAttribute('content'))
      .toBe('qa-generation-1');
  } finally {
    await context.close();
    await server.close();
    await f.cleanup();
  }
});

test('a deployed rollback with no PWA config retires the worker and clears only SSI caches', async ({
  browser,
}) => {
  const context = await browser.newContext(),
    page = await context.newPage();
  try {
    await page.goto('/login');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.evaluate(async () => {
      await caches.open('unrelated-app-cache');
    });
    // The service worker fetch itself sees this origin route: imitate the old
    // deployment returning SPA HTML instead of the newer config file.
    await context.route('**/pwa-config.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>old version</title>',
      }),
    );
    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const regs = await navigator.serviceWorker.getRegistrations();
          return regs.length;
        }),
      )
      .toBe(0);
    const keys = await page.evaluate(() => caches.keys());
    expect(keys.some((k) => k.startsWith('ssi-training-static-'))).toBe(false);
    expect(keys).toContain('unrelated-app-cache');
  } finally {
    await context.close();
  }
});

test('PWA upgrades automatically without asking for confirmation or losing the session', async ({
  browser,
}) => {
  const f = await createFixture(),
    server = await pwaServer(),
    context = await browser.newContext(),
    page = await context.newPage();
  try {
    await page.goto(server.origin + '/login');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.locator('#login-username').fill(f.learner.username);
    await page.locator('#login-password').fill(f.learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();

    server.update();
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())!.update();
    });
    await expect(page.locator('meta[name=ssi-build]')).toHaveAttribute('content', 'qa-generation-1');
    await expect(page.getByRole('status', { name: 'Cập nhật ứng dụng' })).toHaveCount(0);
    await expect(page.locator('.ssi-shell')).toBeVisible();
  } finally {
    await context.close();
    await server.close();
    await f.cleanup();
  }
});

test('new visits get the latest UI without reloading another tab with unsaved input', async ({ browser }) => {
  const server = await pwaServer(),
    context = await browser.newContext();
  try {
    const draft = await context.newPage();
    await draft.goto(server.origin + '/login');
    await draft.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => draft.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const original = await draft.locator('meta[name="ssi-build"]').getAttribute('content');
    await draft.locator('#login-username').fill('unfinished');
    server.update();
    const fresh = await context.newPage();
    await fresh.goto(server.origin + '/login');
    await expect(fresh.locator('meta[name="ssi-build"]')).toHaveAttribute('content', 'qa-generation-1');
    await expect
      .poll(() => fresh.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting))
      .toBe(true);
    await expect(draft.locator('#login-username')).toHaveValue('unfinished');
    await expect(draft.locator('meta[name="ssi-build"]')).toHaveAttribute('content', original!);
    await expect(fresh.getByRole('status', { name: 'Cập nhật ứng dụng' })).toHaveCount(0);
    await draft.close();
    await expect
      .poll(() => fresh.evaluate(async () => !(await navigator.serviceWorker.getRegistration())?.waiting), {
        timeout: 20000,
      })
      .toBe(true);
  } finally {
    await context.close();
    await server.close();
  }
});
