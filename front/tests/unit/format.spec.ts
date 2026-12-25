import { expect, test } from "@playwright/test";

import { format } from "@/lib/format";

test("every placeholder is filled, and an unknown one stays", () => {
  expect(format("{{a}} + {{a}} = {{b}} {{c}}", { a: 1, b: 2 })).toBe("1 + 1 = 2 {{c}}");
});

test("apostrophes and three dots are typographic in the template", () => {
  expect(format("L'última...")).toBe("L’última…");
});

test("inserted values are kept exactly as given", () => {
  expect(format("{{name}}: {{question}}", { name: "$&", question: "it's..." })).toBe("$&: it's...");
  expect(format("{{a}}", { a: "{{b}}", b: "no" })).toBe("{{b}}");
});
