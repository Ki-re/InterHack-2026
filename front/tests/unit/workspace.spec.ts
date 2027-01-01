// The actions that both workspaces share. No screen calls them yet, so a server render drives the hook.
import { expect, test } from "@playwright/test";
import { createElement, useState } from "react";
import { renderToString } from "react-dom/server";

import { daysBetween, formatDay } from "@/domain/dates";
import type { Alert } from "@/domain/types";
import { delegateData } from "@/workspace/adapters";
import { actionEntry, applyChanges, useMemoryActions, type Undo } from "@/workspace/WorkspaceContext";

import { agentRows, alertRows } from "../support/api";

const alert = (id: string): Alert =>
  ({ id, status: "pending", overdue: false, history: [] }) as unknown as Alert;

test("actions change one alert, and undo puts only that one back", () => {
  const base = [alert("1"), alert("2")];
  const seen: unknown[] = [];
  let undo: Undo = () => {};

  function Probe() {
    const [step, setStep] = useState(0);
    const { alerts, chats, ...actions } = useMemoryActions(base, () => true, () => 0);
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
  expect(actionEntry({ ...input, channel: "other" }, 0)).toEqual({
    day: 0,
    parts: [{ key: "changelog.other" }, { key: "changelog.result_positive" }],
    note: "x",
  });
  expect(actionEntry({ ...input, channel: "visit" }, 0)).toEqual({
    day: 0,
    parts: [{ key: "changelog.visit" }, { key: "form.visit_ok.no" }],
  });
});

test("an alert that was handled in the data is overdue again by the given rule", () => {
  const handled = [{ ...alert("1"), status: "attended" } as const];
  const [reopened] = applyChanges(handled, { "1": { status: "pending", history: [] } }, () => true);
  expect(reopened.overdue).toBe(true);
});

test("signed in, an action taken now has today's date and sorts above older ones", () => {
  const now = new Date("2026-12-25T10:00:00Z");
  const closed = { id: "evt-9", type: "closed" as const, timestamp: "2026-05-08T09:00:00Z" };
  const older = { ...alertRows[1][5], interactions: [], events: [closed] };
  const data = delegateData([alertRows[1][0], older], agentRows, "1", now); // reference date 2025-12-29

  /** The handled alerts after dismissing the pending one, newest first. */
  function dismissed(actionDay: () => number) {
    let handled: Alert[] = [];
    function Probe() {
      const [done, setDone] = useState(false);
      const { alerts, dismiss } = useMemoryActions(data.alerts, () => null, actionDay);
      if (!done) {
        dismiss(data.alerts[0].id, "");
        setDone(true);
      }
      handled = alerts
        .filter((a) => a.status !== "pending")
        .sort((a, b) => b.history[0].day - a.history[0].day);
      return null;
    }
    renderToString(createElement(Probe));
    return handled.map((a) => [a.id, a.history[0].day]);
  }

  expect(dismissed(() => daysBetween(data.today, now))).toEqual([["1", 361], ["6", 130]]);
  expect(formatDay(data.today, 361, "en", { day: "numeric", month: "long", year: "numeric" })).toBe("25 December 2026");
  expect(dismissed(() => 0)).toEqual([["6", 130], ["1", 0]]); // the demo: day 0 is its today
});

test("undo of an alert's first action removes the history line and restores pending status", () => {
  const base = [alert("1")];
  const snapshots: Array<{ status: Alert["status"]; historyLen: number }> = [];
  let undoFirst: Undo = () => {};

  function Probe() {
    const [step, setStep] = useState(0);
    const { alerts, record } = useMemoryActions(base, () => false, () => 0);
    snapshots.push({ status: alerts[0].status, historyLen: alerts[0].history.length });
    if (step === 0) {
      undoFirst = record("1", {
        channel: "phone",
        contacted: true,
        result: "positive",
        keepOpen: false,
        note: "Primera gestió",
      });
      setStep(1);
    } else if (step === 1) {
      undoFirst();
      setStep(2);
    }
    return null;
  }

  renderToString(createElement(Probe));
  expect(snapshots).toEqual([
    { status: "pending", historyLen: 0 },
    { status: "attended", historyLen: 1 },
    { status: "pending", historyLen: 0 },
  ]);
});
