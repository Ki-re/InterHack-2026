import { useLayoutEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { entrance, rememberEntry } from "@/lib/navigate";

/** `#app`, around every route. It stays mounted, so `data-enter` is set through the DOM: React would not set the same value again. */
export function Stage() {
  const location = useLocation();
  const app = useRef<HTMLDivElement>(null);
  const previous = useRef<string>(undefined);

  useLayoutEffect(() => {
    rememberEntry();
    const enter = entrance(previous.current, location.pathname);
    previous.current = location.pathname;
    if (enter !== null) app.current?.setAttribute("data-enter", enter);
  }, [location]);

  return (
    <div id="app" ref={app}>
      <Outlet />
    </div>
  );
}
