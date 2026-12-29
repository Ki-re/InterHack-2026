import { useTranslation } from "@/contexts/LanguageContext";
import type { MetricKey } from "@/pages/Regional";

export const MAP_STEPS = [
  { fill: "#C5E6F6", ink: "#0C2C3A" },
  { fill: "#93D3F1", ink: "#0C2C3A" },
  { fill: "#55B6E3", ink: "#0C2C3A" },
  { fill: "#14759F", ink: "#fff" },
  { fill: "#004B69", ink: "#fff" },
] as const;

export const MAP_NO_DATA = { fill: "#DFEBF1", ink: "#0C2C3A" } as const;

/** Colour ramp legend for the active regional metric (D636). */
export function Legend({ metric }: { metric: MetricKey }) {
  const { t } = useTranslation();
  const isScore = metric === "score";

  return (
    <div className="leg" id="leg" aria-hidden="true">
      {t(isScore ? "ui.reg.below55" : "ui.reg.fewer")}
      {MAP_STEPS.map((step) => (
        <i key={step.fill} style={{ background: step.fill }} />
      ))}
      {t(isScore ? "ui.reg.above85" : "ui.reg.more")}
    </div>
  );
}
