import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from './apiClient';
import type { QuizAttempt } from '../types/lms';

function pendingEvent(attemptId: string, eventId?: string | null) {
  const key = 'ssi-quiz-exit:' + attemptId;
  try {
    if (eventId === null) sessionStorage.removeItem(key);
    else if (eventId) sessionStorage.setItem(key, eventId);
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useQuizFullscreen(attempt: QuizAttempt | undefined, onClosed: () => Promise<boolean>) {
  const id = attempt?.id;
  const running = attempt?.status === 'Đang làm';
  const serverCount = attempt?.fullscreenExits ?? 0;
  const [event, setEvent] = useState<{attemptId: string; eventId: string} | null>(null);
  const [ack, setAck] = useState<{attemptId:string; exits:number; closed:boolean} | null>(null);
  const [full, setFull] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const armed = useRef(false);
  const ignoreExit = useRef(false);
  const closed = useRef(onClosed);
  closed.current = onClosed;

  const count = Math.max(serverCount, ack?.attemptId === id ? ack?.exits ?? 0 : 0);
  const finalized = !!ack && ack.attemptId === id && ack.closed;
  const needsSync = !!event && event.attemptId === id;

  useEffect(() => () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  const sync = useCallback(async (attemptId: string, eventId: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSyncing(true);
    setError('');
    try {
      const result = await apiClient.recordQuizFullscreenExit(attemptId, eventId);
      pendingEvent(attemptId, null);
      setEvent(current => current?.eventId === eventId ? null : current);
      const isClosed = result.status !== 'Đang làm';
      setAck({ attemptId, exits: result.exitCount, closed: isClosed });
      if (isClosed && !(await closed.current())) {
        setError('Máy chủ đã chốt lượt thi. Hãy tải lại biên nhận.');
      }
    } catch {
      setError('Chưa xác nhận được lần thoát toàn màn hình. Hãy thử đồng bộ lại.');
    } finally {
      inFlight.current = false;
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    armed.current = running && !!document.fullscreenElement;
    setFull(!!document.fullscreenElement);
    if (!id || !running) {
      if (id) pendingEvent(id, null);
      return;
    }
    ignoreExit.current = false;
    const pending = pendingEvent(id);
    if (pending) {
      setEvent({ attemptId: id, eventId: pending });
      void sync(id, pending);
    }
    const onChange = () => {
      const isFull = !!document.fullscreenElement;
      setFull(isFull);
      if (isFull) {
        armed.current = true;
        return;
      }
      if (!armed.current || ignoreExit.current) return;
      armed.current = false;
      const eventId = pendingEvent(id) ?? crypto.randomUUID();
      pendingEvent(id, eventId);
      setEvent({ attemptId: id, eventId });
      void sync(id, eventId);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      armed.current = false;
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, [id, running, sync]);

  function enter() {
    if (document.fullscreenElement) return;
    if (!document.documentElement.requestFullscreen) {
      setError('Thiết bị chưa bật được chế độ toàn màn hình.');
      return;
    }
    ignoreExit.current = false;
    setError('');
    void document.documentElement.requestFullscreen().catch(() => {
      setError('Thiết bị chưa bật được chế độ toàn màn hình.');
    });
  }

  function leave() {
    ignoreExit.current = true;
    armed.current = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }

  return {
    count, full, error, syncing, finalized, needsSync, enter, leave,
    locked: running && (needsSync || !!finalized || (count > 0 && !full)),
    retry: () => { if (event && event.attemptId === id) void sync(event.attemptId, event.eventId); },
  };
}
