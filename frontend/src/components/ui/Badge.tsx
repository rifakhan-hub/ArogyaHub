import type { AppointmentStatus, Role, VerificationStatus } from "@/api/types";
import { cn } from "@/lib/cn";

const tones = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-sindoor-700 dark:text-sindoor-300",
  info: "bg-info-soft text-info",
  neutral: "bg-surface-muted text-muted",
  live: "bg-primary text-on-primary",
  admin: "bg-stone-800 text-stone-50 dark:bg-stone-200 dark:text-stone-900",
};

type Tone = keyof typeof tones;

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "text-caption inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-medium whitespace-nowrap",
        tones[tone],
      )}
    >
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full bg-current", tone === "live" && "animate-live-pulse")}
      />
      {children}
    </span>
  );
}

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  pending: "Pending review",
  verified: "Approved",
  rejected: "Rejected",
};

export const APPOINTMENT_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "Live now",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const ROLE_LABELS: Record<Role | "visitor", string> = {
  patient: "Patient",
  doctor: "Doctor",
  admin: "Admin",
  pharmacy: "Pharmacy",
  visitor: "Visitor",
};

const verificationTones: Record<VerificationStatus, Tone> = {
  pending: "warning",
  verified: "success",
  rejected: "danger",
};

const appointmentTones: Record<AppointmentStatus, Tone> = {
  scheduled: "info",
  in_progress: "live",
  completed: "success",
  cancelled: "danger",
  no_show: "warning",
};

const roleTones: Record<Role, Tone> = {
  patient: "success",
  doctor: "info",
  admin: "admin",
  pharmacy: "warning",
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <Badge tone={verificationTones[status]}>{VERIFICATION_LABELS[status]}</Badge>;
}

export function AppointmentBadge({ status }: { status: AppointmentStatus }) {
  return <Badge tone={appointmentTones[status]}>{APPOINTMENT_LABELS[status]}</Badge>;
}

export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={roleTones[role]}>{ROLE_LABELS[role]}</Badge>;
}

export function UserStatusBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "danger"}>{active ? "Active" : "Blocked"}</Badge>;
}
