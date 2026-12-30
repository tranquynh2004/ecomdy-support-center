import { useSyncExternalStore } from 'react';

let version = 0;
const listeners = new Set<() => void>();

export function changed() {
  version++;
  listeners.forEach((fn) => fn());
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Changes whenever a request changes. Use it as an effect dependency to re-read data. */
export function useRequestsVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}
