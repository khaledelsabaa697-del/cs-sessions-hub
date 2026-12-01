"use client";

import { FileDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { downloadCsv } from "@/lib/csv";
import type { AttendanceStatus } from "@/lib/types";

type ExportStudent = {
  id: string;
  full_name: string;
  student_code: string;
};

type ExportSession = {
  title: string;
  session_date: string;
};

export function HrAttendanceExportButton({
  students,
  existing,
  session,
}: {
  students: ExportStudent[];
  existing: Record<string, AttendanceStatus>;
  session: ExportSession | null;
}) {
  const t = useTranslations("admin.attendance");

  if (!session) return null;
  const activeSession = session;

  function handleExport() {
    const rows: Array<Array<string | number>> = [
      [
        t("exportNo"),
        t("exportStudent"),
        t("exportStudentId"),
        t("exportStatus"),
        t("exportSessionTitle"),
        t("exportSessionDate"),
      ],
      ...students.map((student, index) => [
        index + 1,
        student.full_name,
        student.student_code,
        existing[student.id] ?? "not_marked",
        activeSession.title,
        activeSession.session_date,
      ]),
    ];

    const slug = activeSession.title
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "session";

    downloadCsv(`attendance-${slug}-${activeSession.session_date}.csv`, rows);
  }

  return (
    <button
      type="button"
      onClick={handleExport}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-500/20 dark:text-emerald-200"
    >
      <FileDown className="size-4" aria-hidden="true" />
      {t("exportCsv")}
    </button>
  );
}
