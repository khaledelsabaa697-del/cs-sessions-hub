"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth";
import { toLocale } from "@/lib/locale";
import { createClient } from "@/lib/supabase/server";
import { idSchema, parseDeadlineInput } from "@/lib/validation";
import type { Profile } from "@/lib/types";

export type ExtensionState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | { status: "error"; error: string };

const MAX_NOTE_CHARS = 300;
const MAX_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;

function revalidateAssignmentPaths(locale: string, assignmentId: string) {
  revalidatePath(`/${locale}/admin/assignments/${assignmentId}`);
  revalidatePath(`/${locale}/admin/assignments`);
  revalidatePath(`/${locale}/assignments/${assignmentId}`);
  revalidatePath(`/${locale}/assignments`);
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/progress`);
  revalidatePath(`/${locale}/leaderboard`);
}

async function authorize(): Promise<{ profile: Profile } | null> {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "admin" && profile.role !== "teacher")) return null;
  return { profile };
}

export async function saveExtensionAction(
  _previous: ExtensionState,
  formData: FormData,
): Promise<ExtensionState> {
  const locale = toLocale(formData.get("locale"));
  const t = await getTranslations({ locale, namespace: "admin.extension" });

  const auth = await authorize();
  if (!auth) return { status: "error", error: t("errors.forbidden") };

  const assignmentId = idSchema.safeParse(formData.get("assignment_id"));
  const studentId = idSchema.safeParse(formData.get("student_id"));
  if (!assignmentId.success || !studentId.success) {
    return { status: "error", error: t("errors.invalid") };
  }

  const parsed = parseDeadlineInput(String(formData.get("expires_at") ?? ""));
  if (!parsed.ok || !parsed.iso) {
    return { status: "error", error: t("errors.invalidDate") };
  }
  const expiryMs = Date.parse(parsed.iso);
  const now = Date.now();
  if (expiryMs <= now) {
    return { status: "error", error: t("errors.pastDate") };
  }
  if (expiryMs > now + MAX_AHEAD_MS) {
    return { status: "error", error: t("errors.tooFar") };
  }

  const note = String(formData.get("note") ?? "").trim().slice(0, MAX_NOTE_CHARS) || null;
  const supabase = await createClient();

  const [{ data: assignment }, { data: student }] = await Promise.all([
    supabase.from("assignments").select("id").eq("id", assignmentId.data).maybeSingle(),
    supabase.from("profiles").select("id").eq("id", studentId.data).eq("role", "student").maybeSingle(),
  ]);

  if (!assignment || !student) {
    return { status: "error", error: t("errors.notFound") };
  }

  const { error } = await supabase
    .from("assignment_extensions")
    .upsert(
      {
        assignment_id: assignmentId.data,
        student_id: studentId.data,
        expires_at: parsed.iso,
        note,
        created_by: auth.profile.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "assignment_id,student_id" },
    );

  if (error) {
    console.error("saveExtensionAction failed:", error.message);
    return { status: "error", error: t("errors.failed") };
  }

  revalidateAssignmentPaths(locale, assignmentId.data);
  return { status: "success", message: t("saved") };
}

export async function removeExtensionAction(
  _previous: ExtensionState,
  formData: FormData,
): Promise<ExtensionState> {
  const locale = toLocale(formData.get("locale"));
  const t = await getTranslations({ locale, namespace: "admin.extension" });

  const auth = await authorize();
  if (!auth) return { status: "error", error: t("errors.forbidden") };

  const assignmentId = idSchema.safeParse(formData.get("assignment_id"));
  const studentId = idSchema.safeParse(formData.get("student_id"));
  if (!assignmentId.success || !studentId.success) {
    return { status: "error", error: t("errors.invalid") };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("assignment_extensions")
    .delete()
    .eq("assignment_id", assignmentId.data)
    .eq("student_id", studentId.data);

  if (error) {
    console.error("removeExtensionAction failed:", error.message);
    return { status: "error", error: t("errors.failed") };
  }

  revalidateAssignmentPaths(locale, assignmentId.data);
  return { status: "success", message: t("removed") };
}
