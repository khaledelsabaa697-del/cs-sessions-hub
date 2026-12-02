import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/auth";
import { toLocale } from "@/lib/locale";
import { createClient } from "@/lib/supabase/server";
import { AuditLogClient, type AuditRow } from "@/components/admin/audit-log-client";

const ENTITY_TYPES = [
  "profiles",
  "sessions",
  "attendance",
  "assignments",
  "submissions",
  "submission_similarity",
  "announcements",
  "session_materials",
  "student_warnings",
  "points_config",
  "grading_settings",
  "app_settings",
  "auth_user",
];

const ROLES = ["admin", "hr", "teacher"];

export default async function AdminAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ role?: string; entity?: string }>;
}) {
  const { locale: raw } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);

  await requireAdmin(locale);
  await getTranslations("admin.audit");

  const { role: roleParam, entity: entityParam } = await searchParams;
  const role = ROLES.includes(roleParam ?? "") ? roleParam! : "";
  const entity = ENTITY_TYPES.includes(entityParam ?? "") ? entityParam! : "";

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const supabase = await createClient();

  let query = supabase
    .from("staff_action_log")
    .select(
      "id, entity_type, entity_id, action, actor_id, actor_role, old_data, new_data, revertible, reverted_at, created_at, profiles!staff_action_log_actor_id_fkey(display_name, username)",
    )
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(100);

  if (role) query = query.eq("actor_role", role);
  if (entity) query = query.eq("entity_type", entity);

  const { data, error } = await query.returns<AuditRow[]>();

  if (process.env.NODE_ENV !== "production" && error) {
    console.error("[admin/audit] staff_action_log query failed:", error.message);
  }

  return (
    <AuditLogClient
      locale={locale}
      rows={data ?? []}
      role={role}
      entity={entity}
      entityTypes={ENTITY_TYPES}
      hasError={Boolean(error)}
    />
  );
}
