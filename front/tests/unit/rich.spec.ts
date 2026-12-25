import { expect, test } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Rich } from "@/components/ui/rich";

test("marks bold, drops newlines and keeps markup as text", () => {
  const html = renderToStaticMarkup(createElement(Rich, { text: "a *b*\n<i> 2 * 3" }));
  expect(html).toBe("a <b>b</b>&lt;i&gt; 2 * 3");
});
