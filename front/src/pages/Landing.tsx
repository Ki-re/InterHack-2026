import { useCallback, useMemo, useRef, type MouseEvent } from "react";
import { useLocation } from "react-router-dom";

import { useAuth } from "@/auth/auth-context";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { Models } from "@/components/landing/Models";
import { ProfileChooser } from "@/components/landing/ProfileChooser";
import { Team } from "@/components/landing/Team";
import { useSections } from "@/components/landing/useSections";
import { useTranslation } from "@/contexts/LanguageContext";
import { demoAlerts } from "@/demo/alerts";
import { demoToday } from "@/demo/org";
import { useGo } from "@/lib/navigate";

/** Four-section landing layout for `/` and `/demo`, keeping the chooser outside the inert page host (D512-551). */
export function Landing() {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const go = useGo();
  const today = useMemo(() => demoToday(), []);
  const alerts = useMemo(() => demoAlerts(t), [language]);
  const heroAlert = alerts[0];

  const chooserOpen = pathname === "/demo";
  const behindRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const arrivalRef = useRef<() => void>(() => {});
  const registerArrival = useCallback((handler: () => void) => {
    arrivalRef.current = handler;
  }, []);
  const onArriveSection2 = useCallback(() => {
    arrivalRef.current();
  }, []);

  const { active, scrollToSection } = useSections(onArriveSection2);
  const enterDestination =
    user?.role === "regional_manager" ? "/regional-dashboard" : user ? "/dashboard" : "/demo";

  const onEnterDemo = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      if (user) {
        go(enterDestination);
        return;
      }
      openerRef.current = event.currentTarget;
      go("/demo");
    },
    [enterDestination, go, user],
  );

  const closeChooser = useCallback(() => {
    go("/", { replace: true });
  }, [go]);

  return (
    <>
      <div ref={behindRef} inert={chooserOpen}>
        <LandingHeader
          activeSection={active}
          onSelectSection={scrollToSection}
          onEnterDemo={onEnterDemo}
        />
        <main>
          <Hero
            heroAlert={heroAlert}
            today={today}
            onEnterDemo={onEnterDemo}
            onNext={scrollToSection}
          />
          <HowItWorks
            heroAlert={heroAlert}
            today={today}
            registerArrival={registerArrival}
            onNext={scrollToSection}
          />
          <Models alerts={alerts} today={today} onNext={scrollToSection} />
          <Team onEnterDemo={onEnterDemo} />
        </main>
      </div>
      <ProfileChooser
        open={chooserOpen}
        heroAlert={heroAlert}
        today={today}
        onClose={closeChooser}
        openerRef={openerRef}
      />
    </>
  );
}
