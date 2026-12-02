"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentProfile } from "@/lib/auth";
import { toLocale } from "@/lib/locale";
import { createClient } from "@/lib/supabase/server";

export type RevertState =
  | { status: "idle" }
  | { status: "success"; id: string; message: string }
  | { status: "error"; id: string; error: string };

/**
 * Log a staff action performed through the service-role client, where
 * auth.uid() is unavailable to the database trigger.
 */
export async function logStaffActionAction(
  entityType: string,
  entityId: string,
  action: "insert" | "update" | "delete",
  oldData?: Record<string, unknown> | null,
  newData?: Record<string, unknown> | null,
): Promise<void> {
  const profile = await getCurrentProfile();
  if (!profile || !["admin", "hr", "teacher"].includes(profile.role)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("log_staff_action_manual", {
    p_entity_type: entityType,
    p_entity_id: entityId,
    p_action: action,
    p_old_data: oldData ?? null,
    p_new_data: newData ?? null,
  });

  if (error) {
    console.error("logStaffActionAction failed:", error.message);
  }
}

export async function revertStaffActionAction(
  _previous: RevertState,
  formData: FormData,
): Promise<RevertState> {
  const locale = toLocale(formData.get("locale"));
  const id = String(formData.get("log_id") ?? "");
  const t = await getTranslations({ locale, namespace: "admin.audit" });

  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") {
    return { status: "error", id, error: t("errors.forbidden") };
  }
  if (!id) {
    return { status: "error", id, error: t("errors.invalid") };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_revert_staff_action", { p_log_id: id });

  if (error) {
    console.error("revertStaffActionAction failed:", error.message);
    const key = error.message.toLowerCase().includes("already")
      ? "alreadyReverted"
      : error.message.toLowerCase().includes("state")
        ? "stateChanged"
        : error.message.toLowerCase().includes("not_revertible")
          ? "notRevertible"
          : "failed";
    return { status: "error", id, error: t(`errors.${key}`) };
  }

  revalidatePath(`/${locale}/admin/audit`);
  revalidatePath(`/${locale}/admin`);
  revalidatePath(`/${locale}/admin/attendance`);
  revalidatePath(`/${locale}/admin/students`);
  revalidatePath(`/${locale}/hr/attendance`);
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/attendance`);
  revalidatePath(`/${locale}/leaderboard`);
  revalidatePath(`/${locale}/progress`);

  return { status: "success", id, message: t("reverted") };
}
