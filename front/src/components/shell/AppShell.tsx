// The frame around every inner screen. Everything comes in as props, so that the old pages can run
// inside it without a workspace.
import { useLayoutEffect, type ReactNode } from "react";

import { Drawer, DrawerProvider, useDrawer } from "@/components/alert/Drawer";
import { cn } from "@/lib/utils";

import { Header } from "./Header";
import { SessionBar } from "./SessionBar";
import { ToastProvider } from "./Toast";
import { ViewSwitch, type View } from "./ViewSwitch";

type AppShellProps = {
  role: "delegate" | "regional";
  label: string;
  mode: "demo" | "real";
  onExit: () => void;
  bell?: ReactNode;
  views?: View[];
  className?: string; // of <main>
  children: ReactNode;
};

function ShellFrame({ role, label, mode, onExit, bell, views = [], className, children }: AppShellProps) {
  const { open } = useDrawer();

  return (
    <>
      {/* `rg` adds the row that the view switch takes on a narrow screen */}
      <div className={cn("shell", views.length > 1 && "rg")}>
        <Header
          home={role === "regional" ? "/regional-dashboard" : "/dashboard"}
          label={label}
          bell={bell}
          inert={open}
        />
        <ViewSwitch views={views} />
        <main className={cn("v", className)} id="main" tabIndex={-1} inert={open}>
          {children}
        </main>
        <SessionBar mode={mode} onExit={onExit} />
      </div>
      <Drawer />
    </>
  );
}

export function AppShell(props: AppShellProps) {
  // `html.app`: the document stays still and the screen scrolls inside (styles/design.css).
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add("app");
    return () => root.classList.remove("app");
  }, []);

  return (
    <ToastProvider>
      <DrawerProvider>
        <ShellFrame {...props} />
      </DrawerProvider>
    </ToastProvider>
  );
}
