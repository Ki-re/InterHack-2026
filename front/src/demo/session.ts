// Whether this tab is running the demo, and as which profile. Kept until the tab closes.
import { useSyncExternalStore } from "react";

export type DemoRole = "delegate" | "regional";

const KEY = "keepinibsa.demo";

/** Also the answer when storage is blocked: the demo then lasts until a reload. */
let current = stored();
const listeners = new Set<() => void>();

function stored(): DemoRole | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return value === "delegate" || value === "regional" ? value : null;
  } catch {
    return null;
  }
}

function set(role: DemoRole | null) {
  current = role;
  try {
    if (role) sessionStorage.setItem(KEY, role);
    else sessionStorage.removeItem(KEY);
  } catch {
    // blocked: `current` keeps it
  }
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
