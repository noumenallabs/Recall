"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { markNavEnd } from "../lib/perf-client";

/** Reports how long each navigation took once the new page has painted. Mounted only when timing is on. */
export function PerfNavTimer() {
  const pathname = usePathname();
  useEffect(() => {
    // Two frames: the first runs before paint, the second after the new page is on screen.
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => markNavEnd(pathname)),
    );
    return () => cancelAnimationFrame(id);
  }, [pathname]);
  return null;
}
