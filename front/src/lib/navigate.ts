// The one navigation helper, and the hooks that styles/design.css reads while the screen changes:
// `data-dir` and `.mor` on <html>, `data-enter` on #app (put there by components/shell/Stage.tsx).
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

export type Dir = "fwd" | "back" | "same";

// Landing 0, lists 1, assistant 2, alert detail 3.
function depth(path: string) {
  if (path.startsWith("/dashboard/alerts/")) return 3;
  if (path.startsWith("/assistant")) return 2;
  return /^\/(regional-)?dashboard/.test(path) ? 1 : 0;
}

export function direction(from: string, to: string): Dir {
  if (from === to) return "same";
  return depth(to) >= depth(from) ? "fwd" : "back";
}

/** Value of `data-enter` after moving between two paths, or null when the screen stays. */
export function entrance(from: string | undefined, to: string): "" | "back" | null {
  const screen = (path?: string) => (path === "/demo" ? "/" : path);
  if (screen(from) === screen(to)) return null;
  return from?.startsWith("/dashboard/alerts/") && to === "/dashboard" ? "back" : "";
}

/** Call first in every handler that mounts rows without a route change, so they do not play the entrance again. */
export function endEntrance() {
  document.getElementById("app")?.removeAttribute("data-enter");
}

let index = 0;

/** Stage calls this after each navigation, so that the next `popstate` knows which way it went. */
export function rememberEntry() {
  index = window.history.state?.idx ?? 0;
}

/** Call before the router is created: this listener has to run before the router's own. */
export function watchHistory() {
  rememberEntry();
  window.addEventListener("popstate", () => {
    const before = index;
    rememberEntry();
    document.documentElement.dataset.dir = index < before ? "back" : "fwd";
  });
}

/** Whether `go()` runs a view transition: not for a replaced entry, not under reduced motion. */
export function transitions(replace: boolean, motion: boolean) {
  return !replace && motion;
}

export type GoOptions = { dir?: Dir; morph?: boolean; replace?: boolean };

export function useGo() {
  const navigate = useNavigate();
  return useCallback(
    (to: string, { dir, morph = false, replace = false }: GoOptions = {}) => {
      const root = document.documentElement;
      const target = new URL(to, window.location.href).pathname;
      root.dataset.dir = dir ?? direction(window.location.pathname, target);
      const motion = root.classList.contains("motion");
      root.classList.toggle("mor", morph && motion);
      void navigate(to, { replace, viewTransition: transitions(replace, motion) });
    },
    [navigate],
  );
}
