import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { DelayLine, lateLine } from "@/components/ui/delay-line";
import { Icon } from "@/components/ui/icon";
import { useTranslation } from "@/contexts/LanguageContext";
import { SPAIN_MAP } from "@/data/spain-map";
import { startDemo, type DemoRole } from "@/demo/session";
import type { Alert } from "@/domain/types";
import { useGo } from "@/lib/navigate";

const MAP_CODES = Object.keys(SPAIN_MAP).sort();

/** Full-screen two-role demo chooser dialog (`#roles`), always mounted beside `#app` inert host (D532, D688, D714). */
export function ProfileChooser({
  open,
  heroAlert,
  today,
  onClose,
  openerRef,
}: {
  open: boolean;
  heroAlert: Alert;
  today: Date;
  onClose: () => void;
  openerRef: { current: HTMLElement | null };
}) {
  const { t, language } = useTranslation();
  const go = useGo();
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    if (open && !wasOpen.current) {
      firstRef.current?.focus({ preventScroll: true });
    } else if (!open && wasOpen.current) {
      const opener = openerRef.current;
      const target = opener?.isConnected ? opener : document.getElementById("hroles");
      target?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open, openerRef]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  function onDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled])")];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function enterProfile(role: DemoRole) {
    startDemo(role);
    go(role === "regional" ? "/regional-dashboard" : "/dashboard");
  }

  const heroLine = lateLine(heroAlert, { t, today, language });

  return (
    <div
      ref={dialogRef}
      className={open ? "roles open" : "roles"}
      id="roles"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rt"
      onKeyDown={onDialogKeyDown}
    >
      <div className="rtop">
        <p id="rt">{t("ui.land.choose")}</p>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          aria-label={t("modal.close")}
          onClick={onClose}
        >
          <Icon name="x" />
        </Button>
      </div>
      <button
        ref={firstRef}
        type="button"
        className="ro"
        id="ro0"
        data-role="delegate"
        onClick={() => enterProfile("delegate")}
      >
        <span className="art" aria-hidden="true">
          {heroLine && <DelayLine {...heroLine} />}
        </span>
        <b>{t("login.role_selector.delegate")}</b>
        <em>{t("login.role_selector.delegate_desc")}</em>
        <span className="btn">{t("ui.land.enter_delegate")}</span>
      </button>
      <button
        type="button"
        className="ro"
        id="ro1"
        data-role="regional"
        onClick={() => enterProfile("regional")}
      >
        <span className="art" aria-hidden="true">
          <svg className="mp" viewBox="40 80 680 505">
            {MAP_CODES.map((code) => (
              <path key={code} d={SPAIN_MAP[code].d} fill="#0C2C3A" stroke="#6ACBF4" />
            ))}
          </svg>
        </span>
        <b>{t("login.role_selector.regional")}</b>
        <em>{t("login.role_selector.regional_desc")}</em>
        <span className="btn">{t("ui.land.enter_regional")}</span>
      </button>
    </div>
  );
}
