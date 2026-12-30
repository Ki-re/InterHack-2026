import { useCallback, useMemo, useRef } from "react";

import { useAuth } from "@/auth/auth-context";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { NextLink } from "@/components/landing/NextLink";
import { useSections } from "@/components/landing/useSections";
import { useTranslation } from "@/contexts/LanguageContext";
import { demoAlerts } from "@/demo/alerts";
import { demoToday } from "@/demo/org";
import { useGo } from "@/lib/navigate";

const TECH = "React, Vite, TypeScript, Tailwind, shadcn/ui, FastAPI, SQLite, Docker, PyTorch, Gemini, ElevenLabs, AssemblyAI.";

const TEAM = [
  { key: "erik", name: "Erik Batiste", handle: "Ki-re", url: "https://github.com/Ki-re", avatar: "https://github.com/Ki-re.png" },
  { key: "ernest", name: "Ernest Rull", handle: "Yearsuck", url: "https://github.com/Yearsuck/Yearsuck", avatar: "https://github.com/Yearsuck.png" },
  { key: "alvaro", name: "Alvaro Saenz-Torre", handle: "Alvaroost8", url: "https://github.com/Alvaroost8", avatar: "https://github.com/Alvaroost8.png" },
] as const;

const MODELS = [
  { key: "repurchase", target: "vuelve_a_comprar" },
  { key: "days", target: "dias_hasta_proxima_compra" },
  { key: "potential", target: "target_potencial_cliente" },
] as const;

/** Four-section landing page; section 3 & 4 keep existing team/models until T24 (D512-524). */
export function Landing() {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const go = useGo();
  const today = useMemo(() => demoToday(), []);
  const heroAlert = useMemo(() => demoAlerts(t)[0], [language]);

  const arrivalRef = useRef<() => void>(() => {});
  const registerArrival = useCallback((handler: () => void) => {
    arrivalRef.current = handler;
  }, []);
  const onArriveSection2 = useCallback(() => {
    arrivalRef.current();
  }, []);

  const { active, scrollToSection } = useSections(onArriveSection2);
  const enterDestination = user?.role === "regional_manager" ? "/regional-dashboard" : user ? "/dashboard" : "/demo";
  const enterDemo = useCallback(() => go(enterDestination), [enterDestination, go]);

  return (
    <>
      <LandingHeader
        activeSection={active}
        onSelectSection={scrollToSection}
        onEnterDemo={enterDemo}
      />
      <main>
        <Hero
          heroAlert={heroAlert}
          today={today}
          onEnterDemo={enterDemo}
          onNext={scrollToSection}
        />

        <HowItWorks
          heroAlert={heroAlert}
          today={today}
          registerArrival={registerArrival}
          onNext={scrollToSection}
        />

        <section className="sec s3" id="s3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#6ACBF4]">
              {t("landing.models.eyebrow")}
            </p>
            <h2>{t("landing.models.title")}</h2>
          </div>
          <div className="grid gap-4">
            {MODELS.map(({ key, target }) => (
              <div key={key} className="rounded-lg border border-white/15 bg-white/5 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold text-white">
                    {t(`landing.models.${key}.title`)}
                  </h3>
                  <span className="font-mono text-xs text-[#6ACBF4]">{target}</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-[#D9EAF1]">
                  {t(`landing.models.${key}.description`)}
                </p>
              </div>
            ))}
          </div>
          <NextLink index={2} label={t("ui.land.s4")} onSelect={scrollToSection} />
        </section>

        <section className="sec s4" id="s4">
          <div>
            <h2>
              <span>{t("landing.hero.award_inibsa")}</span>
              <span>Best Use of ElevenLabs — MLH</span>
            </h2>
            <p>{t("landing.footer.event")}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3 my-6">
            {TEAM.map((member) => (
              <a
                key={member.key}
                href={member.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col rounded-lg border border-[#B9D3E0] bg-white p-4"
              >
                <div className="flex items-center gap-3">
                  <img src={member.avatar} alt={member.name} className="size-12 rounded-full border bg-white" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#0C2C3A]">{member.name}</h3>
                    <p className="text-xs text-[#456170]">{`@${member.handle}`}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs font-semibold text-[#0C2C3A]">
                  {t(`landing.team.members.${member.key}.role`)}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#456170]">
                  {t(`landing.team.members.${member.key}.description`)}
                </p>
              </a>
            ))}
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
            <button type="button" className="btn pri" id="eroles" onClick={enterDemo}>
              {t("ui.land.enter")}
            </button>
          </div>
        </section>
      </main>
    </>
  );
}
