// The demo's promise as a property of the import graph: nothing that the demo can reach may talk
// to a server. Only workspace/ adapters and the old signed-in screens do.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";
import ts from "typescript";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));
const ROOTS = ["domain", "demo", "components", "pages"];

const NETWORK =
  /\bfetch\b|XMLHttpRequest|sendBeacon|\bWebSocket\b|\bEventSource\b|\bnew\s+Image\b|\.src\s*=\s*(?!["'`])|\blocation\.(?:href\s*=|assign\s*\()/;

const ALLOWED_PACKAGES = new Set([
  "react",
  "react-dom",
  "react-router-dom",
  "@tanstack/react-query",
  "@radix-ui/react-slot",
  "class-variance-authority",
  "clsx",
  "tailwind-merge",
]);

const SIGNED_IN_EXCEPTIONS = [
  "api/agents.ts",
  "api/alerts.ts",
  "api/auth.ts",
  "api/client.ts",
  "api/regional-dashboard.ts",
  "hooks/useAgents.ts",
  "hooks/useAlerts.ts",
  "hooks/useNotifications.ts",
  "workspace/RealWorkspace.tsx",
];

function packageName(specifier: string): string | null {
  if (specifier.startsWith("@/") || specifier.startsWith(".")) return null;
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
}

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

/** The files of a folder under src/, or one file. */
function sources(root: string): string[] {
  const path = join(SRC, root);
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => join(path, file));
}

/** The app files that a file imports. */
function imports(file: string): string[] {
  return ts
    .preProcessFile(readFileSync(file, "utf8"), true, true)
    .importedFiles.map(({ fileName }) => locate(file, fileName))
    .filter((target) => target !== null);
}

/** Package names imported by a file (outside local aliases and relative paths). */
function externalPackages(file: string): string[] {
  return ts
    .preProcessFile(readFileSync(file, "utf8"), true, true)
    .importedFiles.map(({ fileName }) => packageName(fileName))
    .filter((pkg): pkg is string => pkg !== null);
}

/** What breaks the rule in the files under `roots` and in those they import. */
function violations(roots: string[], skip: string[]) {
  const queue = roots.flatMap(sources);
  const seen = new Set<string>();
  const found: string[] = [];
  for (const file of queue) {
    if (seen.has(file) || skip.includes(name(file)) || !/\.tsx?$/.test(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    const codeOnly = source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
    if (name(file).startsWith("api/")) found.push(`${name(file)} is reached`);
    if (NETWORK.test(codeOnly)) found.push(`${name(file)} talks to the network`);
    for (const pkg of externalPackages(file)) {
      if (!ALLOWED_PACKAGES.has(pkg)) found.push(`${name(file)} imports disallowed package ${pkg}`);
    }
    queue.push(...imports(file));
  }
  return { seen: [...seen].map(name), found };
}

test("nothing under domain/, demo/, components/ or pages/ reaches the API or the network", () => {
  const { seen, found } = violations(ROOTS, []);
  expect(found).toEqual([]);
  // followed out of the four folders, by alias and by relative path
  expect(seen).toContain("workspace/WorkspaceContext.tsx");
  expect(seen).toContain("lib/format.ts");
});

test("the check sees a file that calls the API", () => {
  const { found } = violations(["workspace/RealWorkspace.tsx"], []);
  expect(found).toContain("api/client.ts is reached");
  expect(found).toContain("api/client.ts talks to the network");
});

// The other direction: nothing invented reaches a signed-in session.
/** Imports of demo/ from outside it. A task that needs a new one adds it here by name. */
const DEMO_IMPORTS = [
  "App.tsx > demo/DemoWorkspace.tsx",
  "App.tsx > demo/session.ts",
  "components/alert/ActionForm.tsx > demo/assistant.ts",
  "components/assistant/Chat.tsx > demo/assistant.ts",
  "components/landing/ProfileChooser.tsx > demo/session.ts",
  "pages/Landing.tsx > demo/alerts.ts",
  "pages/Landing.tsx > demo/org.ts",
  "pages/Login.tsx > demo/session.ts",
];

test("nothing that only a signed-in session uses reaches demo/", () => {
  const { seen } = violations(["workspace", "api", "auth", "hooks"], []);
  expect(seen).toContain("workspace/RealWorkspace.tsx");
  expect(seen.filter((file) => file.startsWith("demo/"))).toEqual([]);
});

test("only the named files import demo/", () => {
  const found = sources("").flatMap((file) =>
    name(file).startsWith("demo/")
      ? []
      : imports(file)
          .filter((target) => name(target).startsWith("demo/"))
          .map((target) => `${name(file)} > ${name(target)}`),
  );
  expect(found.sort()).toEqual([...DEMO_IMPORTS].sort());
});

test("App.tsx and main.tsx reach the network and API only through named signed-in files", () => {
  const { seen, found } = violations(["App.tsx", "main.tsx"], SIGNED_IN_EXCEPTIONS);
  expect(found).toEqual([]);
  expect(seen).toContain("App.tsx");
  expect(seen).toContain("main.tsx");
});

test("domain/ and demo/ reach no network code, without any exception", () => {
  expect(violations(["domain", "demo"], []).found).toEqual([]);
});
