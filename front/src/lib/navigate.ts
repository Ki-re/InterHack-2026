// The one navigation helper, and the hooks that styles/design.css reads while the screen changes:
// `data-dir` and `.mor` on <html>, `data-enter` on #app (put there by components/shell/Stage.tsx).
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

export type Dir = "fwd" | "back" | "same";

// Landing 0, lists 1, notices 2, a conversation 2.5, alert detail 3 (D689, D697).
function depth(path: string) {
  if (path.startsWith("/dashboard/alerts/")) return 3;
  if (path.startsWith("/assistant/")) return 2.5;
  if (path === "/assistant") return 2;
  return /^\/(regional-)?dashboard/.test(path) ? 1 : 0;
}

export function direction(from: string, to: string): Dir {
  // map, table and clinics are views of one screen
  if (from === to || [from, to].every((path) => path.startsWith("/regional-dashboard"))) return "same";
  return depth(to) >= depth(from) ? "fwd" : "back";
}

/** Between the list and one of its alerts the row's number and the headline's are one element (D696). */
export function morphs(from: string, to: string) {
  const pair = (list: string, alert: string) => list === "/dashboard" && alert.startsWith("/dashboard/alerts/");
  return pair(from, to) || pair(to, from);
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
let currentPath = typeof window !== "undefined" ? window.location.pathname : "/";
let historyWatched = false;

/** Stage calls this after each navigation, so that the next `popstate` knows which way it went. */
export function rememberEntry() {
  index = window.history.state?.idx ?? 0;
  currentPath = window.location.pathname;
}

function guardViewTransitionErrors() {
  const doc = document as Document & { startViewTransition?: (cb: () => unknown) => ViewTransition };
  const orig = doc.startViewTransition;
  if (typeof orig !== "function") return;
  const noop = () => {};
  let vtSeq = 0;
  doc.startViewTransition = function safeViewTransition(callback: () => unknown) {
    const seq = ++vtSeq;
    const vt = orig.call(document, callback);
    // React Router attaches vt.finished.finally(...) without a .catch() handler (and never observes
    // vt.ready or vt.updateCallbackDone), leaving skipped-transition AbortError rejections unhandled
    // when a second navigation interrupts an active transition or runs while hidden.
    const finished = vt.finished
      .finally(() => {
        if (seq === vtSeq) document.documentElement.classList.remove("mor");
      })
      .catch(noop);
    const ready = vt.ready.catch(noop);
    const updateCallbackDone = vt.updateCallbackDone.catch(noop);
    return {
      finished,
      ready,
      updateCallbackDone,
      skipTransition: () => vt.skipTransition(),
      get types() {
        return vt.types;
      },
    } as ViewTransition;
  };
}

/** Call before the router is created: this listener has to run before the router's own. */
export function watchHistory() {
  if (historyWatched) return;
  historyWatched = true;
  // Back and Forward open a screen at its top too: without this, Chrome puts the window back after Stage has scrolled.
  window.history.scrollRestoration = "manual";
  guardViewTransitionErrors();
  rememberEntry();
  window.addEventListener("popstate", () => {
    const before = index;
    const from = currentPath;
    rememberEntry();
    const to = currentPath;
    const root = document.documentElement;
    const motion = root.classList.contains("motion");
    const bothRegional =
      from !== to && from.startsWith("/regional-dashboard") && to.startsWith("/regional-dashboard");
    root.dataset.dir = bothRegional ? "same" : index < before ? "back" : "fwd";
    root.classList.toggle("mor", motion && morphs(from, to));
  });
}

/** Whether `go()` runs a view transition: not for a replaced entry, not under reduced motion. */
export function transitions(replace: boolean, motion: boolean) {
  return !replace && motion;
}

/** Whether `to` is the address `href`, path and query. */
export function isCurrent(to: string, href: string) {
  const target = new URL(to, href);
  const here = new URL(href);
  return target.pathname + target.search === here.pathname + here.search;
}

export type GoOptions = { dir?: Dir; replace?: boolean };

export function useGo() {
  const navigate = useNavigate();
  return useCallback(
    (to: string, { dir, replace = false }: GoOptions = {}) => {
      const { href, pathname } = window.location;
      // No second entry, so that Back never does nothing, and a running transition keeps its direction.
      if (isCurrent(to, href)) return void navigate(to, { replace: true });
      const root = document.documentElement;
      const path = new URL(to, href).pathname;
      root.dataset.dir = dir ?? direction(pathname, path);
      const motion = root.classList.contains("motion");
      root.classList.toggle("mor", motion && morphs(pathname, path));
      const viewTransition = transitions(replace, motion) && entrance(pathname, path) !== null;
      void navigate(to, { replace, viewTransition });
    },
    [navigate],
  );
}
