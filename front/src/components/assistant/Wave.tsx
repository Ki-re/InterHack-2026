import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

const BARS = Array.from({ length: 44 }, (_, i) => ({
  h: (22 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 78) | 0,
  n: i % 9,
  k: i,
}));

/** Fixed 44-bar sample waveform styled by `--h`, `--n`, `--k` (D478). */
export function Wave({ mode }: { mode: "live" | "pre" | "pp" }) {
  return (
    <span className={cn("wave", mode)} aria-hidden="true">
      {BARS.map(({ h, n, k }) => (
        <i key={k} style={{ "--h": h, "--n": n, "--k": k } as CSSProperties} />
      ))}
    </span>
  );
}
