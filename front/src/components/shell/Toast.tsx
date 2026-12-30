// One toast for the shell. It stays in the page: only `.open` changes, so that it can also leave.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

import { useTranslation } from "@/contexts/LanguageContext";

export type ShowToast = (message: string, undo?: () => void) => void;

const ToastContext = createContext<ShowToast>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [toast, setToast] = useState<{ message: string; undo?: () => void }>();
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);

  const show = useCallback<ShowToast>((message, undo) => {
    setToast({ message, undo });
    setOpen(true);
  }, []);
  // A hidden element sends no leave or blur, so both holds end here.
  const close = useCallback(() => {
    setOpen(false);
    setHover(false);
    setFocus(false);
  }, []);

  // 7 seconds, counted again once the pointer and the focus have left.
  useEffect(() => {
    if (!open || hover || focus) return;
    const timer = setTimeout(close, 7000);
    return () => clearTimeout(timer);
  }, [toast, open, hover, focus, close]);

  // As in the design (D694), it does not follow to a screen other than the list.
  useEffect(() => {
    if (pathname !== "/dashboard") close();
  }, [pathname, close]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        className={open ? "toast open" : "toast"}
        id="toast"
        role="status"
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
      >
        {toast && <span>{toast.message}</span>}
        {toast?.undo && (
          <button
            type="button"
            id="undo"
            onClick={() => {
              toast.undo?.();
              close();
              const main = document.getElementById("main");
              if (document.querySelector(".dr.open") || main?.inert) {
                document.querySelector<HTMLElement>(".dr.open #px")?.focus({ preventScroll: true });
              } else {
                main?.focus({ preventScroll: true });
              }
            }}
          >
            {t("ui.undo")}
          </button>
        )}
      </div>
    </ToastContext.Provider>
  );
}
