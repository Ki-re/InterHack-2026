// Whether this tab is running the demo, and as which profile. Kept until the tab closes.
import { useSyncExternalStore } from "react";

export type DemoRole = "delegate" | "regional";

const KEY = "keepinibsa.demo";

/** Also the answer when storage is blocked: the demo then lasts until a reload. */
let current = stored();
const listeners = new Set<() => void>();

function readUrlDemo(): DemoRole | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("demo")) return null;
    const raw = url.searchParams.get("demo");
    url.searchParams.delete("demo");
    const search = url.searchParams.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${search ? `?${search}` : ""}${url.hash}`,
    );
    return raw === "delegate" || raw === "regional" ? raw : null;
  } catch {
    return null;
  }
}

function persist(role: DemoRole | null) {
  try {
    if (role) sessionStorage.setItem(KEY, role);
    else sessionStorage.removeItem(KEY);
  } catch {
    // blocked: `current` or `history.state` keeps it
  }
}

export function historyDemo(): DemoRole | null {
  if (typeof window === "undefined") return null;
  const raw = (window.history.state as { demo?: unknown } | null)?.demo;
  return raw === "delegate" || raw === "regional" ? raw : null;
}

export function markDemoHistory(role: DemoRole) {
  if (typeof window === "undefined") return;
  const state = window.history.state;
  if (state && typeof state === "object" && (state as { demo?: unknown }).demo === role) return;
  const next = state && typeof state === "object" ? { ...state, demo: role } : { demo: role };
  window.history.replaceState(next, "");
}

function stored(): DemoRole | null {
  const fromUrl = readUrlDemo();
  if (fromUrl) {
    persist(fromUrl);
    return fromUrl;
  }
  const fromHistory = historyDemo();
  if (fromHistory) {
    persist(fromHistory);
    return fromHistory;
  }
  try {
    const value = sessionStorage.getItem(KEY);
    return value === "delegate" || value === "regional" ? value : null;
  } catch {
    return null;
  }
}

function set(role: DemoRole | null) {
  if (current === role) return;
  current = role;
  persist(role);
  listeners.forEach((listener) => listener());
}

export const demoRole = () => current;
export const startDemo = (role: DemoRole) => set(role);
export const endDemo = () => set(null);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useDemoRole = () => useSyncExternalStore(subscribe, demoRole);
