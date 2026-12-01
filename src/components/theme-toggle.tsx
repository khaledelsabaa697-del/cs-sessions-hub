"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Moon, Sun } from "lucide-react";
import { iconButtonClass } from "@/components/ui";

export function ThemeToggle() {
  const t = useTranslations("nav");
  const [dark, setDark] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    setMounted(true);
  }, []);

  function toggle() {
    // Read the applied theme, not the mount-time state: a locale change can
    // remount this component before its effect has corrected local state.
    const next = !document.documentElement.classList.contains("dark");
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.style.colorScheme = next ? "dark" : "light";

    const value = next ? "dark" : "light";
    try {
      localStorage.setItem("theme", value);
    } catch {
      // storage may be blocked; the cookie below still survives locale changes
    }
    document.cookie = `cs-theme=${value};path=/;max-age=31536000;samesite=lax`;
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={iconButtonClass}
      aria-label={t("toggleTheme")}
      title={t("toggleTheme")}
      aria-pressed={mounted ? dark : undefined}
    >
      {mounted && dark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
    </button>
  );
}
