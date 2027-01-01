import { expect, type Page } from "@playwright/test";

import type { ApiMock } from "./api";

const RAW_KEY_RE =
  /\b(?:app|demo|login|landing|dashboard|risk|churn_type|customer_value|ai|modal|form|dismiss|changelog|ccaa|time|notification|audio|regional_dashboard|ui)\.[a-z][a-z0-9_]*/g;

const INTERNAL_EXACT = new Set([
  "/",
  "/demo",
  "/login",
  "/dashboard",
  "/assistant",
  "/regional-dashboard",
  "/regional-dashboard/table",
  "/regional-dashboard/clinics",
]);

const LANDING_HASHES = new Set([
  "#landing",
  "#landing-2",
  "#landing-3",
  "#landing-4",
  "#how",
  "#models",
  "#team",
]);

const ALLOWED_EXTERNAL = new Set([
  "https://github.com/Ki-re",
  "https://github.com/Yearsuck",
  "https://github.com/Alvaroost8",
  "https://github.com/Ki-re/InterHack-2026",
  "https://github.com/Ki-re/InterHack-2026/",
]);

export function isValidHref(href: string, baseURL: string): boolean {
  if (!href) return false;
  if (href.startsWith("#")) return LANDING_HASHES.has(href);
  let url: URL;
  try {
    url = new URL(href, baseURL);
  } catch {
    return false;
  }
  const baseOrigin = new URL(baseURL).origin;
  if (url.origin !== baseOrigin) {
    return ALLOWED_EXTERNAL.has(url.href);
  }
  if (url.pathname === "/" && url.hash) {
    return LANDING_HASHES.has(url.hash);
  }
  return (
    INTERNAL_EXACT.has(url.pathname) ||
    /^\/dashboard\/alerts\/[^/]+$/.test(url.pathname) ||
    /^\/assistant\/[^/]+$/.test(url.pathname)
  );
}

export type LayoutReport = {
  scrollWidth: number;
  innerWidth: number;
  clipped: string[];
  unreachable: string[];
  smallTargets: string[];
  rawKeys: string[];
  hrefs: string[];
};

export async function inspectLayout(page: Page): Promise<LayoutReport> {
  return page.evaluate((rawKeySource) => {
    const rawKeyRe = new RegExp(rawKeySource, "g");
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;

    const isShown = (el: Element): boolean => {
      if (el.closest("[inert], [aria-hidden='true'], .sr")) return false;
      const closedDrawer = el.closest("#dr:not(.open), #scrim:not(.open)");
      if (closedDrawer) return false;
      const closedDetails = el.closest("details:not([open])");
      if (closedDetails && !el.closest("summary")) return false;
      let cur: Element | null = el;
      while (cur && cur.nodeType === Node.ELEMENT_NODE) {
        const cs = getComputedStyle(cur);
        if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) {
          return false;
        }
        cur = cur.parentElement;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    };

    const describe = (el: Element) => {
      const id = el.id ? `#${el.id}` : "";
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };

    const hasDirectText = (el: Element) =>
      [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());

    const clipped: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      if (!isShown(el) || !hasDirectText(el)) continue;
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (
        cs.overflowX === "hidden" &&
        cs.textOverflow !== "ellipsis" &&
        el.scrollWidth > el.clientWidth + 2
      ) {
        clipped.push(`${describe(el)} h-clip (${el.scrollWidth}>${el.clientWidth})`);
      }
      if (cs.overflowY === "hidden" && el.scrollHeight > el.clientHeight + 2) {
        clipped.push(`${describe(el)} v-clip (${el.scrollHeight}>${el.clientHeight})`);
      }
      if (!el.closest(".lst") && (rect.right > vw + 2 || rect.left < -2)) {
        clipped.push(`${describe(el)} off-x (${Math.round(rect.left)}..${Math.round(rect.right)}/${vw})`);
      }
    }

    const smallTargets: string[] = [];
    const unreachable: string[] = [];
    const targetSelector = "a, button, summary, input, select, textarea, [role='button'], [role='tab'], [role='radio']";
    for (const el of document.querySelectorAll(targetSelector)) {
      if ((el as HTMLInputElement).disabled) continue;
      // Inputs hidden visually inside segmented/radio labels share hit area with their enclosing label
      if (el.tagName === "INPUT" && el.closest("label")) {
        const label = el.closest("label")!;
        if (!isShown(label)) continue;
        const lr = label.getBoundingClientRect();
        if (lr.width < 24 || lr.height < 24) {
          smallTargets.push(`${describe(label)} (${Math.round(lr.width)}x${Math.round(lr.height)})`);
        }
        continue;
      }
      if (!isShown(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) {
        smallTargets.push(`${describe(el)} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      }

      // Confirm button/link is horizontally within screen (or scrollable container) and vertically reachable
      const hScrollable = el.closest(".lst");
      if (!hScrollable && (rect.right > vw + 2 || rect.left < -2)) {
        unreachable.push(`${describe(el)} x=${Math.round(rect.left)}..${Math.round(rect.right)}`);
      }
      let scrollParent: Element | null = el.parentElement;
      let trappedY = false;
      while (scrollParent && scrollParent !== document.documentElement) {
        const pcs = getComputedStyle(scrollParent);
        if (
          (pcs.overflowY === "auto" || pcs.overflowY === "scroll") &&
          scrollParent.scrollHeight > scrollParent.clientHeight + 2
        ) {
          // Element lives inside a scrollable container and is reachable by scrolling it.
          break;
        }
        if (pcs.overflowY === "hidden" && scrollParent.scrollHeight <= scrollParent.clientHeight + 2) {
          const pr = scrollParent.getBoundingClientRect();
          if (rect.bottom > pr.bottom + 2 || rect.top < pr.top - 2) {
            trappedY = true;
            break;
          }
        }
        scrollParent = scrollParent.parentElement;
      }
      const inDoc = rect.bottom <= Math.max(vh, document.documentElement.scrollHeight) + 2;
      if (trappedY || (!scrollParent && !inDoc)) {
        unreachable.push(`${describe(el)} y-trapped`);
      }
    }

    const rawSet = new Set<string>();
    const bodyText = document.body.innerText ?? "";
    for (const m of bodyText.matchAll(rawKeyRe)) rawSet.add(m[0]);
    for (const el of document.querySelectorAll("[aria-label], [title], [placeholder], img[alt]")) {
      if (!isShown(el)) continue;
      for (const attr of ["aria-label", "title", "placeholder", "alt"]) {
        const val = el.getAttribute(attr);
        if (!val) continue;
        for (const m of val.matchAll(rawKeyRe)) rawSet.add(`${attr}:${m[0]}`);
      }
    }

    const hrefs = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") ?? "");

    return {
      scrollWidth,
      innerWidth: vw,
      clipped: [...new Set(clipped)],
      unreachable: [...new Set(unreachable)],
      smallTargets: [...new Set(smallTargets)],
      rawKeys: [...rawSet],
      hrefs,
    };
  }, RAW_KEY_RE.source);
}

export async function checkLayout(
  page: Page,
  baseURL: string,
  options?: { api?: ApiMock; pageErrors?: string[]; allowApi?: boolean },
) {
  const report = await inspectLayout(page);

  expect(report.scrollWidth, `horizontal overflow ${report.scrollWidth} > ${report.innerWidth}`).toBeLessThanOrEqual(
    report.innerWidth,
  );
  expect(report.clipped, "clipped visible text").toEqual([]);
  expect(report.unreachable, "unreachable interactive element").toEqual([]);
  expect(report.smallTargets, "interactive target < 24x24").toEqual([]);
  expect(report.rawKeys, "raw translation keys").toEqual([]);

  const badHrefs = report.hrefs.filter((href) => !isValidHref(href, baseURL));
  expect(badHrefs, "invalid link hrefs").toEqual([]);

  if (options?.api) {
    expect(options.api.outside, "external requests").toEqual([]);
    if (!options.allowApi) {
      expect(options.api.requests, "unexpected API calls in non-API state").toEqual([]);
    }
  }
  if (options?.pageErrors) {
    expect(options.pageErrors, "uncaught page errors").toEqual([]);
  }
}
