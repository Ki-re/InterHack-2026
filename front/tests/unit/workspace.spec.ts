// The actions that both workspaces share. No screen calls them yet, so a server render drives the hook.
import { expect, test } from "@playwright/test";
import { createElement, useState } from "react";
import { renderToString } from "react-dom/server";

import type { Alert } from "@/domain/types";
import { actionEntry, applyChanges, useMemoryActions, type Undo } from "@/workspace/WorkspaceContext";

const alert = (id: string): Alert =>
  ({ id, status: "pending", overdue: false, history: [] }) as unknown as Alert;

test("actions change one alert, and undo puts only that one back", () => {
  const base = [alert("1"), alert("2")];
  const seen: unknown[] = [];
  let undo: Undo = () => {};

  function Probe() {
    const [step, setStep] = useState(0);
    const { alerts, chats, ...actions } = useMemoryActions(base, () => true);
    seen[step] = { alerts: alerts.map((a) => [a.status, a.overdue, a.history.length]), chats };
    const steps = [
      () => actions.dismiss("1", " closed "),
      () => {
        undo = actions.recover("1");
        actions.ask("2", 1);
      },
      () => actions.record("2", { channel: "phone", contacted: true, result: "neutral", keepOpen: false, note: "" }),
      () => undo(),
      () => actions.ask("2", "why?"),
    ];
    if (steps[step]) {
      steps[step]();
      setStep(step + 1);
    }
    return null;
  }
  renderToString(createElement(Probe));

  const open = ["pending", false, 0];
  const gone = ["dismissed", false, 1];
  const back = ["pending", false, 2]; // it was pending in the data, so its own `overdue` holds
  const done = ["attended", false, 1];
  expect(seen).toEqual([
    { alerts: [open, open], chats: {} },
    { alerts: [gone, open], chats: {} },
    { alerts: [back, open], chats: { "2": [0, 1] } },
    { alerts: [back, done], chats: { "2": [0, 1] } },
    { alerts: [gone, done], chats: { "2": [0, 1] } }, // the call on alert 2 stays
    { alerts: [gone, done], chats: { "2": [0, 1, "why?"] } },
  ]);
});

test("the history line holds what was asked, and the note only with a contact", () => {
  const input = { contacted: false, result: "positive", keepOpen: true, note: " x " } as const;
  expect(actionEntry({ ...input, channel: "other" })).toEqual({
    day: 0,
    parts: [{ key: "changelog.other" }, { key: "changelog.result_positive" }],
    note: "x",
  });
  expect(actionEntry({ ...input, channel: "visit" })).toEqual({
    day: 0,
    parts: [{ key: "changelog.visit" }, { key: "form.visit_ok.no" }],
  });
});

test("an alert that was handled in the data is overdue again by the given rule", () => {
  const handled = [{ ...alert("1"), status: "attended" } as const];
  const [reopened] = applyChanges(handled, { "1": { status: "pending", history: [] } }, () => true);
  expect(reopened.overdue).toBe(true);
});
