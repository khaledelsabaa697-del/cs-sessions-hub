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
  "assignment_extensions",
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

  const [logRes, sessionsRes, profilesRes, assignmentsRes] = await Promise.all([
    query.returns<AuditRow[]>(),
    supabase.from("sessions").select("id, title").returns<{ id: string; title: string }[]>(),
    supabase
      .from("profiles")
      .select("id, display_name, username, full_name")
      .returns<{ id: string; display_name: string; username: string; full_name: string }[]>(),
    supabase.from("assignments").select("id, title").returns<{ id: string; title: string }[]>(),
  ]);

  const { data, error } = logRes;

  if (process.env.NODE_ENV !== "production" && error) {
    console.error("[admin/audit] staff_action_log query failed:", error.message);
  }

  const sessionNames = Object.fromEntries(
    (sessionsRes.data ?? []).map((s) => [s.id, s.title]),
  );
  const studentNames = Object.fromEntries(
    (profilesRes.data ?? []).map((p) => [
      p.id,
      p.display_name || p.full_name || p.username || p.id,
    ]),
  );
  const assignmentNames = Object.fromEntries(
    (assignmentsRes.data ?? []).map((a) => [a.id, a.title]),
  );

  const hasError = Boolean(
    error || sessionsRes.error || profilesRes.error || assignmentsRes.error,
  );

  return (
    <AuditLogClient
      locale={locale}
      rows={data ?? []}
      role={role}
      entity={entity}
      entityTypes={ENTITY_TYPES}
      hasError={hasError}
      names={{ sessions: sessionNames, students: studentNames, assignments: assignmentNames }}
    />
  );
}
