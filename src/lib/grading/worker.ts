import "server-only";
import { after } from "next/server";

/**
 * Kick the short grading route after the current request has responded.
 * Each worker invocation handles one job, so no request can hit the 60s limit.
 */
export function triggerGradingWorker(limit = 1): void {
  if (process.env.NODE_ENV !== "production") return;

  const secret = (process.env.CRON_SECRET ?? "").trim();
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");
  if (!secret || !site) return;

  const url = `${site}/api/cron/grading?limit=${limit}&worker=chain`;

  after(async () => {
    try {
      const response = await fetch(url, {
        headers: { authorization: `Bearer ${secret}` },
        cache: "no-store",
      });
      if (!response.ok) {
        console.error("[grading] worker trigger failed:", response.status);
      }
    } catch (error) {
      console.error(
        "[grading] worker trigger error:",
        error instanceof Error ? error.message : error,
      );
    }
  });
}
