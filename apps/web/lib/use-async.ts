"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";

export type AsyncState<T> =
  | { status: "loading"; data?: T; error?: undefined }
  | { status: "ready"; data: T; error?: undefined }
  | { status: "error"; data?: T; error: Error };

type Settled<T> = { deps: unknown[]; data?: T; error?: Error; ok: boolean };

const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

/**
 * Runs `fn` when `deps` change and keeps the last data while reloading.
 * Loading is derived from whether the settled result belongs to the current
 * deps, so no state is set synchronously inside the effect.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> & { reload: () => void } {
  const [tick, setTick] = useState(0);
  const current = [...deps, tick];
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const load = useEffectEvent(() => fn());

  useEffect(() => {
    let live = true;
    const key = current;
    load().then(
      (data) => {
        if (live) setSettled({ deps: key, data, ok: true });
      },
      (error: unknown) => {
        if (live) setSettled((prev) => ({ deps: key, data: prev?.data, error: error instanceof Error ? error : new Error(String(error)), ok: false }));
      },
    );
    return () => {
      live = false;
    };
    // The caller's deps decide when to reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, current);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = settled !== null && same(settled.deps, current);
  if (!fresh) return { status: "loading", ...(settled?.data !== undefined ? { data: settled.data } : {}), reload };
  if (settled.ok) return { status: "ready", data: settled.data as T, reload };
  return { status: "error", error: settled.error!, ...(settled.data !== undefined ? { data: settled.data } : {}), reload };
}
