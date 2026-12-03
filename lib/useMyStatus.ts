"use client";
import { useSyncExternalStore } from "react";
import { api } from "@/components/Client";

export type MyStatus = {
  signedIn: boolean;
  role?: string;
  moderator?: boolean;
  staff?: boolean;
  tag?: "verified" | "notfound" | null;
  pending?: boolean;
  ban?: { until: string; reason: string } | null;
  unread?: number;
  staffUnread?: number;
};

// The nav, the notices bar and the pages all want this. Share one copy and one timer between them.
let state: MyStatus | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let loading = false;
const subs = new Set<() => void>();

async function load() {
  if (loading || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
  loading = true;
  try {
    state = await api<MyStatus>("/api/me/status");
    subs.forEach((f) => f());
  } catch {
    /* keep showing the last known status */
  } finally {
    loading = false;
  }
}

/** Ask for fresh numbers now, for example straight after reading your messages. */
export function refreshMyStatus() {
  void load();
}

function subscribe(cb: () => void) {
  subs.add(cb);
  if (subs.size === 1) {
    void load();
    timer = setInterval(() => void load(), 30_000);
  }
  return () => {
    subs.delete(cb);
    if (subs.size === 0 && timer) { clearInterval(timer); timer = null; }
  };
}

export function useMyStatus(): MyStatus | null {
  return useSyncExternalStore(subscribe, () => state, () => null);
}
