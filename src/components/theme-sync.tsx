"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";

/**
 * Re-applies the persisted theme after a locale change. next-intl swaps the
 * [locale] layout segment, so a soft navigation can reconcile <html> without
 * re-running the inline boot script; this keeps the class and localStorage in
 * sync without ever changing lang/dir (the locale switch owns those).
 */
export function ThemeSync() {
  const locale = useLocale();

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem("theme");
    } catch {
      // storage may be blocked; keep the class the server rendered
      return;
    }

    const dark = stored !== "light";
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light";
  }, [locale]);

  return null;
}
