import { Bone, CircleAlert, Gauge, Stethoscope } from "lucide-react";
import { useState } from "react";
import type {
  AiCheckRow,
  AiSummary,
  EvalRun,
  FractureCheck,
  FractureVerdict,
  Paginated,
} from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { BarList, ColumnChart, Meter } from "@/components/ui/Charts";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { SearchBox, Select } from "@/components/ui/Input";
import { PanelBody, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Spinner } from "@/components/ui/Spinner";
import { type Column, Table } from "@/components/ui/Table";
import { Stat } from "@/features/portal/Stat";
import {
  CONFIDENCE_TONES,
  DoctorDetails,
  VERDICT_TONES,
} from "@/features/portal/FractureCheckSection";
import { useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatDateTime, formatShortDate } from "@/lib/dates";
import { formatNumber, plural } from "@/lib/format";

const PAGE_SIZE = 20;

const VERDICT_LABELS: Record<FractureVerdict, string> = {
  possible_fracture: "Possible fracture",
  no_fracture_seen: "No fracture seen",
  unclear: "Unclear",
  not_xray: "Not an X-ray",
};

const REVIEW_LABELS: Record<AiCheckRow["review_status"], string> = {
  unreviewed: "Not reviewed",
  agreed: "Doctor agreed",
  disagreed: "Doctor disagreed",
};

const REVIEW_TONES = { unreviewed: "warning", agreed: "success", disagreed: "danger" } as const;

const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);
const seconds = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);
const words = (value: string) => value.replaceAll("_", " ");

const COLUMNS: Column<AiCheckRow>[] = [
  { header: "When", cell: (c) => formatDateTime(c.created_at), className: "whitespace-nowrap" },
  {
    header: "Patient and scan",
    cell: (c) => (
      <span className="flex flex-col">
        <span className="font-semibold">{c.patient_name}</span>
        <span className="text-caption text-muted">
          {c.report_title} · run by {c.requested_by_doctor ? "a doctor" : "the patient"}
        </span>
      </span>
    ),
  },
  {
    header: "Verdict",
    cell: (c) => <Badge tone={VERDICT_TONES[c.verdict]}>{VERDICT_LABELS[c.verdict]}</Badge>,
  },
  {
    header: "Confidence",
    cell: (c) => <Badge tone={CONFIDENCE_TONES[c.confidence]}>{c.confidence}</Badge>,
  },
  {
    header: "Doctor review",
    cell: (c) => (
      <span className="flex flex-col gap-0.5">
        <Badge tone={REVIEW_TONES[c.review_status]}>{REVIEW_LABELS[c.review_status]}</Badge>
        {c.reviewer_name && <span className="text-caption text-muted">{c.reviewer_name}</span>}
      </span>
    ),
  },
  {
    header: "Cost",
    cell: (c) => `${plural(c.model_calls, "call")} · ${formatNumber(c.total_tokens)} tokens`,
    className: "whitespace-nowrap",
  },
];

export default function AiMonitoringPage() {
  const [days, setDays] = useState("7");
  const summary = useApi<AiSummary>("/admin/ai/summary", { days });
  const evals = useApi<EvalRun[]>("/admin/ai/evals");

  return (
    <div className="flex flex-col gap-6">
      <title>AI monitoring · AarogyaHub Admin</title>
      <PageHeader
        title="AI monitoring"
        description="The AI fracture check: usage against the Gemini free tier, answers, doctor reviews, safety checks and eval results."
        extra={
          summary.data && (
            <Badge tone={summary.data.enabled ? "success" : "neutral"}>
              {summary.data.enabled ? "Fracture check on" : "Fracture check off"}
            </Badge>
          )
        }
        actions={
          <Select
            aria-label="Period"
            value={days}
            options={[
              { value: "7", label: "Last 7 days" },
              { value: "30", label: "Last 30 days" },
            ]}
            onChange={setDays}
            className="w-40"
          />
        }
      />
      {summary.error ? (
        <ErrorMessage error={summary.error} onRetry={summary.reload} />
      ) : !summary.data ? (
        <Spinner />
      ) : (
        <SummaryView data={summary.data} />
      )}
      <EvalRuns runs={evals.data} />
      <ChecksTable />
    </div>
  );
}

function SummaryView({ data }: { data: AiSummary }) {
  const flags = Object.entries(data.flags);
  return (
    <>
      <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Fracture checks" value={formatNumber(data.checks.total)} icon={Bone} />
        <Stat
          label="Doctors agreed with the AI"
          value={percent(data.reviews.agreement_rate)}
          icon={Stethoscope}
        />
        <Stat
          label="Waiting for a doctor"
          value={formatNumber(data.reviews.unreviewed)}
          icon={CircleAlert}
        />
        <Stat label="Failed AI calls" value={percent(data.calls.error_rate)} icon={Gauge} />
      </section>
      {data.reviews.overdue > 0 && (
        <p role="status" className="bg-warning-soft text-small rounded-lg p-3">
          {data.reviews.overdue} check{data.reviews.overdue === 1 ? " has" : "s have"} waited more
          than 48 hours for a doctor. The patient still sees "Not verified by a doctor".
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_2fr]">
        <Card className="flex flex-col gap-4 p-5">
          <div>
            <h2 className="text-body-lg font-semibold">Gemini free tier</h2>
            <p className="text-small text-muted">
              {data.model} · prompt {data.prompt_version} · thinking budget{" "}
              {formatNumber(data.limits.thinking_budget)}
            </p>
          </div>
          <Meter
            label="Calls in the last minute"
            value={data.usage.last_minute}
            max={data.usage.per_minute_limit}
          />
          <Meter
            label="Calls in the last 24 hours"
            value={data.usage.last_day}
            max={data.usage.per_day_limit}
          />
          <p className="text-caption text-muted">
            Patients can run {data.limits.patient_checks_per_day} checks a day. Change limits in the
            backend <code>.env</code> and restart it.
          </p>
        </Card>
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-body-lg font-semibold">Checks per day</h2>
          <ColumnChart
            label={`Fracture checks per day, last ${data.days} days`}
            unit="checks"
            data={data.daily.map((d) => ({
              key: d.date,
              label: formatShortDate(d.date),
              value: d.checks,
            }))}
          />
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-body-lg font-semibold">Answers</h2>
          <BarList
            label="Checks by verdict"
            items={(Object.keys(VERDICT_LABELS) as FractureVerdict[]).map((v) => ({
              key: v,
              label: VERDICT_LABELS[v],
              value: data.verdicts[v] ?? 0,
            }))}
          />
          <p className="text-caption text-muted">
            {data.checks.by_patients} run by patients, {data.checks.by_doctors} by doctors.{" "}
            {data.reviews.agreed} agreed and {data.reviews.disagreed} disagreed after review.
          </p>
        </Card>
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-body-lg font-semibold">Safety checks applied</h2>
          {flags.length === 0 ? (
            <p className="text-small text-muted">No guardrail changed an answer in this period.</p>
          ) : (
            <BarList
              label="Guardrail and safety rule changes"
              items={flags.map(([flag, count]) => ({
                key: flag,
                label: words(flag),
                value: count,
              }))}
            />
          )}
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-body-lg font-semibold">Cost and speed</h2>
          <dl className="text-small grid grid-cols-2 gap-x-4 gap-y-3">
            <dt className="text-muted">AI calls</dt>
            <dd className="text-right font-semibold">
              {formatNumber(data.calls.total)} ({data.calls.rate_limited} rate-limited,{" "}
              {data.calls.error} failed)
            </dd>
            <dt className="text-muted">Calls per check</dt>
            <dd className="text-right font-semibold">{data.checks.avg_model_calls ?? "—"}</dd>
            <dt className="text-muted">Checks that zoomed in</dt>
            <dd className="text-right font-semibold">{percent(data.checks.zoom_rate)}</dd>
            <dt className="text-muted">Tokens per check</dt>
            <dd className="text-right font-semibold">
              {data.checks.avg_tokens === null ? "—" : formatNumber(data.checks.avg_tokens)}
            </dd>
            <dt className="text-muted">Time per check</dt>
            <dd className="text-right font-semibold">{seconds(data.checks.avg_latency_ms)}</dd>
            <dt className="text-muted">Tokens used</dt>
            <dd className="text-right font-semibold">{formatNumber(data.calls.tokens)}</dd>
          </dl>
        </Card>
      </div>
    </>
  );
}

function EvalRuns({ runs }: { runs: EvalRun[] | undefined }) {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div>
        <h2 className="text-body-lg font-semibold">Eval runs</h2>
        <p className="text-small text-muted">
          Live evals on labelled X-rays, run with <code>python -m evals.fracture_eval</code>. A
          release needs every gate to pass.
        </p>
      </div>
      {!runs ? (
        <Spinner />
      ) : runs.length === 0 ? (
        <p className="text-small text-muted">No eval runs on this server yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {runs.map((run) => (
            <li key={run.name} className="border-border flex flex-col gap-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{run.name}</span>
                <Badge tone={run.passed ? "success" : "danger"}>
                  {run.passed ? "All gates pass" : "Gate failed"}
                </Badge>
                <span className="text-caption text-muted ml-auto">
                  {formatDateTime(run.finished_at)} · {run.model} · {run.prompt_version} ·{" "}
                  {run.cases} images
                </span>
              </div>
              <ul aria-label={`Gates for ${run.name}`} className="flex flex-wrap gap-2">
                {Object.entries(run.gates).map(([name, gate]) => (
                  <li key={name} className="text-caption flex items-center gap-1.5">
                    <Badge tone={gate.pass ? "success" : "danger"}>
                      {gate.pass ? "pass" : "fail"}
                    </Badge>
                    {words(name)} {gate.value ?? "—"} (target {gate.target})
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ChecksTable() {
  const [query, setQuery] = useState("");
  const [verdict, setVerdict] = useState("");
  const [review, setReview] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AiCheckRow | null>(null);
  const q = useDebounced(query, 300);
  const { data, loading, error, reload } = useApi<Paginated<AiCheckRow>>("/admin/ai/checks", {
    q,
    verdict,
    review,
    page,
    page_size: PAGE_SIZE,
  });

  function change(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setPage(1);
    };
  }

  return (
    <section aria-labelledby="ai-checks" className="flex flex-col gap-3">
      <h2 id="ai-checks" className="text-h3 font-semibold">
        All fracture checks
      </h2>
      <div className="flex flex-wrap gap-3">
        <SearchBox value={query} onChange={change(setQuery)} placeholder="Search patient or scan" />
        <Select
          aria-label="Verdict"
          value={verdict}
          options={[
            { value: "", label: "All verdicts" },
            ...Object.entries(VERDICT_LABELS).map(([value, label]) => ({ value, label })),
          ]}
          onChange={change(setVerdict)}
          className="w-48"
        />
        <Select
          aria-label="Doctor review"
          value={review}
          options={[
            { value: "", label: "Any review" },
            ...Object.entries(REVIEW_LABELS).map(([value, label]) => ({ value, label })),
          ]}
          onChange={change(setReview)}
          className="w-48"
        />
      </div>
      <Card className="overflow-hidden">
        <Table
          caption="Fracture checks"
          columns={COLUMNS}
          rows={data?.items}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={setSelected}
          activeId={selected?.id}
        />
      </Card>
      {data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
      )}
      <SidePanel
        open={selected !== null}
        onClose={() => setSelected(null)}
        label={selected ? `AI check #${selected.id}` : "AI check"}
      >
        {selected && <CheckDetail key={selected.id} row={selected} />}
      </SidePanel>
    </section>
  );
}

function CheckDetail({ row }: { row: AiCheckRow }) {
  const { data, error } = useApi<FractureCheck>(`/admin/ai/checks/${row.id}`);
  return (
    <>
      <PanelHeader>
        <h2 className="text-h3 font-semibold">AI check #{row.id}</h2>
        <p className="text-small text-muted">
          {row.patient_name} · {row.report_title} · {formatDateTime(row.created_at)}
        </p>
      </PanelHeader>
      <PanelBody>
        {error ? (
          <ErrorMessage error={error} />
        ) : !data ? (
          <Spinner />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={VERDICT_TONES[data.verdict]}>{VERDICT_LABELS[data.verdict]}</Badge>
              <Badge tone={CONFIDENCE_TONES[data.confidence]}>{data.confidence} confidence</Badge>
              <Badge tone={REVIEW_TONES[data.review_status]}>
                {REVIEW_LABELS[data.review_status]}
              </Badge>
            </div>
            {data.doctor_note && (
              <p className="text-small">
                {data.reviewer_name}: “{data.doctor_note}”
              </p>
            )}
            {data.result.findings.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="text-small font-semibold">Areas the AI marked</h3>
                <ul className="text-small list-disc pl-5">
                  {data.result.findings.map((f, i) => (
                    <li key={i}>
                      {f.location}
                      {f.description && <span className="text-muted"> — {f.description}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <DoctorDetails check={data} />
            <p className="text-caption text-muted">
              Opening a check is recorded in the audit log, because it contains health data.
            </p>
          </>
        )}
      </PanelBody>
    </>
  );
}
