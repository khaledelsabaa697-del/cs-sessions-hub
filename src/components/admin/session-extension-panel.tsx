"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  removeSessionExtensionAction,
  saveSessionExtensionAction,
  type ExtensionState,
} from "@/actions/extensions";
import { formatDate } from "@/lib/utils";
import {
  Alert,
  Card,
  CardHeader,
  EmptyState,
  inputClass,
  labelClass,
} from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import type { ExtensionStudent } from "@/components/admin/deadline-extension-panel";

export type SessionOption = { id: string; title: string };

export type SessionExtensionRow = {
  id: string;
  assignment_id: string;
  student_id: string;
  expires_at: string;
  note: string | null;
  created_at: string;
  profiles: { full_name: string; username: string; student_code: string } | null;
  assignments: { title: string; session_id?: string } | null;
};

const initialState: ExtensionState = { status: "idle" };

function toEgyptInput(iso: string): string {
  return new Date(Date.parse(iso) + 2 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function preset(days: number): string {
  return toEgyptInput(new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString());
}

export function SessionExtensionPanel({
  locale,
  students,
  extensions,
  sessions = [],
  initialSessionId = "",
  fixedSessionId,
}: {
  locale: string;
  students: ExtensionStudent[];
  extensions: SessionExtensionRow[];
  sessions?: SessionOption[];
  initialSessionId?: string;
  fixedSessionId?: string;
}) {
  const t = useTranslations("admin.extension");
  const ts = useTranslations("admin.sessionExtension");
  const [saveState, saveAction] = useActionState(saveSessionExtensionAction, initialState);
  const [removeState, removeAction] = useActionState(removeSessionExtensionAction, initialState);
  const [sessionId, setSessionId] = useState(fixedSessionId ?? initialSessionId);
  const [studentId, setStudentId] = useState("");
  const [expiresAt, setExpiresAt] = useState(() => preset(1));
  const [note, setNote] = useState("");

  const grouped = new Map<
    string,
    {
      student_id: string;
      expires_at: string;
      note: string | null;
      count: number;
      label: string;
      session_id: string;
    }
  >();
  for (const row of extensions) {
    const sessionForRow = row.assignments?.session_id ?? fixedSessionId ?? sessionId;
    const key = `${sessionForRow}:${row.student_id}`;
    const existing = grouped.get(key);
    const profile = row.profiles;
    const label = profile ? `${profile.full_name} · ${profile.student_code}` : row.student_id;
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(key, {
        student_id: row.student_id,
        expires_at: row.expires_at,
        note: row.note,
        count: 1,
        label,
        session_id: sessionForRow,
      });
    }
  }

  const sessionSelect = fixedSessionId ? (
    <input type="hidden" name="session_id" value={fixedSessionId} />
  ) : (
    <div>
      <label htmlFor="session-extension-session" className={labelClass}>
        {ts("sessionLabel")}
      </label>
      <select
        id="session-extension-session"
        name="session_id"
        className={inputClass}
        value={sessionId}
        onChange={(event) => setSessionId(event.target.value)}
        required
      >
        <option value="">{ts("chooseSession")}</option>
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>
            {session.title}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <Card>
      <CardHeader title={ts("title")} description={ts("subtitle")} />

      <form action={saveAction} className="space-y-4 p-5">
        <input type="hidden" name="locale" value={locale} />
        {sessionSelect}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="session-extension-student" className={labelClass}>
              {t("studentLabel")}
            </label>
            <select
              id="session-extension-student"
              name="student_id"
              className={inputClass}
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
              required
            >
              <option value="">{t("chooseStudent")}</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.full_name} · {student.student_code}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="session-extension-date" className={labelClass}>
              {t("deadlineLabel")}
            </label>
            <input
              id="session-extension-date"
              name="expires_at"
              type="datetime-local"
              className={inputClass}
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              required
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[1, 3, 7].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setExpiresAt(preset(days))}
                  className="rounded-lg border border-[var(--line)] bg-[var(--glass-inset)] px-2.5 py-1 font-mono text-[10px] text-[var(--ink-soft)] transition hover:border-bronze-400/50"
                >
                  {t("preset", { days })}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-[var(--ink-muted)]">{t("dateHint")}</p>
          </div>
        </div>

        <div>
          <label htmlFor="session-extension-note" className={labelClass}>
            {t("noteLabel")}
          </label>
          <input
            id="session-extension-note"
            name="note"
            maxLength={300}
            className={inputClass}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("notePlaceholder")}
          />
        </div>

        {saveState.status === "error" ? <Alert>{saveState.error}</Alert> : null}
        {saveState.status === "success" ? <Alert tone="success">{saveState.message}</Alert> : null}

        <SubmitButton idle={ts("save")} pendingLabel={t("saving")} />
      </form>

      <div className="border-t border-[var(--line)] px-5 py-4">
        <p className="caption-code mb-3">{ts("activeTitle")}</p>
        {grouped.size === 0 ? (
          <EmptyState title={t("empty")} description={t("emptyHint")} />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {[...grouped.values()].map((row) => (
              <li key={`${row.session_id}:${row.student_id}`} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">{row.label}</p>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                    {ts("until", {
                      date: formatDate(row.expires_at, locale, { dateStyle: "medium", timeStyle: "short" }),
                    })}
                    {" · "}
                    {ts("assignmentCount", { count: row.count })}
                    {row.note ? ` · ${row.note}` : ""}
                  </p>
                </div>
                <form action={removeAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="session_id" value={row.session_id} />
                  <input type="hidden" name="student_id" value={row.student_id} />
                  <button
                    type="submit"
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300"
                  >
                    {t("remove")}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {removeState.status === "error" ? <div className="mt-3"><Alert>{removeState.error}</Alert></div> : null}
        {removeState.status === "success" ? (
          <div className="mt-3"><Alert tone="success">{removeState.message}</Alert></div>
        ) : null}
      </div>
    </Card>
  );
}
