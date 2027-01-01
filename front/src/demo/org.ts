// The demo's organisation (D403-409). Everything is invented.
import type { Speaker } from "@/domain/sentences";
import type { Org, Zone } from "@/domain/types";

/** The demo's clock stands still, as in the design. */
export const demoToday = () => new Date(2026, 4, 12, 12);

/** total, attended, dismissed, high, overdue */
type Counts = [number, number, number, number, number];

type Row = {
  id: string;
  community: string;
  no?: number; // tells apart two delegates of one community
  managerId: string;
  counts: Counts | null; // null: its alerts are written by hand in alerts.ts
  responseHours: number;
};

const row = (
  id: number,
  community: string,
  managerId: string,
  counts: Counts | null,
  responseHours: number,
  no?: number,
): Row => ({ id: String(id), community, managerId, counts, responseHours, no });

/** For `demo/` only: screens and `domain/` see the `Org` of `demoOrg`. */
export const ROWS: readonly Row[] = [
  row(0, "09", "east-a", null, 26, 1),
  row(1, "09", "east-a", [49, 41, 2, 2, 2], 21, 2),
  row(2, "02", "east-a", [28, 25, 0, 0, 0], 18),
  row(3, "10", "east-b", [54, 38, 3, 6, 6], 31),
  row(4, "14", "east-b", [26, 19, 2, 2, 2], 27),
  row(5, "12", "north-a", [43, 35, 2, 2, 2], 22),
  row(6, "03", "north-a", [19, 17, 0, 0, 0], 16),
  row(7, "06", "north-a", [14, 11, 0, 2, 0], 25),
  row(8, "07", "north-a", [39, 27, 2, 3, 3], 29),
  row(9, "16", "north-b", [41, 38, 0, 2, 0], 14),
  row(10, "15", "north-b", [18, 16, 0, 0, 0], 19),
  row(11, "17", "north-b", [12, 10, 0, 0, 0], 20),
  row(12, "01", "south-a", [65, 38, 5, 11, 10], 38),
  row(13, "11", "south-a", [21, 11, 2, 5, 3], 44),
  row(14, "13", "south-b", [67, 56, 3, 3, 2], 17),
  row(15, "08", "south-b", [31, 21, 2, 3, 3], 30),
  row(16, "04", "balearic", [22, 19, 0, 2, 0], 23),
  row(17, "05", "canary", [27, 17, 2, 3, 3], 36),
];

const MANAGERS: [id: string, zone: Zone, letter?: string][] = [
  ["east-a", "east", "A"],
  ["east-b", "east", "B"],
  ["north-a", "north", "A"],
  ["north-b", "north", "B"],
  ["south-a", "south", "A"],
  ["south-b", "south", "B"],
  ["balearic", "balearic"],
  ["canary", "canary"],
];

export function zoneOf(managerId: string): Zone {
  return MANAGERS.find(([id]) => id === managerId)![1];
}

export function demoOrg(t: Speaker["t"]): Org {
  const suffix = (s?: string | number) => (s ? `\u00a0${s}` : "");
  const role = (name: "agent" | "manager") =>
    t(`regional_dashboard.underperformers.role_${name}`);
  return {
    zones: ["south", "canary", "east", "north", "balearic"], // the design's order (D590)
    managers: MANAGERS.map(([id, zone, letter]) => ({
      id,
      zone,
      name: `${role("manager")} ${t(`regional_dashboard.regions.${zone}`)}${suffix(letter)}`,
    })),
    delegates: ROWS.map(({ id, community, no, managerId }) => ({
      id,
      managerId,
      name: `${role("agent")} ${t(`ccaa.${community}`)}${suffix(no)}`,
    })),
  };
}
