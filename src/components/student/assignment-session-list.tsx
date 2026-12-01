"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils";

export type AssignmentSessionCard = {
  id: string;
  title: string;
  session_date: string;
  pendingCount: number;
  nearestDeadline: string | null;
};

export function AssignmentSessionList({
  locale,
  pending,
  completed,
}: {
  locale: string;
  pending: AssignmentSessionCard[];
  completed: AssignmentSessionCard[];
}) {
  const t = useTranslations("assignments");
  const [showCompleted, setShowCompleted] = useState(false);
  const sessions = showCompleted ? [...pending, ...completed] : pending;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="caption-code">{t("sessionsWithWork")}</p>
        <button
          type="button"
          aria-pressed={showCompleted}
          onClick={() => setShowCompleted((value) => !value)}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-[var(--glass)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-bronze-400/60 hover:bg-[var(--glass-strong)]"
        >
          {showCompleted ? t("hideCompleted") : t("showCompleted")}
        </button>
      </div>

      {sessions.length === 0 ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--glass-inset)] p-5 text-sm text-[var(--ink-muted)]">
          {t("noPendingSessions")}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sessions.map((session) => (
            <Link
              key={session.id}
              href={`/assignments?session=${session.id}`}
              className="glass-card glass-hover block rounded-2xl p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 truncate font-semibold text-[var(--ink)]">{session.title}</h3>
                <span className="shrink-0 rounded-full bg-primary-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-primary-700 dark:text-primary-200">
                  {t("sessionPending", { count: session.pendingCount })}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                {formatDate(session.session_date, locale)}
              </p>
              <p className="mt-4 text-xs text-[var(--ink-muted)]">
                {session.nearestDeadline
                  ? t("nearestDeadline", {
                      date: formatDate(session.nearestDeadline, locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    })
                  : t("noDeadline")}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
