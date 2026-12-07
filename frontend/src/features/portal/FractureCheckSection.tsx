import { Bone, Check, ShieldAlert, Stethoscope, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { reviewFractureCheck, runFractureCheck } from "@/api/ai";
import type { ApiError } from "@/api/client";
import type { FractureCheck, FractureVerdict } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Textarea } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/dates";

export const VERDICT_TONES: Record<FractureVerdict, "danger" | "success" | "warning" | "neutral"> =
  {
    possible_fracture: "danger",
    no_fracture_seen: "success",
    unclear: "warning",
    not_xray: "neutral",
  };
export const CONFIDENCE_TONES = { low: "warning", medium: "info", high: "success" } as const;
const FIND_BONE_DOCTOR = "/patient/doctors?specialization=Orthopaedics";

export function FractureCheckSection({
  reportId,
  isDoctor,
}: {
  reportId: string;
  isDoctor: boolean;
}) {
  const checks = useApi<FractureCheck[]>(`/reports/${reportId}/dicom/fracture-checks`);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = checks.data?.[0];

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      toast.success(success);
      checks.reload();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="fracture-check" className="flex flex-col gap-3">
      <h3
        id="fracture-check"
        className="text-small text-subtle flex items-center gap-2 font-semibold"
      >
        <Bone className="size-4" aria-hidden /> AI fracture check
      </h3>

      {!checks.data ? (
        checks.error ? null : (
          <Spinner />
        )
      ) : latest ? (
        <ResultCard
          check={latest}
          isDoctor={isDoctor}
          busy={busy}
          onReview={(agree, note) =>
            run(() => reviewFractureCheck(latest.id, agree, note), "Your review is saved")
          }
        />
      ) : (
        <div className="border-border bg-surface-muted/40 flex flex-col gap-3 rounded-xl border p-4">
          <p className="text-small text-muted">
            AI looks at up to 4 images from this X-ray and points out areas that may be a broken
            bone. It is a first look to help you and your doctor. It is not a diagnosis.
          </p>
          <label className="text-small flex items-start gap-3">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="accent-primary mt-0.5 size-4"
            />
            I agree to send the images, without my name or details, to Google Gemini for this check.
          </label>
          <Button
            className="self-start"
            size="sm"
            disabled={!consent}
            loading={busy}
            onClick={() => run(() => runFractureCheck(reportId), "AI check finished")}
          >
            <Bone aria-hidden /> Check for fractures
          </Button>
          {busy && (
            <p role="status" className="text-caption text-muted">
              Looking at the images. This can take up to a minute.
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

function ResultCard({
  check,
  isDoctor,
  busy,
  onReview,
}: {
  check: FractureCheck;
  isDoctor: boolean;
  busy: boolean;
  onReview: (agree: boolean, note: string) => void;
}) {
  const result = check.result;
  const reviewed = check.review_status !== "unreviewed";

  return (
    <article
      aria-label={`AI fracture check from ${formatDateTime(check.created_at)}`}
      className="border-border bg-surface shadow-1 flex flex-col gap-4 rounded-xl border p-4"
    >
      <div
        className={cn(
          "text-small flex items-start gap-2 rounded-lg p-3",
          reviewed ? "bg-primary-soft" : "bg-warning-soft",
        )}
      >
        {reviewed ? (
          <Stethoscope className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
        ) : (
          <ShieldAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
        )}
        <div className="flex flex-col gap-1">
          <p className="font-semibold">
            {reviewed
              ? `${check.reviewer_name} ${check.review_status === "agreed" ? "agrees" : "disagrees"} with this AI result`
              : "Not verified by a doctor"}
          </p>
          {check.doctor_note && <p>“{check.doctor_note}”</p>}
          <p className="text-muted">
            {reviewed
              ? "This is an AI result. Follow the doctor's advice over it."
              : result.disclaimer}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={VERDICT_TONES[check.verdict]}>{check.verdict.replaceAll("_", " ")}</Badge>
          <Badge tone={CONFIDENCE_TONES[check.confidence]}>{check.confidence} confidence</Badge>
          <span className="text-caption text-muted ml-auto">
            {formatDateTime(check.created_at)}
          </span>
        </div>
        <p className="text-body font-semibold">{result.patient.headline}</p>
        <p className="text-small text-muted">{result.patient.summary}</p>
      </div>

      {result.findings.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-small font-semibold">Areas the AI marked</h4>
          <ul className="text-small list-disc pl-5">
            {result.findings.map((f, i) => (
              <li key={i}>
                {f.location}
                {f.description && <span className="text-muted"> — {f.description}</span>}
                <span className="text-caption text-subtle"> (image {f.image})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isDoctor ? <DoctorDetails check={check} /> : <PatientGuidance check={check} />}

      {isDoctor && !reviewed && <ReviewForm busy={busy} onReview={onReview} />}
    </article>
  );
}

function PatientGuidance({ check }: { check: FractureCheck }) {
  const { patient } = check.result;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h4 className="text-small font-semibold">What to do next</h4>
        <ul className="text-small list-disc pl-5">
          {patient.next_steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      </div>
      <p className="bg-danger-soft text-small flex items-start gap-2 rounded-lg p-3">
        <TriangleAlert className="text-danger mt-0.5 size-4 shrink-0" aria-hidden />
        {patient.urgent_signs}
      </p>
      {check.review_status === "unreviewed" && (
        <div className="flex flex-wrap items-center gap-3">
          <Link to={FIND_BONE_DOCTOR} className={buttonClass("secondary", "sm")}>
            <Stethoscope aria-hidden /> Find a bone doctor
          </Link>
          <p className="text-caption text-muted">
            Share this scan with your doctor so they can review the AI result.
          </p>
        </div>
      )}
    </>
  );
}

export function DoctorDetails({ check }: { check: FractureCheck }) {
  const result = check.result;
  return (
    <div className="text-small flex flex-col gap-2">
      {result.doctor_summary && <p>{result.doctor_summary}</p>}
      <p className="text-muted">
        Region: {result.body_region} · Image quality: {result.image_quality} · Images checked:{" "}
        {result.images_checked}
      </p>
      {result.limitations && <p className="text-muted">Limits: {result.limitations}</p>}
      {result.flags && result.flags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-caption text-subtle">Safety checks applied:</span>
          {result.flags.map((flag) => (
            <Badge key={flag} tone="neutral">
              {flag.replaceAll("_", " ")}
            </Badge>
          ))}
        </div>
      )}
      <details className="text-caption text-muted">
        <summary className="cursor-pointer">How the AI got here</summary>
        <ol className="mt-2 list-decimal pl-5">
          {result.trace?.map((step, i) => (
            <li key={i}>
              {step.step.replaceAll("_", " ")} ({step.type}
              {step.outcome && step.outcome !== "ok" ? `, ${step.outcome}` : ""}
              {step.ms !== undefined ? `, ${step.ms} ms` : ""})
            </li>
          ))}
        </ol>
        <p className="mt-2">
          {check.model} · {check.prompt_version} · {check.model_calls} AI call
          {check.model_calls === 1 ? "" : "s"} · {check.total_tokens} tokens
          {check.requested_by_doctor ? " · run by a doctor" : " · run by the patient"}
        </p>
      </details>
    </div>
  );
}

function ReviewForm({
  busy,
  onReview,
}: {
  busy: boolean;
  onReview: (agree: boolean, note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <div className="border-border flex flex-col gap-3 border-t pt-3">
      <Field
        label="Your review"
        id="fracture-note"
        hint="The patient sees whether you agree, and this note."
        optional
      >
        <Textarea
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => onReview(true, note)}>
          <Check aria-hidden /> Agree
        </Button>
        <Button
          variant="danger-outline"
          size="sm"
          disabled={busy}
          onClick={() => onReview(false, note)}
        >
          <X aria-hidden /> Disagree
        </Button>
      </div>
    </div>
  );
}
