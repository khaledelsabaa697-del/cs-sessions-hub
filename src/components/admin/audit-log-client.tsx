"use client";

import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { SubmitButton } from "@/components/submit-button";
import { revertStaffActionAction, type RevertState } from "@/actions/audit";
import { formatDate } from "@/lib/utils";
import {
  Alert,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  badgeClass,
  buttonSecondary,
  inputClass,
  labelClass,
} from "@/components/ui";

export type AuditRow = {
  id: string;
  entity_type: string;
  entity_id: string;
  action: "insert" | "update" | "delete";
  actor_id: string | null;
  actor_role: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  revertible: boolean;
  reverted_at: string | null;
  created_at: string;
  profiles: { display_name: string; username: string } | null;
};

export type NameMaps = {
  sessions: Record<string, string>;
  students: Record<string, string>;
  assignments: Record<string, string>;
};

const initialState: RevertState = { status: "idle" };

function resolveName(value: unknown, names: NameMaps): string | null {
  if (typeof value !== "string") return null;
  if (names.sessions[value]) return names.sessions[value];
  if (names.students[value]) return names.students[value];
  if (names.assignments[value]) return names.assignments[value];
  return null;
}

function resolveField(key: string, value: unknown, names: NameMaps): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  const resolved = resolveName(value, names);
  if (resolved) return resolved;
  return String(value);
}

function changedFields(row: AuditRow, names: NameMaps): string[] {
  const oldData = row.old_data ?? {};
  const newData = row.new_data ?? {};
  const keys = new Set([...Object.keys(oldData), ...Object.keys(newData)]);
  return [...keys]
    .filter((key) => key !== "id" && key !== "updated_at" && key !== "created_at")
    .filter((key) => JSON.stringify(oldData[key]) !== JSON.stringify(newData[key]))
    .slice(0, 6)
    .map((key) => {
      const before = oldData[key];
      const after = newData[key];
      return `${key}: ${resolveField(key, before, names)} → ${resolveField(key, after, names)}`;
    });
}

function targetLabel(row: AuditRow, names: NameMaps): string {
  const data = (row.new_data ?? row.old_data) as Record<string, unknown> | null;
  if (row.entity_type === "sessions") {
    return names.sessions[row.entity_id] ?? (typeof data?.title === "string" ? data.title : row.entity_id);
  }
  if (row.entity_type === "profiles") {
    return (
      names.students[row.entity_id] ??
      (typeof data?.display_name === "string" ? data.display_name : null) ??
      (typeof data?.full_name === "string" ? data.full_name : null) ??
      (typeof data?.username === "string" ? data.username : null) ??
      row.entity_id
    );
  }
  if (row.entity_type === "assignments") {
    return names.assignments[row.entity_id] ?? (typeof data?.title === "string" ? data.title : row.entity_id);
  }
  if (row.entity_type === "attendance") {
    const session = (typeof data?.session_id === "string" ? names.sessions[data.session_id] ?? data.session_id : null);
    const student = (typeof data?.student_id === "string" ? names.students[data.student_id] ?? data.student_id : null);
    const parts = [student, session].filter(Boolean);
    return parts.length ? parts.join(" · ") : row.entity_id;
  }
  if (row.entity_type === "assignment_extensions" || row.entity_type === "submissions") {
    const student =
      typeof data?.student_id === "string" ? names.students[data.student_id] ?? data.student_id : null;
    const assignment =
      typeof data?.assignment_id === "string"
        ? names.assignments[data.assignment_id] ?? data.assignment_id
        : null;
    const parts = [student, assignment].filter(Boolean);
    return parts.length ? parts.join(" · ") : row.entity_id;
  }
  if (!data) return row.entity_id;
  const candidate = data.title ?? data.username ?? data.full_name ?? data.reason ?? data.key;
  return typeof candidate === "string" && candidate.trim() ? candidate : row.entity_id;
}

export function AuditLogClient({
  locale,
  rows,
  role,
  entity,
  entityTypes,
  hasError,
  names,
}: {
  locale: string;
  rows: AuditRow[];
  role: string;
  entity: string;
  entityTypes: string[];
  hasError: boolean;
  names: NameMaps;
}) {
  const t = useTranslations("admin.audit");
  const tr = useTranslations("roles");
  const router = useRouter();
  const nameMaps = names ?? { sessions: {}, students: {}, assignments: {} };

  function updateFilter(key: "role" | "entity", value: string) {
    const params = new URLSearchParams();
    if (value) params.set(key, value);
    const other = key === "role" ? entity : role;
    if (other) params.set(key === "role" ? "entity" : "role", other);
    const query = params.toString();
    router.push(query ? `?${query}` : "?");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        action={
          <Link href="/admin" className={buttonSecondary}>
            {t("backToAdmin")}
          </Link>
        }
      />

      {hasError ? <Alert>{t("loadError")}</Alert> : null}

      <Card>
        <CardHeader title={t("filtersTitle")} description={t("filtersHint")} />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div>
            <label htmlFor="audit-role" className={labelClass}>
              {t("roleFilter")}
            </label>
            <select
              id="audit-role"
              className={inputClass}
              value={role}
              onChange={(event) => updateFilter("role", event.target.value)}
            >
              <option value="">{t("allRoles")}</option>
              <option value="admin">{tr("admin")}</option>
              <option value="hr">{tr("hr")}</option>
              <option value="teacher">{tr("teacher")}</option>
            </select>
          </div>
          <div>
            <label htmlFor="audit-entity" className={labelClass}>
              {t("entityFilter")}
            </label>
            <select
              id="audit-entity"
              className={inputClass}
              value={entity}
              onChange={(event) => updateFilter("entity", event.target.value)}
            >
              <option value="">{t("allEntities")}</option>
              {entityTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title={t("entriesTitle")}
          description={t("entriesHint")}
          action={<span className={badgeClass}>{rows.length}</span>}
        />
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState title={t("empty")} description={t("emptyHint")} />
          </div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--ink)]">
                      {row.profiles?.display_name ?? t("unknownActor")}
                    </span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-bronze-600 dark:text-bronze-300">
                      {tr(row.actor_role as "admin" | "hr" | "teacher")}
                    </span>
                    <span className="rounded-full bg-[var(--glass-inset)] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      {row.action}
                    </span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      {row.entity_type}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--ink-soft)]">{targetLabel(row, nameMaps)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {changedFields(row, nameMaps).map((field) => (
                      <span
                        key={field}
                        dir="ltr"
                        className="rounded-lg bg-[var(--glass-inset)] px-2 py-1 font-mono text-[10px] text-[var(--ink-muted)]"
                      >
                        {field}
                      </span>
                    ))}
                  </div>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                    {formatDate(row.created_at, locale, { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
                <RevertButton row={row} locale={locale} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function RevertButton({ row, locale }: { row: AuditRow; locale: string }) {
  const t = useTranslations("admin.audit");
  const tc = useTranslations("common");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(revertStaffActionAction, initialState);

  useEffect(() => {
    if (state.status === "success") dialogRef.current?.close();
  }, [state]);

  if (row.reverted_at) {
    return (
      <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
        {t("reverted")}
      </span>
    );
  }

  if (!row.revertible) {
    return (
      <span className="rounded-full bg-[var(--glass-inset)] px-2.5 py-1 font-mono text-[10px] text-[var(--ink-muted)]">
        {t("notReversible")}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          dialogRef.current?.showModal();
        }}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300"
      >
        <RotateCcw className="size-3.5" aria-hidden="true" />
        {t("revert")}
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-slate-950/60"
        aria-labelledby={`revert-title-${row.id}`}
      >
        {open ? (
          <div className="p-6">
            <h2 id={`revert-title-${row.id}`} className="text-lg font-semibold text-[var(--ink)]">
              {t("revertTitle")}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">{t("revertHint")}</p>
            <form action={formAction} className="mt-5 space-y-4">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="log_id" value={row.id} />
              {state.status === "error" ? <Alert>{state.error}</Alert> : null}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => dialogRef.current?.close()} className={buttonSecondary}>
                  {tc("cancel")}
                </button>
                <SubmitButton idle={t("revert")} pendingLabel={t("reverting")} />
              </div>
            </form>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
