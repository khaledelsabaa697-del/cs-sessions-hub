"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  removeExtensionAction,
  saveExtensionAction,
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

export type ExtensionStudent = {
  id: string;
  full_name: string;
  username: string;
  student_code: string;
};

export type ExtensionRow = {
  id: string;
  student_id: string;
  expires_at: string;
  note: string | null;
  created_at: string;
  profiles: { full_name: string; username: string; student_code: string } | null;
};

const initialState: ExtensionState = { status: "idle" };

/** datetime-local values are treated as Egypt time (+02:00) by parseDeadlineInput. */
function toEgyptInput(iso: string): string {
  return new Date(Date.parse(iso) + 2 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function preset(days: number): string {
  return toEgyptInput(new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString());
}

export function DeadlineExtensionPanel({
  locale,
  assignmentId,
  students,
  extensions,
}: {
  locale: string;
  assignmentId: string;
  students: ExtensionStudent[];
  extensions: ExtensionRow[];
}) {
  const t = useTranslations("admin.extension");
  const [saveState, saveAction] = useActionState(saveExtensionAction, initialState);
  const [removeState, removeAction] = useActionState(removeExtensionAction, initialState);
  const [studentId, setStudentId] = useState("");
  const [expiresAt, setExpiresAt] = useState(() => preset(1));
  const [note, setNote] = useState("");

  return (
    <Card>
      <CardHeader title={t("title")} description={t("subtitle")} />

      <form action={saveAction} className="space-y-4 p-5">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="assignment_id" value={assignmentId} />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="extension-student" className={labelClass}>
              {t("studentLabel")}
            </label>
            <select
              id="extension-student"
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
            <label htmlFor="extension-date" className={labelClass}>
              {t("deadlineLabel")}
            </label>
            <input
              id="extension-date"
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
          <label htmlFor="extension-note" className={labelClass}>
            {t("noteLabel")}
          </label>
          <input
            id="extension-note"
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

        <SubmitButton idle={t("save")} pendingLabel={t("saving")} />
      </form>

      <div className="border-t border-[var(--line)] px-5 py-4">
        <p className="caption-code mb-3">{t("activeTitle")}</p>
        {extensions.length === 0 ? (
          <EmptyState title={t("empty")} description={t("emptyHint")} />
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {extensions.map((row) => {
              const student = row.profiles;
              const label = student
                ? `${student.full_name} · ${student.student_code}`
                : row.student_id;
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--ink)]">{label}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {t("until", {
                        date: formatDate(row.expires_at, locale, { dateStyle: "medium", timeStyle: "short" }),
                      })}
                      {row.note ? ` · ${row.note}` : ""}
                    </p>
                  </div>
                  <form action={removeAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="assignment_id" value={assignmentId} />
                    <input type="hidden" name="student_id" value={row.student_id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300"
                    >
                      {t("remove")}
                    </button>
                  </form>
                </li>
              );
            })}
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
