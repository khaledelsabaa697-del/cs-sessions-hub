import { Fragment } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AssignmentForm } from "@/components/admin/assignment-form";
import { SessionExtensionPanel, type SessionExtensionRow } from "@/components/admin/session-extension-panel";
import type { ExtensionStudent } from "@/components/admin/deadline-extension-panel";
import { Alert, Card, CardHeader, EmptyState, PageHeader, buttonSecondary, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { toLocale } from "@/lib/locale";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";
import type { AssignmentOverview } from "@/lib/types";

type AssignmentRow = {
  id: string;
  session_id: string;
  title: string;
  description: string;
  deadline: string | null;
  max_score: number | string;
  allow_resubmit: boolean;
  is_closed: boolean;
};

export default async function AdminAssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ session?: string }>;
}) {
  const { locale: raw } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);

  await requireStaff(locale);
  const t = await getTranslations("admin.assignments");
  const { session: sessionFilter } = await searchParams;

  const supabase = await createClient();
  const [assignmentsResult, overviewResult, sessionsResult, studentsResult, allExtensionsResult] = await Promise.all([
    supabase
      .from("assignments")
      .select("id, session_id, title, description, deadline, max_score, allow_resubmit, is_closed")
      .order("deadline", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .returns<AssignmentRow[]>(),
    supabase.rpc("admin_assignment_overview"),
    supabase
      .from("sessions")
      .select("id, title, session_date")
      .order("session_date", { ascending: false })
      .returns<Array<{ id: string; title: string; session_date: string }>>(),
    supabase
      .from("profiles")
      .select("id, full_name, username, student_code")
      .eq("role", "student")
      .order("full_name", { ascending: true })
      .returns<ExtensionStudent[]>(),
    supabase
      .from("assignment_extensions")
      .select(
        "id, assignment_id, student_id, expires_at, note, created_at, profiles!assignment_extensions_student_id_fkey(full_name, username, student_code), assignments!assignment_extensions_assignment_id_fkey(title, session_id)",
      )
      .order("expires_at", { ascending: false })
      .limit(500)
      .returns<SessionExtensionRow[]>(),
  ]);

  const overviewById = new Map(
    ((overviewResult.data ?? []) as AssignmentOverview[]).map((row) => [row.assignment_id, row]),
  );

  const sessions = sessionsResult.data ?? [];
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const assignments = assignmentsResult.data ?? [];
  const visibleAssignments = sessionFilter
    ? assignments.filter((assignment) => assignment.session_id === sessionFilter)
    : assignments;
  const orderedAssignments = [...visibleAssignments].sort((a, b) => {
    const dateA = sessionsById.get(a.session_id)?.session_date ?? "";
    const dateB = sessionsById.get(b.session_id)?.session_date ?? "";
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return (a.deadline ?? "").localeCompare(b.deadline ?? "");
  });
  const now = Date.now();

  function sessionHeading(sessionId: string) {
    const session = sessionsById.get(sessionId);
    const count = orderedAssignments.filter((a) => a.session_id === sessionId).length;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--glass-inset)] px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate font-semibold text-[var(--ink)]">
            {session?.title ?? t("unknownSession")}
          </p>
          {session ? (
            <p className="text-xs text-[var(--ink-muted)]">{formatDate(session.session_date, locale)}</p>
          ) : null}
        </div>
        <span className="rounded-full bg-primary-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-primary-700 dark:text-primary-200">
          {t("sessionAssignmentCount", { count })}
        </span>
      </div>
    );
  }

  // Log real errors in development
  if (process.env.NODE_ENV !== "production") {
    if (assignmentsResult.error) console.error("[AdminAssignments] assignments query error:", assignmentsResult.error);
    if (overviewResult.error) console.error("[AdminAssignments] overview RPC error:", overviewResult.error);
    if (studentsResult.error) console.error("[AdminAssignments] students error:", studentsResult.error);
    if (allExtensionsResult.error) console.error("[AdminAssignments] extensions error:", allExtensionsResult.error);
  }

  // Collect error messages for dev display
  const errorMessages: string[] = [];
  if (assignmentsResult.error) errorMessages.push(assignmentsResult.error.message);
  if (overviewResult.error) errorMessages.push(overviewResult.error.message);
  if (studentsResult.error) errorMessages.push(studentsResult.error.message);
  if (allExtensionsResult.error) errorMessages.push(allExtensionsResult.error.message);
  const hasError = errorMessages.length > 0;
  let mobileLastSession = "";
  let desktopLastSession = "";

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />

      {hasError ? (
        <Alert>
          {assignmentsResult.error ? t("loadError") : t("overviewError")}
          {process.env.NODE_ENV !== "production" && errorMessages.length > 0 && (
            <pre className="mt-2 text-xs bg-[var(--glass-inset)] p-2 rounded overflow-auto max-h-24">
              {errorMessages.join("; ")}
            </pre>
          )}
        </Alert>
      ) : null}

      <SessionExtensionPanel
        locale={locale}
        students={studentsResult.data ?? []}
        extensions={allExtensionsResult.data ?? []}
        sessions={sessions.map((session) => ({ id: session.id, title: session.title }))}
        initialSessionId={sessionFilter ?? ""}
      />

      <AssignmentForm locale={locale} mode="create" sessions={sessions.map((s) => ({ id: s.id, title: s.title }))} />

      <Card>
        <CardHeader
          title={t("listTitle")}
          action={
            <form method="get" className="flex flex-wrap items-center gap-2">
              <label htmlFor="assignment-session-filter" className="sr-only">
                {t("filterSession")}
              </label>
              <select
                id="assignment-session-filter"
                name="session"
                defaultValue={sessionFilter ?? ""}
                className={`${inputClass} w-full sm:w-64`}
              >
                <option value="">{t("allSessions")}</option>
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.title}
                  </option>
                ))}
              </select>
              <button type="submit" className={`${buttonSecondary} px-3 py-2 text-xs`}>
                {t("filter")}
              </button>
            </form>
          }
        />
        {visibleAssignments.length === 0 ? (
          <div className="p-5">
            <EmptyState title={t("empty")} description={t("emptyHint")} />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-3 md:hidden">
            {orderedAssignments.map((assignment) => {
              const overview = overviewById.get(assignment.id);
              const open = !assignment.is_closed && (!assignment.deadline || Date.parse(assignment.deadline) > now);
              const pending = overview?.pending_count ?? 0;
              const showHeading = assignment.session_id !== mobileLastSession;
              mobileLastSession = assignment.session_id;
              return (
                <Fragment key={assignment.id}>
                {showHeading ? sessionHeading(assignment.session_id) : null}
                <div className="glass-card rounded-2xl p-2.5 sm:p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--ink)]">{assignment.title}</p>
                      <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                        {assignment.description || t("noDescription")}
                      </p>
                    </div>
                    <span className={open ? "shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" : "shrink-0 rounded-full bg-[var(--glass-inset)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)] "}>
                      {assignment.is_closed ? t("closedLabel") : open ? t("open") : t("closed")}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
                    <span>
                      {assignment.deadline ? formatDate(assignment.deadline, locale, { dateStyle: "medium", timeStyle: "short" }) : t("noDeadline")}
                    </span>
                    {overview ? (
                      <span>{t("studentsSubmitted", { submitted: formatNumber(overview.student_count, locale), total: formatNumber(overview.class_size, locale) })}</span>
                    ) : null}
                    {pending > 0 ? <span>{formatNumber(pending, locale)} pending</span> : null}
                    {overview?.average_percent !== null && overview?.average_percent !== undefined ? (
                      <span>{formatNumber(overview.average_percent, locale, 1)}%</span>
                    ) : null}
                  </div>
                  <div className="mt-3">
                    <Link href={`/admin/assignments/${assignment.id}`} className={`${buttonSecondary} px-3 py-1.5 text-xs`}>
                      {t("manage")}
                    </Link>
                  </div>
                </div>
                </Fragment>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <thead className="bg-[var(--glass-inset)] text-xs uppercase tracking-wide text-[var(--ink-muted)] ">
                <tr>
                  <th scope="col" className="px-5 py-3 text-start font-medium">
                    {t("colAssignment")}
                  </th>
                  <th scope="col" className="px-5 py-3 text-start font-medium">
                    {t("colDeadline")}
                  </th>
                  <th scope="col" className="px-5 py-3 text-start font-medium">
                    {t("colSubmitted")}
                  </th>
                  <th scope="col" className="px-5 py-3 text-start font-medium">
                    {t("colPending")}
                  </th>
                  <th scope="col" className="px-5 py-3 text-start font-medium">
                    {t("colAverage")}
                  </th>
                  <th scope="col" className="px-5 py-3 text-start font-medium">
                    {t("colStatus")}
                  </th>
                  <th scope="col" className="px-5 py-3 text-end font-medium">
                    {t("colManage")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {orderedAssignments.map((assignment) => {
                  const overview = overviewById.get(assignment.id);
                  const open = !assignment.is_closed && (!assignment.deadline || Date.parse(assignment.deadline) > now);
                  const pending = overview?.pending_count ?? 0;
                  const showHeading = assignment.session_id !== desktopLastSession;
                  desktopLastSession = assignment.session_id;

                  return (
                    <Fragment key={assignment.id}>
                    {showHeading ? (
                      <tr>
                        <td colSpan={7} className="bg-[var(--glass-inset)] px-5 py-2.5">
                          {sessionHeading(assignment.session_id)}
                        </td>
                      </tr>
                    ) : null}
                    <tr>
                      <td className="max-w-72 px-5 py-3.5">
                        <p className="truncate font-medium text-[var(--ink)]">{assignment.title}</p>
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                          {assignment.description || t("noDescription")}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-[var(--ink-muted)]">
                        {assignment.deadline
                          ? formatDate(assignment.deadline, locale, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : t("noDeadline")}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {overview ? (
                          <span className="text-[var(--ink-soft)]">
                            {t("studentsSubmitted", {
                              submitted: formatNumber(overview.student_count, locale),
                              total: formatNumber(overview.class_size, locale),
                            })}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {pending > 0 ? (
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                            {formatNumber(pending, locale)}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-muted)]">0</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {overview?.average_percent === null || overview?.average_percent === undefined ? (
                          <span className="text-xs text-[var(--ink-muted)]">{t("noAverage")}</span>
                        ) : (
                          <span className="font-medium text-[var(--ink)]">
                            {formatNumber(overview.average_percent, locale, 1)}%
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={
                            open
                              ? "rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : "rounded-full bg-[var(--glass-inset)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)] "
                          }
                        >
                          {assignment.is_closed ? t("closedLabel") : open ? t("open") : t("closed")}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-end">
                        <Link
                          href={`/admin/assignments/${assignment.id}`}
                          className={`${buttonSecondary} px-3 py-1.5 text-xs`}
                        >
                          {t("manage")}
                        </Link>
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
            </div>
        )}
      </Card>
    </div>
  );
}
