// One model for both kinds of session. Day offsets are whole days from the workspace's `today`
// (negative is past). Texts are keys and values, so that a language change retranslates them.
import type { AlertStatus, CustomerValue, RiskLevel } from "@/types/alerts";
import type { PerformanceStatus, RegionSlug } from "@/types/regional-dashboard";

export type Zone = RegionSlug;
export type Family = "anaesthesia" | "biomaterials" | "disinfection" | "needles";

/** A value that is turned into text only when the sentence is rendered. */
export type Param =
  | string
  | number
  | Sentence
  | { day: number } // a date, as an offset from `today`
  | { days: number }; // a count with its unit: "1 dia", "45 dies"

export type Sentence = { key: string; params?: Record<string, Param> };

/** `parts` are translated; `note` is what a person typed and is shown as written. */
export type HistoryEntry = { day: number; parts: Sentence[]; note?: string };

export type Alert = {
  id: string;
  clinicId: string;
  clinicName: string;
  delegateId: string;
  community: string | null;
  priority: RiskLevel;
  churn: number;
  propensity: number;
  value: CustomerValue;
  type: { kind: "total" | "product" | "segment" | "combined"; label?: string };
  status: AlertStatus;
  explanation?: string;
  lastOrder: number | null;
  expected: number | null;
  overdue: boolean | null; // null: unknown
  responseHours?: number | null; // signed-in regional data only
  isNew: boolean;
  history: HistoryEntry[]; // newest first
  family?: Family; // demo only, like `cadence` and `orders`
  cadence?: number;
  orders?: number[]; // newest first
};

export type Kpis = {
  total: number;
  pending: number;
  attended: number;
  dismissed: number;
  high: number;
  overdue: number | null;
  responseHours: number | null;
  attendedRate: number;
  dismissalRate: number;
  score: number;
  status: PerformanceStatus;
  churn: number;
};

export type Manager = { id: string; name: string; zone: Zone };
export type Delegate = { id: string; name: string; managerId: string };
export type ClientRef = {
  id: string;
  name: string;
  delegateId: string;
  value: Alert["value"];
  community: string | null;
};
export type Org = {
  zones: Zone[];
  managers: Manager[];
  delegates: Delegate[];
  clients?: readonly ClientRef[];
};

/** Demo notices are sentences; signed-in ones carry the server's text. */
export type Notice = {
  id: string;
  alertId: string;
  title: Sentence | string;
  body: Sentence | string;
  ago: { unit: "minutes" | "hours" | "days"; n: number };
  unread: boolean;
};

export type Level = { region?: Zone; manager?: string; community?: string; delegate?: string };
