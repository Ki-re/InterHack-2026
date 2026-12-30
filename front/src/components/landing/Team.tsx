import { useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";

import alvaroImg from "@/assets/team/alvaroost8.png";
import erikImg from "@/assets/team/ki-re.jpg";
import ernestImg from "@/assets/team/yearsuck.jpg";
import { useTranslation } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

import { Avatar } from "./Avatar";

const TECH =
  "React, Vite, TypeScript, Tailwind, shadcn/ui, FastAPI, SQLite, Docker, PyTorch, Gemini, ElevenLabs, AssemblyAI.";

const TEAM = [
  { key: "erik", name: "Erik Batiste", handle: "Ki-re", avatar: erikImg },
  { key: "ernest", name: "Ernest Rull", handle: "Yearsuck", avatar: ernestImg },
  { key: "alvaro", name: "Alvaro Saenz-Torre", handle: "Alvaroost8", avatar: alvaroImg },
] as const;

/** Section 4 Team: awards header, vertical team tablist, and separate technology/repo footer (D519-531). */
export function Team({ onEnterDemo }: { onEnterDemo: (event: MouseEvent<HTMLButtonElement>) => void }) {
  const { t } = useTranslation();
  const [member, setMember] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % TEAM.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index + TEAM.length - 1) % TEAM.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TEAM.length - 1;
    if (next === null) return;
    event.preventDefault();
    setMember(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <section className="sec s4" id="s4">
      <div>
        <h2>
          <span>{t("landing.hero.award_inibsa")}</span>
          <span>Best Use of ElevenLabs — MLH</span>
        </h2>
        <p>{t("landing.footer.event")}</p>
      </div>
      <div className="team">
        <div className="tb" role="tablist" aria-orientation="vertical" aria-label={t("ui.land.s4")}>
          {TEAM.map((person, index) => {
            const selected = index === member;
            return (
              <button
                key={person.key}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`tm${index}`}
                aria-selected={selected}
                aria-controls={`tp${index}`}
                tabIndex={selected ? 0 : -1}
                style={{ "--n": index } as CSSProperties}
                onClick={() => setMember(index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                <Avatar name={person.name} src={person.avatar} />
                <span id={`tn${index}`}>
                  <b>{person.name}</b>
                  <small>{t(`landing.team.members.${person.key}.role`)}</small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="tp">
          {TEAM.map((person, index) => (
            <div
              key={person.key}
              role="tabpanel"
              id={`tp${index}`}
              aria-labelledby={`tm${index}`}
              className={cn(index === member && "on")}
            >
              <p>{t(`landing.team.members.${person.key}.description`)}</p>
              <a
                className="play"
                href={`https://github.com/${person.handle}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {`@${person.handle}`}
              </a>
            </div>
          ))}
        </div>
      </div>
      <div className="end">
        <p className="stk">
          <b>{t("landing.tech.eyebrow")}</b>
          {TECH}
        </p>
        <a
          className="play"
          href="https://github.com/Ki-re/InterHack-2026/"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("ui.land.code")}
        </a>
        <button type="button" className="btn pri" id="eroles" onClick={onEnterDemo}>
          {t("ui.land.enter")}
        </button>
      </div>
    </section>
  );
}
