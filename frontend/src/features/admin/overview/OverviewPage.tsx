import {
  ArrowRight,
  Bone,
  CalendarCheck,
  Package,
  Stethoscope,
  Store,
  UsersRound,
} from "lucide-react";
import { Link } from "react-router";
import type { AdminOverview } from "@/api/types";
import { Card, CardHeader } from "@/components/ui/Card";
import { ColumnChart, Meter } from "@/components/ui/Charts";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { ActivityList } from "@/features/admin/audit/activity";
import { Stat } from "@/features/portal/Stat";
import { useApi } from "@/hooks/useApi";
import { formatShortDate } from "@/lib/dates";
import { formatINR, formatNumber, plural } from "@/lib/format";

export default function OverviewPage() {
  const { data, error, reload } = useApi<AdminOverview>("/admin/overview");

  return (
    <div className="flex flex-col gap-6">
      <title>Overview · AarogyaHub Admin</title>
      <PageHeader
        title="Overview"
        description="How AarogyaHub is doing today, and what needs you."
      />
      {error ? (
        <ErrorMessage error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <Dashboard data={data} />
      )}
    </div>
  );
}

function Dashboard({ data }: { data: AdminOverview }) {
  const attention = [
    {
      count: data.attention.doctors_pending,
      text: ["doctor waiting for approval", "doctors waiting for approval"],
      to: "/admin/doctors",
      icon: Stethoscope,
    },
    {
      count: data.attention.pharmacies_pending,
      text: ["pharmacy waiting for approval", "pharmacies waiting for approval"],
      to: "/admin/pharmacies",
      icon: Store,
    },
    {
      count: data.attention.orders_waiting,
      text: ["order not yet confirmed", "orders not yet confirmed"],
      to: "/admin/orders",
      icon: Package,
    },
    {
      count: data.attention.ai_unreviewed,
      text: [
        "AI fracture check not reviewed by a doctor",
        "AI fracture checks not reviewed by a doctor",
      ],
      to: "/admin/ai",
      icon: Bone,
    },
  ].filter((item) => item.count > 0);

  return (
    <>
      <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Patients" value={formatNumber(data.people.patients)} icon={UsersRound} />
        <Stat
          label="Verified doctors"
          value={formatNumber(data.people.doctors)}
          icon={Stethoscope}
        />
        <Stat
          label="Appointments today"
          value={formatNumber(data.appointments.today)}
          icon={CalendarCheck}
        />
        <Stat label="Open medicine orders" value={formatNumber(data.orders.open)} icon={Package} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card className="flex flex-col gap-4 p-5">
          <div>
            <h2 className="text-body-lg font-semibold">Appointments</h2>
            <p className="text-small text-muted">
              {plural(data.appointments.upcoming, "upcoming booking")} ·{" "}
              {data.appointments.completed_7d} completed and {data.appointments.cancelled_7d}{" "}
              cancelled in the last 7 days
            </p>
          </div>
          <ColumnChart
            label="Bookings per day, last 14 days"
            unit="bookings"
            data={data.daily_appointments.map((d) => ({
              key: d.date,
              label: formatShortDate(d.date),
              value: d.booked,
            }))}
          />
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-body-lg font-semibold">Needs your attention</h2>
          {attention.length === 0 ? (
            <p className="text-small text-muted">Nothing is waiting. Good work.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {attention.map(({ count, text, to, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="border-border hover:border-primary hover:bg-primary-soft/40 text-small flex items-center gap-3 rounded-lg border p-3 transition-colors"
                  >
                    <Icon className="text-primary size-4 shrink-0" aria-hidden />
                    <span className="flex-1">
                      <span className="font-semibold">{count}</span>{" "}
                      {count === 1 ? text[0] : text[1]}
                    </span>
                    <ArrowRight className="text-subtle size-4" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-body-lg font-semibold">Growth and sales</h2>
          <dl className="text-small grid grid-cols-2 gap-x-4 gap-y-3">
            <dt className="text-muted">New patients, 7 days</dt>
            <dd className="text-right font-semibold">{data.people.new_patients_7d}</dd>
            <dt className="text-muted">Partner pharmacies</dt>
            <dd className="text-right font-semibold">{data.people.pharmacies}</dd>
            <dt className="text-muted">Orders delivered, 30 days</dt>
            <dd className="text-right font-semibold">{data.orders.delivered_30d}</dd>
            <dt className="text-muted">Delivered order value, 30 days</dt>
            <dd className="text-right font-semibold">{formatINR(data.orders.revenue_30d)}</dd>
          </dl>
        </Card>

        <Card className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-body-lg font-semibold">AI</h2>
            <Link to="/admin/ai" className="text-small text-primary font-semibold hover:underline">
              Open AI monitoring
            </Link>
          </div>
          <p className="text-small text-muted">
            {data.ai.enabled ? "Fracture check is on." : "Fracture check is switched off."}{" "}
            {plural(data.ai.checks_7d, "check")} in the last 7 days.
          </p>
          <Meter
            label="Gemini calls in the last 24 hours"
            value={data.ai.calls_today}
            max={data.ai.daily_limit}
          />
        </Card>

        <Card className="flex flex-col gap-1">
          <CardHeader title="Recent admin activity" />
          <div className="px-5 pb-3">
            <ActivityList events={data.recent_activity} />
            <Link
              to="/admin/audit"
              className="text-small text-primary mt-2 inline-block font-semibold hover:underline"
            >
              See the full audit log
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}
