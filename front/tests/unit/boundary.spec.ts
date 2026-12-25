// The demo's promise as a property of the import graph: nothing that the demo can reach may talk
// to a server. Only workspace/ adapters and the old signed-in screens do.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";
import ts from "typescript";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));
const ROOTS = ["domain", "demo", "components", "pages"];

/** Old screens that call the API, all on the deletion list. T29 empties this. */
const OLD = [
  ..."AIInsightPanel AlertDetailModal AlertRow AlertTable DismissModal FollowUpForm LanguageSwitcher NotificationBell VoiceTextarea"
    .split(" ")
    .map((name) => `components/${name}.tsx`),
  "components/layout/AppLayout.tsx",
  ...["SpainRegionMap", "RegionalPerformanceTables", "RegionDetailModal", "RegionalKpiCards"].map(
    (name) => `components/regional/${name}.tsx`,
  ),
  "components/ui/card.tsx",
  "contexts/DemoModeContext.tsx",
  "contexts/AgentContext.tsx",
  "pages/Dashboard.tsx",
  "pages/RegionalDashboard.tsx",
];

const NETWORK = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|\bWebSocket\b|\bEventSource\b/;

const name = (file: string) => relative(SRC, file).replaceAll("\\", "/");

/** The source file of an import, or null for a package. */
function locate(from: string, specifier: string): string | null {
  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return null;
  const path = specifier.startsWith("@/") ? join(SRC, specifier.slice(2)) : resolve(dirname(from), specifier);
  const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((end) => path + end)
    .find((file) => existsSync(file) && statSync(file).isFile());
  if (!found) throw new Error(`${name(from)}: cannot find ${specifier}`);
  return found;
}

/** What breaks the rule in the files under `roots` and in those they import. */
function violations(roots: string[], skip: string[]) {
  const queue = roots.flatMap((root) => {
    const path = join(SRC, root);
    if (statSync(path).isFile()) return [path];
    return readdirSync(path, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => join(path, file));
  });
  const seen = new Set<string>();
  const found: string[] = [];
  for (const file of queue) {
    if (seen.has(file) || skip.includes(name(file)) || !/\.tsx?$/.test(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    if (name(file).startsWith("api/")) found.push(`${name(file)} is reached`);
    if (NETWORK.test(source)) found.push(`${name(file)} talks to the network`);
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      const target = locate(file, fileName);
      if (target) queue.push(target);
    }
  }
  return { seen: [...seen].map(name), found };
}

test("nothing under domain/, demo/, components/ or pages/ reaches the API or the network", () => {
  const { seen, found } = violations(ROOTS, OLD);
  expect(found).toEqual([]);
  // followed out of the four folders, by alias and by relative path
  expect(seen).toContain("workspace/WorkspaceContext.tsx");
  expect(seen).toContain("lib/format.ts");
});

test("the check sees an old screen that calls the API", () => {
  const { found } = violations(["pages/Dashboard.tsx"], []);
  expect(found).toContain("api/client.ts is reached");
  expect(found).toContain("api/client.ts talks to the network");
});
