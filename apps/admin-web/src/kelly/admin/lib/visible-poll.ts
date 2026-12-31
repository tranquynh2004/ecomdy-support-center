import { useEffect, useRef } from 'react';
import { ApiError } from '@/lib/api-client';

export function retryAfterMs(error: unknown): number {
  if (
    error instanceof ApiError &&
    error.status === 429 &&
    error.retryAfterSeconds !== null &&
    error.retryAfterSeconds > 0
  )
    return error.retryAfterSeconds * 1_000;
  return 0;
}

export function useVisiblePoll(
  refresh: () => Promise<number | void>,
  refreshKey: unknown,
  intervalMs = 5_000,
  runOnMount = true,
): void {
  const refreshRef = useRef(refresh);
  const runRef = useRef<(() => void) | null>(null);
  const inFlight = useRef(false);
  const rerun = useRef(false);
  const retryAt = useRef(0);
  refreshRef.current = refresh;

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = (delay: number) => {
      if (!live || document.visibilityState !== 'visible') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(
        () => {
          timer = null;
          void run();
        },
        Math.max(delay, retryAt.current - Date.now(), 0),
      );
    };

    const run = async () => {
      if (!live || document.visibilityState !== 'visible') return;
      const cooldown = retryAt.current - Date.now();
      if (cooldown > 0) {
        schedule(cooldown);
        return;
      }
      if (inFlight.current) {
        rerun.current = true;
        return;
      }

      inFlight.current = true;
      rerun.current = false;
      try {
        const retryDelay = await refreshRef.current();
        if (typeof retryDelay === 'number' && retryDelay > 0)
          retryAt.current = Date.now() + retryDelay;
      } finally {
        inFlight.current = false;
        if (!live) {
          if (rerun.current) {
            rerun.current = false;
            runRef.current?.();
          }
          return;
        }
        const delay = rerun.current ? 0 : intervalMs;
        rerun.current = false;
        schedule(delay);
      }
    };

    const trigger = () => {
      void run();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (timer) clearTimeout(timer);
        timer = null;
        return;
      }
      trigger();
    };

    runRef.current = trigger;
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (runOnMount) trigger();
    else schedule(intervalMs);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (runRef.current === trigger) runRef.current = null;
    };
  }, [intervalMs, runOnMount]);

  const previousRefreshKey = useRef(refreshKey);
  useEffect(() => {
    if (Object.is(previousRefreshKey.current, refreshKey)) return;
    previousRefreshKey.current = refreshKey;
    runRef.current?.();
  }, [refreshKey]);
}
