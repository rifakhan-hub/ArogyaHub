import type { AuditEvent } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { formatDateTime, timeAgo } from "@/lib/dates";

export const AREA_LABELS: Record<string, string> = {
  auth: "Sign-ins",
  doctor: "Doctors",
  patient: "Patients",
  pharmacy: "Pharmacies",
  medicine: "Medicines",
  kb: "Knowledge base",
  ai: "AI",
  audit: "Audit log",
};

const WARNING_ACTIONS = [
  "auth.admin_login_failed",
  "patient.blocked",
  "doctor.rejected",
  "pharmacy.rejected",
];

export function AreaBadge({ action }: { action: string }) {
  const area = action.split(".")[0];
  return (
    <Badge tone={WARNING_ACTIONS.includes(action) ? "warning" : "neutral"}>
      {AREA_LABELS[area] ?? area}
    </Badge>
  );
}

export function ActivityList({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) {
    return <p className="text-small text-muted">No admin activity yet.</p>;
  }
  return (
    <ol className="flex flex-col">
      {events.map((event) => (
        <li
          key={event.id}
          className="border-border flex items-start justify-between gap-3 border-b py-2.5 last:border-0"
        >
          <div className="flex min-w-0 flex-col items-start gap-1">
            <p className="text-small">
              <span className="font-semibold">{event.actor_name}</span> · {event.summary}
            </p>
            <AreaBadge action={event.action} />
          </div>
          <time
            dateTime={event.created_at}
            title={formatDateTime(event.created_at)}
            className="text-caption text-muted shrink-0"
          >
            {timeAgo(event.created_at)}
          </time>
        </li>
      ))}
    </ol>
  );
}
