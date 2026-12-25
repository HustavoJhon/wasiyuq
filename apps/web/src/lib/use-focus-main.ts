import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/**
 * In a single-page app the browser does not announce page changes. Moving the focus to the content makes screen
 * readers read the new page and lets the keyboard continue from its top.
 */
export function useFocusMainOnNavigation() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);
}
