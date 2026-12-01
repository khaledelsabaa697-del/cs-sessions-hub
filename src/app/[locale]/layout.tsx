import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { IBM_Plex_Sans_Arabic, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { ThemeSync } from "@/components/theme-sync";
import { routing } from "@/i18n/routing";
import "../globals.css";

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "700"],
  display: "swap",
});

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  variable: "--font-plex-arabic",
  weight: ["400", "500", "700"],
  display: "swap",
});

// Every page reads auth cookies; nothing is prerendered at build time
// (keeps `next build` free of Supabase credentials).
export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef2f8" },
    { media: "(prefers-color-scheme: dark)", color: "#050d18" },
  ],
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });

  return {
    title: {
      default: t("title"),
      template: `%s · ${t("title")}`,
    },
    description: t("description"),
    applicationName: t("title"),
  };
}

// Dark is the default. The cookie makes the server-rendered <html> class
// authoritative for every locale, so switching language cannot flash light.
// The script only reconciles older localStorage-only preferences.
const themeScript = `(function(){try{var c=(document.cookie.match(/(?:^|;\\s*)cs-theme=([^;]+)/)||[])[1];var s=localStorage.getItem("theme");var v=c||s||"dark";if(!c)document.cookie="cs-theme="+v+";path=/;max-age=31536000;samesite=lax";if(!s)localStorage.setItem("theme",v);var d=v!=="light";var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light";}catch(e){document.documentElement.classList.add("dark");document.documentElement.style.colorScheme="dark";}})();`;

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);

  // Cookie is written by ThemeToggle and by the inline script above. Reading
  // it here means EN and AR documents render with the same theme class.
  const dark = (await cookies()).get("cs-theme")?.value !== "light";

  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className={`${jetbrains.variable} ${plexArabic.variable} ${dark ? "dark" : ""}`}
      style={{ colorScheme: dark ? "dark" : "light" }}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh antialiased">
        <NextIntlClientProvider>
          <ThemeSync />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
