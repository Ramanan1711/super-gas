'use client';

import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};

function getCurrentTimeString(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * Returns the client's local HH:MM time without causing SSR/client hydration mismatches.
 */
export function useLiveClock(ssrFallback = '--:--'): string {
  return useSyncExternalStore(
    emptySubscribe,
    getCurrentTimeString,
    () => ssrFallback
  );
}
